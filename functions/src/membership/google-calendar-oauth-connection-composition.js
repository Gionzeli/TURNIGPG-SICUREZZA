import { randomUUID } from "node:crypto";
import { createMailboxOAuthAuthorizationUrlBuilder } from "./mailbox-oauth-authorization-url-builder.js";
import { createMailboxOAuthTransactionService } from "./mailbox-oauth-transaction-service.js";
import { createGoogleCalendarOAuthGrantService } from "./google-calendar-oauth-grant-service.js";
import { createGoogleCalendarOAuthStartService } from "./google-calendar-oauth-start-service.js";
import { createGoogleCalendarOAuthCallableHandlers } from "./google-calendar-oauth-callable-handlers.js";

const PROVIDER = "google_calendar_api";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE = /^[A-Za-z0-9_-]{16,128}$/;
const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events", "openid", "email"
];

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

/**
 * Server-only Calendar OAuth composition. It creates a provisioning record,
 * stores the first credential version under a fencing lease, attaches only
 * the opaque vault reference, and activates only after both writes succeed.
 *
 * This factory deliberately does not export/deploy HTTPS endpoints or create
 * Secret Manager resources. Resource provisioning and runtime configuration
 * remain separate deployment prerequisites.
 */
export function createGoogleCalendarOAuthConnectionComposition({
  verifyToken, authorizeActor, transactionStore, connectionStore, leaseService,
  initialCredentialVault, backend, ensureSecretForConnection, tokenExchange, loadProviderOAuthConfig,
  loadVerifiedMemberEmail, fetchImpl, createConnectionId = () => randomUUID().replace(/-/g, ""),
  createOperationId = () => randomUUID().replace(/-/g, ""),
  now = () => Date.now()
}) {
  if (typeof verifyToken !== "function" || typeof authorizeActor !== "function" ||
      typeof transactionStore?.saveTransaction !== "function" ||
      typeof transactionStore?.consumeTransaction !== "function" ||
      typeof connectionStore?.createProvisioning !== "function" ||
      typeof connectionStore?.attachCredentials !== "function" ||
      typeof connectionStore?.activate !== "function" ||
      typeof connectionStore?.loadActive !== "function" ||
      typeof connectionStore?.markProvisioningFailed !== "function" ||
      typeof connectionStore?.markProvisioningRevoked !== "function" ||
      typeof leaseService?.acquire !== "function" ||
      typeof leaseService?.release !== "function" ||
      typeof leaseService?.disable !== "function" ||
      typeof leaseService?.assertRevocationPending !== "function" ||
      typeof initialCredentialVault?.create !== "function" ||
      typeof backend?.revokeSecret !== "function" ||
      typeof ensureSecretForConnection !== "function" ||
      typeof tokenExchange?.exchange !== "function" ||
      typeof loadProviderOAuthConfig !== "function" ||
      typeof loadVerifiedMemberEmail !== "function" || typeof fetchImpl !== "function") {
    throw new TypeError("Trusted Google Calendar OAuth composition dependencies are required.");
  }

  const transactions = createMailboxOAuthTransactionService({...transactionStore, now});
  const authorizationUrlBuilder = createMailboxOAuthAuthorizationUrlBuilder();
  const oauthStartService = createGoogleCalendarOAuthStartService({
    transactionService: transactions, authorizationUrlBuilder, loadProviderOAuthConfig
  });
  const oauthGrantService = createGoogleCalendarOAuthGrantService({
    transactionService: transactions, tokenExchange, loadProviderOAuthConfig,
    loadVerifiedMemberEmail, fetchImpl, now
  });

  async function persistVerifiedGrant({accountId, actorUid, principal, grant}) {
    if (!ID.test(accountId ?? "") || !ID.test(actorUid ?? "") ||
        principal?.accountId !== accountId || principal?.uid !== actorUid ||
        principal?.status !== "active" || grant?.provider !== PROVIDER ||
        grant?.calendarVerified !== true || typeof grant.calendarAddress !== "string" ||
        typeof grant.providerUserId !== "string" || grant.calendarId !== "primary" ||
        !grant.secretMaterial || typeof grant.secretMaterial !== "object" ||
        !Array.isArray(grant.secretMaterial.scopes) ||
        !REQUIRED_SCOPES.every(scope => grant.secretMaterial.scopes.includes(scope))) {
      fail("permission-denied", "Verified Google Calendar grant is incomplete.");
    }

    const config = await loadProviderOAuthConfig({provider: PROVIDER});
    if (!config || typeof config.clientId !== "string" ||
        config.clientId.length < 8 || config.clientId.length > 256) {
      fail("failed-precondition", "Google Calendar OAuth client configuration is incomplete.");
    }

    const connectionId = createConnectionId();
    const operationId = createOperationId();
    if (!OPAQUE.test(connectionId ?? "") || !OPAQUE.test(operationId ?? "")) {
      fail("unavailable", "Google Calendar connection identity generation failed.");
    }

    let lease = null;
    let credential = null;
    let activated = false;
    let activationAttempted = false;
    try {
      await connectionStore.createProvisioning({
        accountId, connectionId, ownerUid: actorUid, provider: PROVIDER,
        calendarAddress: grant.calendarAddress, providerUserId: grant.providerUserId,
        calendarId: grant.calendarId, clientId: config.clientId,
        scopes: grant.secretMaterial.scopes
      });
      await ensureSecretForConnection({accountId, connectionId});
      lease = await leaseService.acquire({accountId, connectionId});
      if (!lease || !OPAQUE.test(lease.ownerId ?? "") ||
          !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken < 1) {
        fail("unavailable", "Google Calendar credential lease could not be acquired.");
      }
      credential = await initialCredentialVault.create({
        accountId, connectionId, provider: PROVIDER,
        secretMaterial: grant.secretMaterial,
        leaseProof: {ownerId: lease.ownerId, fencingToken: lease.fencingToken},
        operationId
      });
      if (!credential || typeof credential.secretRef !== "string" ||
          typeof credential.version !== "string") {
        fail("unavailable", "Google Calendar credential vault did not return a valid reference.");
      }
      await connectionStore.attachCredentials({
        accountId, connectionId, ownerUid: actorUid,
        secretRef: credential.secretRef, credentialVersion: credential.version
      });
      activationAttempted = true;
      const result = await connectionStore.activate({accountId, connectionId, ownerUid: actorUid});
      if (result?.status !== "active" || result.connectionId !== connectionId) {
        fail("unavailable", "Google Calendar connection activation was not confirmed.");
      }
      activated = true;
      return Object.freeze({connectionId, status: "active"});
    } catch (error) {
      // An activation response can be lost after Firestore committed. Confirm
      // the exact owner/reference before attempting compensation.
      if (activationAttempted) {
        let active;
        try { active = await connectionStore.loadActive({accountId, connectionId}); }
        catch { throw error; } // An unreadable activation outcome must never trigger destructive cleanup.
        if (active?.status === "active") {
          if (active.ownerUid === actorUid && active.secretRef === credential?.secretRef) {
            activated = true;
            return Object.freeze({connectionId, status: "active"});
          }
          throw error; // An unexpected active record is not ours to revoke.
        }
      }
      // A connection is never made active on a partial write. When a vault
      // reference is known, close the lease gate and tombstone that exact
      // reference. Failed cleanup remains durably marked for reconciliation.
      try {
        if (lease) {
          await leaseService.disable({accountId, connectionId});
          await leaseService.release({accountId, connectionId, lease});
        }
      } catch {}
      try {
        await connectionStore.markProvisioningFailed({
          accountId, connectionId, ownerUid: actorUid,
          secretRef: credential?.secretRef ?? null,
          cleanupRequired: Boolean(credential?.secretRef)
        });
      } catch {}
      if (credential?.secretRef && lease) {
        try {
          const gate = await leaseService.assertRevocationPending({accountId, connectionId});
          if (!gate.leaseActive) {
            const cleanupOperationId = createOperationId();
            if (OPAQUE.test(cleanupOperationId ?? "")) {
              const revoked = await backend.revokeSecret({secretRef: credential.secretRef, operationId: cleanupOperationId});
              if (revoked?.status === "revoked") await connectionStore.markProvisioningRevoked({
                accountId, connectionId, ownerUid: actorUid, secretRef: credential.secretRef
              });
            }
          }
        } catch {}
      }
      throw error;
    } finally {
      if (lease && activated) {
        try { await leaseService.release({accountId, connectionId, lease}); } catch {}
      }
    }
  }

  const handlers = createGoogleCalendarOAuthCallableHandlers({
    verifyToken, authorizeActor, oauthStartService, oauthGrantService,
    persistVerifiedGrant
  });

  return Object.freeze({handlers, persistVerifiedGrant, oauthStartService, oauthGrantService});
}
