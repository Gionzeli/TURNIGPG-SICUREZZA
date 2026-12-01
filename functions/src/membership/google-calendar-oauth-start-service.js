const PROVIDER = "google_calendar_api";
const ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Calendar-only OAuth initiation. Configuration (client ID and redirect URI)
 * is server-owned; no caller-supplied scope, endpoint or redirect is accepted.
 */
export function createGoogleCalendarOAuthStartService({
  transactionService, authorizationUrlBuilder, loadProviderOAuthConfig
}) {
  if (typeof transactionService?.begin !== "function" ||
      typeof authorizationUrlBuilder?.build !== "function" ||
      typeof loadProviderOAuthConfig !== "function") {
    throw new TypeError("Google Calendar OAuth start dependencies are required.");
  }
  return Object.freeze({
    async begin({accountId, actorUid}) {
      if (!ID.test(accountId ?? "") || !ID.test(actorUid ?? "")) {
        const error = new Error("Google Calendar OAuth start identity is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      const config = await loadProviderOAuthConfig({provider:PROVIDER});
      if (!config || typeof config.clientId !== "string" ||
          typeof config.redirectUri !== "string") {
        const error = new Error("Google Calendar OAuth server configuration is incomplete.");
        error.code = "failed-precondition";
        throw error;
      }
      const transaction = await transactionService.begin({
        accountId, actorUid, provider:PROVIDER
      });
      const authorizationUrl = authorizationUrlBuilder.build({
        provider:PROVIDER, clientId:config.clientId,
        redirectUri:config.redirectUri, state:transaction.state,
        codeChallenge:transaction.codeChallenge
      });
      let parsed;
      try { parsed = new URL(authorizationUrl); } catch {}
      if (!parsed || parsed.protocol !== "https:" ||
          parsed.origin !== "https://accounts.google.com" ||
          parsed.pathname !== "/o/oauth2/v2/auth") {
        const error = new Error("Google Calendar OAuth authorization URL is invalid.");
        error.code = "failed-precondition";
        throw error;
      }
      return Object.freeze({
        provider:PROVIDER,
        authorizationUrl:parsed.href,
        expiresAt:transaction.expiresAt
      });
    }
  });
}
