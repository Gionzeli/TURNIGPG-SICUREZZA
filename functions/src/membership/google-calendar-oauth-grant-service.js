import { verifyMailboxOwnerIdentity } from "./mailbox-owner-identity-verifier.js";

const PROVIDER = "google_calendar_api";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalized) ? normalized : null;
}

/**
 * Calendar-only OAuth grant exchange. It deliberately does not use mailbox
 * connection persistence: the caller must vault the returned token material
 * and create Calendar connection metadata through a Calendar-specific flow.
 */
export function createGoogleCalendarOAuthGrantService({
  transactionService, tokenExchange, loadProviderOAuthConfig,
  loadVerifiedMemberEmail, fetchImpl, now = () => Date.now()
}) {
  if (typeof transactionService?.consume !== "function" ||
      typeof tokenExchange?.exchange !== "function" ||
      typeof loadProviderOAuthConfig !== "function" ||
      typeof loadVerifiedMemberEmail !== "function" ||
      typeof fetchImpl !== "function") {
    throw new TypeError("Google Calendar OAuth grant dependencies are required.");
  }

  return Object.freeze({
    async exchangeAuthorization({ accountId, actorUid, provider, authorizationPayload }) {
      if (provider !== PROVIDER || !authorizationPayload ||
          typeof authorizationPayload !== "object" || Array.isArray(authorizationPayload) ||
          Object.keys(authorizationPayload).some(key => !["state", "code"].includes(key)) ||
          typeof authorizationPayload.state !== "string" ||
          typeof authorizationPayload.code !== "string" ||
          authorizationPayload.code.length < 1 || authorizationPayload.code.length > 4096) {
        fail("invalid-argument", "Google Calendar OAuth callback payload is invalid.");
      }

      const transaction = await transactionService.consume({
        state: authorizationPayload.state, accountId, actorUid, provider: PROVIDER
      });
      const expectedEmail = normalizeEmail(await loadVerifiedMemberEmail({ accountId, actorUid }));
      if (!expectedEmail) fail("permission-denied", "Verified canonical member email is unavailable.");

      const config = await loadProviderOAuthConfig({ provider: PROVIDER });
      if (!config || typeof config.clientId !== "string" ||
          typeof config.clientSecret !== "string" ||
          typeof config.redirectUri !== "string") {
        fail("failed-precondition", "Google Calendar OAuth server configuration is incomplete.");
      }

      const token = await tokenExchange.exchange({
        provider: PROVIDER, code: authorizationPayload.code,
        codeVerifier: transaction.codeVerifier,
        clientId: config.clientId, clientSecret: config.clientSecret,
        redirectUri: config.redirectUri
      });
      const identity = await verifyMailboxOwnerIdentity({
        provider: PROVIDER, accessToken: token.accessToken, expectedEmail, fetchImpl
      });
      const scopes = typeof token.scope === "string"
        ? [...new Set(token.scope.split(/\\s+/).filter(Boolean))]
        : [];
      if (!scopes.includes(CALENDAR_SCOPE) || !scopes.includes("openid") || !scopes.includes("email")) {
        fail("permission-denied", "Google Calendar consent did not grant the required scopes.");
      }
      const timestamp = now();
      if (!Number.isSafeInteger(timestamp) || timestamp < 1 ||
          !Number.isSafeInteger(token.expiresInSeconds) ||
          token.expiresInSeconds < 1 || token.expiresInSeconds > 86400 ||
          typeof token.refreshToken !== "string" ||
          token.refreshToken.length < 16 || token.refreshToken.length > 16384) {
        fail("unavailable", "Google Calendar grant is not suitable for background synchronization.");
      }

      return Object.freeze({
        provider: PROVIDER,
        calendarAddress: identity.verifiedEmail,
        providerUserId: identity.providerUserId,
        calendarId: "primary",
        calendarVerified: true,
        secretMaterial: Object.freeze({
          accessToken: token.accessToken,
          refreshToken: token.refreshToken,
          expiresAt: timestamp + token.expiresInSeconds * 1000,
          scopes
        })
      });
    }
  });
}
