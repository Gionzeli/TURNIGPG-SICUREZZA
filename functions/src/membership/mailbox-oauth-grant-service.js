import { verifyMailboxOwnerIdentity } from "./mailbox-owner-identity-verifier.js";

const PROVIDERS = new Set(["gmail_api", "microsoft_graph"]);
function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function normalizeEmail(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

/**
 * Completes the server-side OAuth authorization-code flow.
 * The callback never trusts an email address supplied by the browser: it
 * resolves the canonical member email, consumes one-time PKCE state, exchanges
 * the code against fixed provider endpoints, then verifies provider identity.
 */
export function createMailboxOAuthGrantService({
  transactionService, tokenExchange, loadProviderOAuthConfig,
  loadVerifiedMemberEmail, fetchImpl, now = () => Date.now()
}) {
  if (typeof transactionService?.consume !== "function" ||
      typeof tokenExchange?.exchange !== "function" ||
      typeof loadProviderOAuthConfig !== "function" ||
      typeof loadVerifiedMemberEmail !== "function" || typeof fetchImpl !== "function") {
    throw new TypeError("Mailbox OAuth grant dependencies are required.");
  }

  return Object.freeze({
    async exchangeAuthorization({ accountId, actorUid, provider, authorizationPayload }) {
      if (!PROVIDERS.has(provider) || !authorizationPayload ||
          typeof authorizationPayload !== "object" || Array.isArray(authorizationPayload) ||
          Object.keys(authorizationPayload).some(key => !["state", "code"].includes(key)) ||
          typeof authorizationPayload.state !== "string" ||
          typeof authorizationPayload.code !== "string" ||
          authorizationPayload.code.length < 1 || authorizationPayload.code.length > 4096) {
        fail("invalid-argument", "Mailbox OAuth callback payload is invalid.");
      }
      const transaction = await transactionService.consume({
        state: authorizationPayload.state, accountId, actorUid, provider
      });
      const expectedEmail = normalizeEmail(await loadVerifiedMemberEmail({ accountId, actorUid }));
      if (!expectedEmail) fail("permission-denied", "Verified canonical member email is unavailable.");
      const config = await loadProviderOAuthConfig({ provider });
      if (!config || typeof config.clientId !== "string" ||
          typeof config.clientSecret !== "string" ||
          typeof config.redirectUri !== "string" ||
          (provider === "microsoft_graph" &&
            (typeof config.tenant !== "string" || config.tenant.length > 128))) {
        fail("failed-precondition", "Mailbox OAuth provider configuration is incomplete.");
      }
      const token = await tokenExchange.exchange({
        provider, code: authorizationPayload.code,
        codeVerifier: transaction.codeVerifier,
        clientId: config.clientId, clientSecret: config.clientSecret,
        redirectUri: config.redirectUri,
        ...(provider === "microsoft_graph" ? { tenant: config.tenant } : {})
      });
      const identity = await verifyMailboxOwnerIdentity({
        provider, accessToken: token.accessToken, expectedEmail, fetchImpl
      });
      const timestamp = now();
      if (!Number.isSafeInteger(timestamp) || timestamp < 1 ||
          !Number.isSafeInteger(token.expiresInSeconds) || token.expiresInSeconds < 1 ||
          token.expiresInSeconds > 86400) {
        fail("unavailable", "Mailbox OAuth token lifetime is invalid.");
      }
      return Object.freeze({
        provider, mailboxAddress: identity.verifiedEmail, mailboxVerified: true,
        secretMaterial: Object.freeze({
          accessToken: token.accessToken,
          ...(token.refreshToken ? { refreshToken: token.refreshToken } : {}),
          expiresAt: timestamp + token.expiresInSeconds * 1000,
          scopes: typeof token.scope === "string" ? token.scope.split(" ").filter(Boolean).slice(0, 20) : []
        })
      });
    }
  });
}
