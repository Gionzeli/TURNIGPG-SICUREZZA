const PROVIDERS = new Set(["gmail_api", "microsoft_graph"]);
const ID = /^[A-Za-z0-9_-]{1,128}$/;
function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function validSecretRef(value, accountId, connectionId) {
  if (typeof value !== "string" || value.length > 512) return false;
  const match = /^mailbox\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{16,128})$/.exec(value);
  return !!match && match[1] === accountId && match[2] === connectionId;
}

/**
 * Bridges an active, owner-scoped Firestore connection to the server token
 * lifecycle coordinator. Provider client secrets are resolved from server
 * configuration and never accepted from mailbox/user request payloads.
 */
export function createMailboxProviderTokenResolver({
  loadConnection, tokenLifecycle, loadProviderOAuthConfig
}) {
  if (typeof loadConnection !== "function" ||
      typeof tokenLifecycle?.ensureFresh !== "function" ||
      typeof loadProviderOAuthConfig !== "function") {
    throw new TypeError("Mailbox connection, token lifecycle and provider configuration dependencies are required.");
  }
  return async function getAccessToken({ accountId, connectionId, provider }) {
    if (!ID.test(accountId ?? "") || !ID.test(connectionId ?? "") || !PROVIDERS.has(provider)) {
      fail("invalid-argument", "Mailbox token scope is invalid.");
    }
    const connection = await loadConnection({ accountId, connectionId });
    if (!connection || connection.accountId !== accountId ||
        connection.connectionId !== connectionId || connection.status !== "active" ||
        connection.provider !== provider ||
        !validSecretRef(connection.credentialSecretRef, accountId, connectionId)) {
      fail("failed-precondition", "Active mailbox credential is unavailable.");
    }
    const config = await loadProviderOAuthConfig({ provider });
    if (!config || typeof config.clientId !== "string" || config.clientId.length < 8 ||
        typeof config.clientSecret !== "string" || config.clientSecret.length < 1 ||
        (provider === "microsoft_graph" &&
          (typeof config.tenant !== "string" || !/^(common|organizations|consumers|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(config.tenant)))) {
      fail("failed-precondition", "Mailbox OAuth server configuration is unavailable.");
    }
    const token = await tokenLifecycle.ensureFresh({
      accountId, connectionId, provider, secretRef: connection.credentialSecretRef,
      clientId: config.clientId, clientSecret: config.clientSecret,
      ...(provider === "microsoft_graph" ? { tenant: config.tenant } : {})
    });
    if (!token || token.status !== "active" || typeof token.accessToken !== "string" ||
        token.accessToken.length < 16 || token.accessToken.length > 16384) {
      fail("unavailable", "Mailbox access token could not be refreshed.");
    }
    return token.accessToken;
  };
}
