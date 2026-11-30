import { createMailboxOAuthAuthorizationUrlBuilder } from "./mailbox-oauth-authorization-url-builder.js";
import { createMailboxOAuthTransactionService } from "./mailbox-oauth-transaction-service.js";
import { createMailboxOAuthGrantService } from "./mailbox-oauth-grant-service.js";
import { createMailboxConnectionService } from "./mailbox-connection-service.js";

const PROVIDERS = new Set(["gmail_api", "microsoft_graph"]);
const ID = /^[A-Za-z0-9_-]{1,128}$/;
function fail(code, message) { const error = new Error(message); error.code = code; throw error; }

/**
 * Composes the collaborator-owned mailbox OAuth lifecycle.
 * Only personal connections are exposed here; company sender addresses are
 * allowlist metadata, never mailbox credentials or shared inbox permissions.
 */
export function createPersonalMailboxConnectionComposition({
  authorizeActor, transactionStore, connectionPersistence, credentialVault,
  refreshGate, pollingPersistence, tokenExchange, loadProviderOAuthConfig,
  loadVerifiedMemberEmail, fetchImpl, now = () => Date.now()
}) {
  if (typeof authorizeActor !== "function" ||
      typeof transactionStore?.saveTransaction !== "function" ||
      typeof transactionStore?.consumeTransaction !== "function" ||
      typeof connectionPersistence?.saveConnection !== "function" ||
      typeof connectionPersistence?.loadConnection !== "function" ||
      typeof connectionPersistence?.writeAudit !== "function" ||
      typeof credentialVault?.storeSecret !== "function" ||
      typeof credentialVault?.revokeSecret !== "function" ||
      typeof connectionPersistence?.recordSecretCleanup !== "function" ||
      typeof connectionPersistence?.completeSecretCleanup !== "function" ||
      typeof connectionPersistence?.recordVaultManualReview !== "function" ||
      typeof refreshGate?.disableRefresh !== "function" ||
      typeof pollingPersistence?.initializePollingState !== "function" ||
      typeof tokenExchange?.exchange !== "function" ||
      typeof loadProviderOAuthConfig !== "function" ||
      typeof loadVerifiedMemberEmail !== "function" || typeof fetchImpl !== "function") {
    throw new TypeError("Trusted personal mailbox composition dependencies are required.");
  }

  const transactions = createMailboxOAuthTransactionService({
    ...transactionStore, now
  });
  const urlBuilder = createMailboxOAuthAuthorizationUrlBuilder();
  const grants = createMailboxOAuthGrantService({
    transactionService: transactions, tokenExchange, loadProviderOAuthConfig,
    loadVerifiedMemberEmail, fetchImpl, now
  });
  const connections = createMailboxConnectionService({
    authorizeActor, exchangeAuthorization: grants.exchangeAuthorization,
    storeSecret: credentialVault.storeSecret,
    revokeSecret: credentialVault.revokeSecret,
    disableRefresh: refreshGate.disableRefresh,
    recordSecretCleanup: connectionPersistence.recordSecretCleanup,
    completeSecretCleanup: connectionPersistence.completeSecretCleanup,
    recordVaultManualReview: connectionPersistence.recordVaultManualReview,
    saveConnection: connectionPersistence.saveConnection,
    loadConnection: connectionPersistence.loadConnection,
    writeAudit: connectionPersistence.writeAudit,
    initializePollingState: pollingPersistence.initializePollingState,
    now
  });

  return Object.freeze({
    async beginAuthorization({ accountId, actorUid, provider, mode = "personal" }) {
      if (!ID.test(accountId ?? "") || !ID.test(actorUid ?? "") ||
          !PROVIDERS.has(provider) || mode !== "personal") {
        fail("invalid-argument", "Personal mailbox authorization request is invalid.");
      }
      const principal = await authorizeActor({ accountId, actorUid, mode: "personal" });
      if (!principal || principal.accountId !== accountId || principal.uid !== actorUid ||
          principal.status !== "active" || principal.role !== "member" ||
          typeof principal.email !== "string") {
        fail("permission-denied", "Verified active Employee membership is required.");
      }
      const config = await loadProviderOAuthConfig({ provider });
      if (!config || typeof config.clientId !== "string" ||
          typeof config.redirectUri !== "string" ||
          (provider === "microsoft_graph" && typeof config.tenant !== "string")) {
        fail("failed-precondition", "Mailbox OAuth server configuration is incomplete.");
      }
      const transaction = await transactions.begin({ accountId, actorUid, provider });
      const authorizationUrl = urlBuilder.build({
        provider, clientId: config.clientId, redirectUri: config.redirectUri,
        state: transaction.state, codeChallenge: transaction.codeChallenge,
        ...(provider === "microsoft_graph" ? { tenant: config.tenant } : {})
      });
      return Object.freeze({
        provider, authorizationUrl, expiresAt: transaction.expiresAt
      });
    },

    async completeAuthorization({ accountId, actorUid, provider, allowedSenders, authorizationPayload }) {
      return connections.connect({
        accountId, actorUid, mode: "personal", provider, allowedSenders,
        authorizationPayload
      });
    },

    async revoke({ accountId, actorUid, connectionId }) {
      return connections.revoke({ accountId, actorUid, connectionId });
    }
  });
}
