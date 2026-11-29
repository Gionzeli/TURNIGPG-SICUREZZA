import { randomUUID } from "node:crypto";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const PROVIDERS = new Set(["imap", "gmail_api", "microsoft_graph", "custom_api"]);
const MODES = new Set(["personal", "shared"]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function email(value) {
  if (typeof value !== "string" || value.length > 254) return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}
function requireId(value, label) {
  if (typeof value !== "string" || !ID.test(value)) fail("invalid-argument", "Invalid " + label + ".");
  return value;
}
function secretRefMatchesScope(secretRef, accountId, connectionId) {
  if (typeof secretRef !== "string" || secretRef.length > 512) return false;
  const match = /^mailbox\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{16,128})$/.exec(secretRef);
  return !!match && match[1] === accountId && match[2] === connectionId;
}
function normalizeSenders(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 30) {
    fail("invalid-argument", "Between one and thirty approved sender addresses are required.");
  }
  const normalized = values.map(email);
  if (normalized.some(value => !value) || new Set(normalized).size !== normalized.length) {
    fail("invalid-argument", "Sender allowlist contains an invalid or duplicate address.");
  }
  return normalized.sort();
}

/**
 * Server-only mailbox connection lifecycle.
 * Provider adapters must verify authorization and produce the grant passed to
 * connect(). Raw credentials go directly to the injected secret vault and are
 * never returned or persisted in connection metadata.
 */
export function createMailboxConnectionService({
  authorizeActor, exchangeAuthorization, storeSecret, revokeSecret, disableRefresh,
  recordSecretCleanup, completeSecretCleanup, recordVaultManualReview, saveConnection, loadConnection, writeAudit,
  initializePollingState,
  now = () => Date.now(),
  createConnectionId = () => randomUUID().replaceAll("-", "")
}) {
  for (const [name, fn] of Object.entries({
    authorizeActor, exchangeAuthorization, storeSecret, revokeSecret, disableRefresh,
    recordSecretCleanup, completeSecretCleanup, recordVaultManualReview, saveConnection, loadConnection, writeAudit,
    initializePollingState
  })) if (typeof fn !== "function") throw new TypeError(name + " dependency is required.");

  async function disableRefreshAndConfirm({ accountId, connectionId }) {
    const result = await disableRefresh({ accountId, connectionId });
    if (result?.status !== "revocation_pending") {
      fail("failed-precondition", "Mailbox refresh disable was not confirmed.");
    }
  }

  async function cleanupSecret({ accountId, connectionId, secretRef, reason, completeTicket = true }) {
    // Persist the retry ticket before attempting remote deletion. A failed
    // provider/vault call therefore remains discoverable after process exit.
    await recordSecretCleanup({
      accountId, connectionId, secretRef, reason, timestamp: now()
    });
    // The durable ticket is visible to the worker before the gate operation.
    // The worker independently verifies revocationPending before deletion.
    await disableRefreshAndConfirm({ accountId, connectionId });
    await revokeSecret({ secretRef, accountId, connectionId });
    if (completeTicket) await completeSecretCleanup({ accountId, connectionId, timestamp: now() });
  }

  async function deferSecretCleanup({ accountId, connectionId, secretRef, reason }) {
    // If connection metadata cannot be read, retain a durable intent when
    // possible and fence refresh. Never delete here: the cleanup worker must
    // first prove that persisted connection metadata is no longer active.
    try {
      await recordSecretCleanup({
        accountId, connectionId, secretRef, reason, timestamp: now()
      });
    } catch {
      // Preserve the original setup failure; the secret remains undeleted.
    }
    try {
      await disableRefreshAndConfirm({ accountId, connectionId });
    } catch {
      // The durable ticket (if written) remains blocked by the worker gate.
    }
  }

  async function authorize({ accountId, actorUid, mode }) {
    const principal = await authorizeActor({ accountId, actorUid, mode });
    if (!principal || principal.accountId !== accountId || principal.uid !== actorUid ||
        principal.status !== "active") fail("permission-denied", "Active canonical membership is required.");
    if (mode === "personal") {
      if (principal.role !== "member" || !ID.test(principal.employeeId ?? "")) {
        fail("permission-denied", "Personal mailbox connections require an active Employee member.");
      }
    } else if (principal.permissions?.manageSharedMailboxConnections !== true) {
      fail("permission-denied", "Explicit shared-mailbox management permission is required.");
    }
    return principal;
  }

  return Object.freeze({
    async connect({ accountId, actorUid, mode, provider, allowedSenders, authorizationPayload }) {
      requireId(accountId, "account");
      requireId(actorUid, "actor");
      if (!MODES.has(mode) || !PROVIDERS.has(provider)) fail("invalid-argument", "Unsupported mailbox mode or provider.");
      const principal = await authorize({ accountId, actorUid, mode });
      const senders = normalizeSenders(allowedSenders);
      const connectionId = requireId(createConnectionId(), "connection");
      const grant = await exchangeAuthorization({
        accountId, connectionId, mode, provider, actorUid, authorizationPayload
      });
      const mailboxAddress = email(grant?.mailboxAddress);
      if (!grant || grant.provider !== provider || grant.mailboxVerified !== true ||
          !mailboxAddress || grant.secretMaterial == null) {
        fail("permission-denied", "Mailbox authorization or address verification failed.");
      }
      if (mode === "personal" && mailboxAddress !== email(principal.email)) {
        fail("permission-denied", "Personal mailbox must match the verified member email.");
      }
      const secretRef = await storeSecret({
        accountId, connectionId, provider, secretMaterial: grant.secretMaterial
      });
      if (!secretRefMatchesScope(secretRef, accountId, connectionId)) {
        // Persist a manual-review record using only a one-way fingerprint of
        // the untrusted reference. Never place this value in an auto-cleanup
        // ticket or use it as a deletion target.
        const syntacticallyValid = typeof secretRef === "string" && secretRef.length <= 512 &&
          /^mailbox\\/[A-Za-z0-9_-]{1,128}\\/[A-Za-z0-9_-]{1,128}\\/[A-Za-z0-9_-]{16,128}$/.test(secretRef);
        await recordVaultManualReview({
          accountId, connectionId,
          classification: syntacticallyValid ? "cross_scope_reference" : "malformed_reference",
          referenceFingerprint: typeof secretRef === "string"
            ? (await import("node:crypto")).createHash("sha256").update(secretRef).digest("hex")
            : null,
          referenceLength: typeof secretRef === "string" ? secretRef.length : null,
          timestamp: now()
        });
        fail("failed-precondition", "Credential vault returned an invalid or mismatched secret reference; manual vault review is required.");
      }
      const timestamp = now();
      const connection = {
        accountId, connectionId, provider, mode, status: "active",
        mailboxAddress, allowedSenders: senders,
        ownerUid: mode === "personal" ? principal.uid : null,
        ownerEmployeeId: mode === "personal" ? principal.employeeId : null,
        createdByUid: principal.uid, createdAt: timestamp, updatedAt: timestamp,
        credentialSecretRef: secretRef,
        consent: { grantedByUid: principal.uid, grantedAt: timestamp, version: 1 }
      };
      try {
        await saveConnection({ accountId, connectionId, connection });
        await initializePollingState({ accountId, connectionId, timestamp });
        await writeAudit({
          accountId, actorUid: principal.uid, action: "mailbox_connection_created",
          connectionId, mode, provider, timestamp
        });
      } catch (error) {
        // Never delete a credential while persisted metadata still advertises
        // an active connection. Cleanup is safe only after pending is durable,
        // or when no connection metadata was created at all.
        let cleanupAllowed = false;
        let cleanupMetadataExists = true;
        let cleanupConnection = { ...connection, status: "revocation_pending", updatedAt: now() };
        try {
          await saveConnection({ accountId, connectionId, connection: cleanupConnection });
          cleanupAllowed = true;
        } catch {
          try {
            const persisted = await loadConnection({ accountId, connectionId });
            cleanupMetadataExists = !!persisted;
            if (persisted) cleanupConnection = persisted;
            cleanupAllowed = !persisted || persisted.status === "revocation_pending";
            if (!cleanupAllowed) {
              // An active, revoked, or otherwise unexpected persisted state is
              // not permission to delete. Keep a durable ticket so the worker
              // can reconcile only the explicit failed-setup case.
              await deferSecretCleanup({
                accountId, connectionId, secretRef, reason: "connection_setup_failed"
              });
            }
          } catch {
            await deferSecretCleanup({
              accountId, connectionId, secretRef, reason: "connection_setup_failed"
            });
            throw error;
          }
        }
        if (cleanupAllowed) {
          // Keep the ticket pending until both secret deletion and metadata
          // finalization are durable. A retry can safely repeat either step.
          await cleanupSecret({
            accountId, connectionId, secretRef,
            reason: "connection_setup_failed", completeTicket: false
          });
          if (cleanupMetadataExists) {
            const completedAt = now();
            await writeAudit({
              accountId, actorUid: principal.uid, action: "mailbox_connection_revoked",
              connectionId, mode, provider, timestamp: completedAt
            });
            await saveConnection({
              accountId, connectionId,
              connection: {
                ...cleanupConnection, status: "revoked", credentialSecretRef: null,
                updatedAt: completedAt, revokedAt: completedAt
              }
            });
          }
          await completeSecretCleanup({ accountId, connectionId, timestamp: now() });
        }
        throw error;
      }
      return { connectionId, mode, provider, status: "active", mailboxAddress, allowedSenders: senders };
    },

    async revoke({ accountId, actorUid, connectionId }) {
      requireId(accountId, "account");
      requireId(actorUid, "actor");
      requireId(connectionId, "connection");
      const connection = await loadConnection({ accountId, connectionId });
      if (!connection || connection.accountId !== accountId || connection.connectionId !== connectionId) {
        fail("not-found", "Mailbox connection not found.");
      }
      const principal = await authorize({ accountId, actorUid, mode: connection.mode });
      if (connection.mode === "personal" &&
          (connection.ownerUid !== principal.uid || connection.ownerEmployeeId !== principal.employeeId)) {
        fail("permission-denied", "Only the owning employee may revoke a personal mailbox.");
      }
      if (connection.status === "revoked") return { connectionId, status: "revoked" };
      const timestamp = now();
      const pending = { ...connection, status: "revocation_pending", updatedAt: timestamp };
      await saveConnection({ accountId, connectionId, connection: pending });
      if (typeof connection.credentialSecretRef !== "string" || !connection.credentialSecretRef) {
        fail("failed-precondition", "Credential reference is missing; manual vault review is required.");
      }
      await cleanupSecret({
        accountId, connectionId, secretRef: connection.credentialSecretRef,
        reason: "connection_revoked"
      });
      // Record revocation completion only after the refresh gate and vault
      // cleanup have both completed; long-running deletion must not produce a
      // misleading earlier revokedAt timestamp.
      const completedAt = now();
      const revoked = {
        ...pending, status: "revoked", credentialSecretRef: null,
        updatedAt: completedAt, revokedAt: completedAt
      };
      // Write the immutable audit event before finalizing metadata. If audit
      // persistence fails, the connection remains revocation_pending and a
      // later retry can safely repeat cleanup and attempt the audit again.
      await writeAudit({
        accountId, actorUid: principal.uid, action: "mailbox_connection_revoked",
        connectionId, mode: connection.mode, provider: connection.provider,
        timestamp: completedAt
      });
      await saveConnection({ accountId, connectionId, connection: revoked });
      return { connectionId, status: "revoked" };
    }
  });
}
