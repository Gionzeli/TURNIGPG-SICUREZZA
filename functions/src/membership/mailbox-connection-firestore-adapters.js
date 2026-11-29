import { createHash } from "node:crypto";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUSES = new Set(["active", "revocation_pending", "revoked"]);
const MODES = new Set(["personal", "shared"]);
const PROVIDERS = new Set(["imap", "gmail_api", "microsoft_graph", "custom_api"]);
const CONNECTION_KEYS = new Set([
  "accountId", "connectionId", "provider", "mode", "status", "mailboxAddress",
  "allowedSenders", "ownerUid", "ownerEmployeeId", "createdByUid", "createdAt",
  "updatedAt", "credentialSecretRef", "consent", "revokedAt"
]);

function invalid(message) {
  const error = new Error(message);
  error.code = "invalid-argument";
  throw error;
}
function validId(value) { return typeof value === "string" && ID.test(value); }
function validSecretRef(value, accountId, connectionId) {
  if (typeof value !== "string" || value.length > 512) return false;
  const match = /^mailbox\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{16,128})$/.exec(value);
  return !!match && match[1] === accountId && match[2] === connectionId;
}
function validCleanupReason(value) {
  return typeof value === "string" && /^[a-z0-9_-]{1,64}$/.test(value);
}
function normalizedEmail(value) {
  return typeof value === "string" && value.length <= 254 &&
    value === value.trim().toLowerCase() && EMAIL.test(value);
}
function validPendingCleanupState(value) {
  if (["alertStatus", "alertAttempts", "alertNextAttemptAt", "alertLastErrorCode",
    "alertDeliveredAt", "alertResolvedAt"].some(key =>
      value[key] !== null && value[key] !== undefined)) return false;
  if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 1 ||
      !Number.isSafeInteger(value.attempts) || value.attempts < 1 || value.attempts >= 12 ||
      !Number.isSafeInteger(value.updatedAt) || value.updatedAt < value.createdAt) return false;
  if (value.attempts === 1) {
    return (value.nextAttemptAt === null || value.nextAttemptAt === undefined) &&
      (value.lastErrorCode === null || value.lastErrorCode === undefined);
  }
  return Number.isSafeInteger(value.nextAttemptAt) && value.nextAttemptAt >= value.updatedAt &&
    typeof value.lastErrorCode === "string" &&
    /^[a-z0-9_-]{1,64}$/.test(value.lastErrorCode);
}
function validPendingAlertState(value) {
  const attempts = value.alertAttempts ?? 0;
  if (!Number.isSafeInteger(attempts) || attempts < 0 ||
      !Number.isSafeInteger(value.updatedAt) || value.updatedAt < 1) return false;
  const initial = attempts === 0;
  const retryScheduled = Number.isSafeInteger(value.alertNextAttemptAt) &&
    value.alertNextAttemptAt >= value.updatedAt &&
    typeof value.alertLastErrorCode === "string" &&
    /^[a-z0-9_-]{1,64}$/.test(value.alertLastErrorCode);
  const noTerminalTimestamp =
    (value.alertDeliveredAt === null || value.alertDeliveredAt === undefined) &&
    (value.alertResolvedAt === null || value.alertResolvedAt === undefined);
  if (!noTerminalTimestamp) return false;
  if (initial) {
    return (value.alertNextAttemptAt === null || value.alertNextAttemptAt === undefined) &&
      (value.alertLastErrorCode === null || value.alertLastErrorCode === undefined);
  }
  return retryScheduled;
}
function validExhaustedCleanupState(value) {
  if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 1 ||
      !Number.isSafeInteger(value.updatedAt) || value.updatedAt < value.createdAt ||
      !Number.isSafeInteger(value.attempts) || value.attempts < 12 ||
      value.nextAttemptAt !== null ||
      typeof value.lastErrorCode !== "string" ||
      !/^[a-z0-9_-]{1,64}$/.test(value.lastErrorCode)) return false;
  if (value.alertStatus === "pending") return validPendingAlertState(value) &&
    (value.alertDeliveredAt === null || value.alertDeliveredAt === undefined) &&
    (value.alertResolvedAt === null || value.alertResolvedAt === undefined);
  if (value.alertStatus === "delivered") {
    const attempts = value.alertAttempts ?? 0;
    return Number.isSafeInteger(attempts) && attempts >= 0 &&
      (value.alertNextAttemptAt === null || value.alertNextAttemptAt === undefined) &&
      (value.alertLastErrorCode === null || value.alertLastErrorCode === undefined ||
        (typeof value.alertLastErrorCode === "string" &&
         /^[a-z0-9_-]{1,64}$/.test(value.alertLastErrorCode))) &&
      Number.isSafeInteger(value.alertDeliveredAt) && value.alertDeliveredAt >= 1 &&
      value.alertDeliveredAt <= value.updatedAt &&
      (value.alertResolvedAt === null || value.alertResolvedAt === undefined);
  }
  if (value.alertStatus === "resolved") {
    const attempts = value.alertAttempts ?? 0;
    const validRetryHistory = Number.isSafeInteger(attempts) && attempts >= 0 &&
      (attempts === 0
        ? (value.alertLastErrorCode === null || value.alertLastErrorCode === undefined)
        : typeof value.alertLastErrorCode === "string" &&
          /^[a-z0-9_-]{1,64}$/.test(value.alertLastErrorCode));
    return validRetryHistory &&
      Number.isSafeInteger(value.alertResolvedAt) && value.alertResolvedAt >= 1 &&
      value.alertResolvedAt <= value.updatedAt &&
      (value.alertNextAttemptAt === null || value.alertNextAttemptAt === undefined) &&
      (value.alertDeliveredAt === null || value.alertDeliveredAt === undefined);
  }
  return false;
}
function hasNoCleanupAlertMetadata(value) {
  return !["alertStatus", "alertAttempts", "alertNextAttemptAt", "alertLastErrorCode",
    "alertDeliveredAt", "alertResolvedAt"].some(key =>
      value[key] !== null && value[key] !== undefined);
}
function validCompleteCleanupState(value) {
  if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 1 ||
      !Number.isSafeInteger(value.completedAt) || value.completedAt < value.createdAt ||
      !Number.isSafeInteger(value.updatedAt) || value.updatedAt < value.completedAt) return false;
  if (!Number.isSafeInteger(value.attempts) || value.attempts < 1 ||
      value.nextAttemptAt !== null) return false;
  if (value.attempts >= 12) {
    return validExhaustedCleanupState({ ...value, status: "exhausted" }) &&
      ["delivered", "resolved"].includes(value.alertStatus);
  }
  // Ordinary completions must not retain partial exhaustion-alert metadata.
  if (!hasNoCleanupAlertMetadata(value)) return false;
  if (value.attempts === 1) {
    return value.lastErrorCode === null || value.lastErrorCode === undefined;
  }
  return typeof value.lastErrorCode === "string" &&
    /^[a-z0-9_-]{1,64}$/.test(value.lastErrorCode);
}
function validateConnection(accountId, connectionId, value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !CONNECTION_KEYS.has(key))) {
    invalid("Mailbox connection metadata contains unsupported fields.");
  }
  if (value.accountId !== accountId || value.connectionId !== connectionId ||
      !PROVIDERS.has(value.provider) || !MODES.has(value.mode) ||
      !STATUSES.has(value.status) || !normalizedEmail(value.mailboxAddress) ||
      !validId(value.createdByUid) || !Number.isSafeInteger(value.createdAt) ||
      !Number.isSafeInteger(value.updatedAt) || value.createdAt < 1 ||
      value.updatedAt < value.createdAt ||
      (value.status === "revoked"
        ? value.credentialSecretRef !== null
        : !validSecretRef(value.credentialSecretRef, accountId, connectionId)) ||
      !Array.isArray(value.allowedSenders) || value.allowedSenders.length < 1 ||
      value.allowedSenders.length > 30 ||
      value.allowedSenders.some(item => !normalizedEmail(item)) ||
      new Set(value.allowedSenders).size !== value.allowedSenders.length) {
    invalid("Mailbox connection metadata is malformed.");
  }
  if (value.mode === "personal" &&
      (!validId(value.ownerUid) || !validId(value.ownerEmployeeId) ||
       value.createdByUid !== value.ownerUid)) {
    invalid("Personal mailbox ownership metadata is invalid.");
  }
  if (value.mode === "shared" &&
      (value.ownerUid !== null || value.ownerEmployeeId !== null)) {
    invalid("Shared mailbox cannot carry a personal Employee owner.");
  }
  if (!value.consent || typeof value.consent !== "object" || Array.isArray(value.consent) ||
      Object.keys(value.consent).some(key => !["grantedByUid", "grantedAt", "version"].includes(key)) ||
      Object.keys(value.consent).length !== 3 ||
      value.consent.grantedByUid !== value.createdByUid ||
      !Number.isSafeInteger(value.consent.grantedAt) || value.consent.grantedAt < 1 ||
      value.consent.grantedAt !== value.createdAt || value.consent.version !== 1) {
    invalid("Mailbox consent metadata is invalid.");
  }
  if (value.status === "revoked" &&
      (!Number.isSafeInteger(value.revokedAt) || value.revokedAt < value.updatedAt || value.credentialSecretRef !== null)) {
    invalid("Revoked mailbox must not retain a credential reference.");
  }
  if (value.status !== "revoked" && value.revokedAt !== undefined) {
    invalid("Only revoked mailboxes may have a revokedAt timestamp.");
  }
}
function sameImmutableFields(before, after) {
  return ["accountId", "connectionId", "provider", "mode", "mailboxAddress",
    "allowedSenders", "ownerUid", "ownerEmployeeId", "createdByUid", "createdAt",
    "consent"].every(key =>
      JSON.stringify(before[key]) === JSON.stringify(after[key]));
}
function allowedTransition(before, after) {
  if (!before) return after.status === "active";
  if (!sameImmutableFields(before, after)) return false;
  if (before.status === "active") return after.status === "revocation_pending" &&
    after.credentialSecretRef === before.credentialSecretRef;
  if (before.status === "revocation_pending") {
    return (after.status === "revocation_pending" &&
        after.credentialSecretRef === before.credentialSecretRef) ||
      (after.status === "revoked" && before.credentialSecretRef !== null &&
        after.credentialSecretRef === null);
  }
  // Revoked is terminal. A stale concurrent finalization is handled as
  // an idempotent no-op by saveConnection; no later write may rewrite it.
  return false;
}

/**
 * Admin-SDK persistence adapter. Call only from trusted server code: Firestore
 * Rules deny client access to this canonical subtree. Credential references
 * are retained only in server-readable metadata, never returned to clients.
 */
export function createMailboxConnectionFirestoreAdapters(db) {
  if (!db || typeof db.doc !== "function" || typeof db.runTransaction !== "function") {
    throw new TypeError("A trusted Firestore Admin database is required.");
  }
  return Object.freeze({
    async saveConnection({ accountId, connectionId, connection }) {
      if (!validId(accountId) || !validId(connectionId)) invalid("Invalid mailbox connection path.");
      validateConnection(accountId, connectionId, connection);
      const ref = db.doc(`accounts/${accountId}/mailboxConnections/${connectionId}`);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        const previous = snapshot.exists ? snapshot.data() : null;
        if (previous?.status === "revoked" && connection.status === "revoked" &&
            sameImmutableFields(previous, connection) &&
            previous.credentialSecretRef === null && connection.credentialSecretRef === null) {
          // A concurrent retry may have loaded revocation_pending before
          // another request committed revoked. Preserve the first final state.
          return;
        }
        if (!allowedTransition(previous, connection)) {
          const error = new Error("Mailbox connection state transition is not permitted.");
          error.code = "failed-precondition";
          throw error;
        }
        tx.set(ref, connection);
      });
    },

    async loadConnection({ accountId, connectionId }) {
      if (!validId(accountId) || !validId(connectionId)) return null;
      const snapshot = await db.doc(
        `accounts/${accountId}/mailboxConnections/${connectionId}`
      ).get();
      if (!snapshot.exists) return null;
      const connection = snapshot.data();
      try { validateConnection(accountId, connectionId, connection); }
      catch {
        const error = new Error("Persisted mailbox connection metadata is malformed; cleanup must be deferred.");
        error.code = "failed-precondition";
        throw error;
      }
      return connection;
    },

    async recordVaultManualReview({
      accountId, connectionId, classification, referenceFingerprint,
      referenceLength, timestamp = Date.now()
    }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !["malformed_reference", "cross_scope_reference"].includes(classification) ||
          (referenceFingerprint !== null &&
            (typeof referenceFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(referenceFingerprint))) ||
          (referenceLength !== null &&
            (!Number.isSafeInteger(referenceLength) || referenceLength < 0 || referenceLength > 1000000)) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Mailbox vault manual-review ticket is malformed.");
      }
      const ref = db.doc(`accounts/${accountId}/mailboxVaultManualReview/${connectionId}`);
      const record = {
        accountId, connectionId, classification,
        referenceFingerprint: referenceFingerprint ?? null,
        referenceLength: referenceLength ?? null,
        status: "open", createdAt: timestamp, updatedAt: timestamp
      };
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (snapshot.exists) {
          const previous = snapshot.data();
          const sameTicket = previous && previous.accountId === accountId &&
            previous.connectionId === connectionId && previous.classification === classification &&
            previous.referenceFingerprint === record.referenceFingerprint &&
            previous.referenceLength === record.referenceLength &&
            previous.status === "open" && Number.isSafeInteger(previous.createdAt) &&
            previous.createdAt > 0 && Number.isSafeInteger(previous.updatedAt) &&
            previous.updatedAt >= previous.createdAt;
          if (!sameTicket) {
            const error = new Error("A conflicting vault manual-review ticket exists.");
            error.code = "failed-precondition";
            throw error;
          }
          return;
        }
        tx.create(ref, record);
      });
    },

    async listOpenVaultManualReviews({ accountId, limit = 50 }) {
      if (!validId(accountId) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        invalid("Vault manual-review query is malformed.");
      }
      if (typeof db.collection !== "function") {
        const error = new Error("Firestore collection queries are unavailable.");
        error.code = "failed-precondition";
        throw error;
      }
      const snapshot = await db.collection(`accounts/${accountId}/mailboxVaultManualReview`)
        .where("status", "==", "open").orderBy("createdAt", "asc").limit(limit).get();
      return snapshot.docs.map(doc => {
        const value = doc.data();
        if (!value || value.accountId !== accountId || value.connectionId !== doc.id ||
            !validId(value.connectionId) ||
            !["malformed_reference", "cross_scope_reference"].includes(value.classification) ||
            (value.referenceFingerprint !== null &&
              (typeof value.referenceFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(value.referenceFingerprint))) ||
            (value.referenceLength !== null &&
              (!Number.isSafeInteger(value.referenceLength) || value.referenceLength < 0 || value.referenceLength > 1000000)) ||
            value.status !== "open" || !Number.isSafeInteger(value.createdAt) ||
            value.createdAt < 1 || !Number.isSafeInteger(value.updatedAt) ||
            value.updatedAt < value.createdAt) return null;
        return {
          accountId: value.accountId, connectionId: value.connectionId,
          classification: value.classification, referenceFingerprint: value.referenceFingerprint,
          referenceLength: value.referenceLength, status: value.status,
          createdAt: value.createdAt, updatedAt: value.updatedAt
        };
      }).filter(Boolean);
    },

    async recordSecretCleanup({ accountId, connectionId, secretRef, reason, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !validSecretRef(secretRef, accountId, connectionId) ||
          !validCleanupReason(reason) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Mailbox secret cleanup record is malformed.");
      }
      const ref = db.doc(`accounts/${accountId}/mailboxCredentialCleanup/${connectionId}`);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (snapshot.exists) {
          const previous = snapshot.data();
          const validExisting =
            (previous.status === "pending" && validPendingCleanupState(previous)) ||
            (previous.status === "exhausted" && validExhaustedCleanupState(previous)) ||
            (previous.status === "complete" && validCompleteCleanupState(previous));
          if (previous.accountId !== accountId || previous.connectionId !== connectionId ||
              previous.secretRef !== secretRef || previous.reason !== reason ||
              !validCleanupReason(previous.reason) || !validExisting) {
            const error = new Error("A conflicting cleanup record already exists.");
            error.code = "failed-precondition";
            throw error;
          }
          // Re-recording the same cleanup request is idempotent. Only a
          // confirmed worker failure may advance the retry attempt counter.
          return;
        }
        tx.set(ref, {
          accountId, connectionId, secretRef, reason, status: "pending",
          attempts: 1, nextAttemptAt: null, lastErrorCode: null,
          createdAt: timestamp, updatedAt: timestamp
        });
      });
    },

    async listPendingSecretCleanup({ accountId, limit = 50 }) {
      if (!validId(accountId) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        invalid("Mailbox cleanup query is malformed.");
      }
      if (typeof db.collection !== "function") {
        const error = new Error("Firestore collection queries are unavailable.");
        error.code = "failed-precondition";
        throw error;
      }
      const snapshot = await db.collection(`accounts/${accountId}/mailboxCredentialCleanup`)
        .where("status", "==", "pending").orderBy("nextAttemptAt", "asc").limit(limit).get();
      return snapshot.docs.map(doc => {
        const value = doc.data();
        if (!value || value.accountId !== accountId ||
            typeof value.connectionId !== "string" || !validId(value.connectionId) ||
            doc.id !== value.connectionId ||
            !validSecretRef(value.secretRef, accountId, value.connectionId) ||
            !validCleanupReason(value.reason) || value.status !== "pending" || !validPendingCleanupState(value)) return null;
        return value;
      }).filter(Boolean);
    },

    async loadSecretCleanup({ accountId, connectionId }) {
      if (!validId(accountId) || !validId(connectionId)) return null;
      const snapshot = await db.doc(
        `accounts/${accountId}/mailboxCredentialCleanup/${connectionId}`
      ).get();
      if (!snapshot.exists) return null;
      const value = snapshot.data();
      if (!value || value.accountId !== accountId || value.connectionId !== connectionId ||
          !validSecretRef(value.secretRef, accountId, connectionId) ||
          !validCleanupReason(value.reason) || !["pending", "exhausted", "complete"].includes(value.status) ||
          !Number.isSafeInteger(value.attempts) || value.attempts < 1 ||
          (value.status === "pending" && !validPendingCleanupState(value)) ||
          (value.status === "exhausted" && !validExhaustedCleanupState(value)) ||
          (value.status === "complete" && !validCompleteCleanupState(value))) return null;
      return value;
    },

    async recordSecretCleanupFailure({ accountId, connectionId, secretRef, attempts, nextAttemptAt, lastErrorCode, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !validSecretRef(secretRef, accountId, connectionId) ||
          !Number.isSafeInteger(attempts) || attempts < 2 || attempts > 1000 ||
          !(attempts >= 12
            ? nextAttemptAt === null
            : Number.isSafeInteger(nextAttemptAt) && nextAttemptAt >= timestamp) ||
          typeof lastErrorCode !== "string" || !/^[a-z0-9_-]{1,64}$/.test(lastErrorCode) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Cleanup retry update is malformed.");
      }
      const ref = db.doc(`accounts/${accountId}/mailboxCredentialCleanup/${connectionId}`);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          const error = new Error("Cleanup ticket not found.");
          error.code = "not-found";
          throw error;
        }
        const previous = snapshot.data();
        if (previous.accountId !== accountId || previous.connectionId !== connectionId ||
            previous.secretRef !== secretRef || !validCleanupReason(previous.reason) ||
            previous.status !== "pending" || !validPendingCleanupState(previous) || timestamp < previous.updatedAt ||
            attempts !== previous.attempts + 1) {
          const error = new Error("Cleanup retry ticket is stale or conflicting.");
          error.code = "failed-precondition";
          throw error;
        }
        const exhausted = attempts >= 12;
        tx.set(ref, {
          ...previous,
          status: exhausted ? "exhausted" : "pending",
          attempts,
          nextAttemptAt: exhausted ? null : nextAttemptAt,
          lastErrorCode,
          alertStatus: exhausted ? "pending" : null,
          alertAttempts: exhausted ? 0 : null,
          alertNextAttemptAt: exhausted ? null : null,
          alertLastErrorCode: null,
          alertDeliveredAt: null,
          updatedAt: timestamp
        });
      });
    },

    async listPendingCleanupAlerts({ accountId, limit = 50 }) {
      if (!validId(accountId) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        invalid("Cleanup alert query is malformed.");
      }
      if (typeof db.collection !== "function") {
        const error = new Error("Firestore collection queries are unavailable.");
        error.code = "failed-precondition";
        throw error;
      }
      const snapshot = await db.collection("accounts/" + accountId + "/mailboxCredentialCleanup")
        .where("status", "==", "exhausted")
        .where("alertStatus", "==", "pending")
        .orderBy("alertNextAttemptAt", "asc").limit(limit).get();
      return snapshot.docs.map(doc => {
        const value = doc.data();
        if (!value || value.accountId !== accountId ||
            typeof value.connectionId !== "string" || !validId(value.connectionId) ||
            doc.id !== value.connectionId || !validCleanupReason(value.reason) ||
            value.status !== "exhausted" || value.alertStatus !== "pending" ||
            !validExhaustedCleanupState(value)) return null;
        // Alert consumers receive a strict DTO; never expose secretRef,
        // provider metadata, or unrelated ticket fields to the notifier.
        return {
          accountId: value.accountId,
          connectionId: value.connectionId,
          status: value.status,
          alertStatus: value.alertStatus,
          createdAt: value.createdAt,
          updatedAt: value.updatedAt,
          attempts: value.attempts,
          nextAttemptAt: value.nextAttemptAt,
          lastErrorCode: value.lastErrorCode,
          alertAttempts: value.alertAttempts ?? 0,
          alertNextAttemptAt: value.alertNextAttemptAt ?? null,
          alertLastErrorCode: value.alertLastErrorCode ?? null
        };
      }).filter(Boolean);
    },

    async recordCleanupAlertFailure({ accountId, connectionId, attempts, nextAttemptAt, lastErrorCode, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !Number.isSafeInteger(attempts) || attempts < 1 ||
          !Number.isSafeInteger(nextAttemptAt) || nextAttemptAt < timestamp ||
          typeof lastErrorCode !== "string" || !/^[a-z0-9_-]{1,64}$/.test(lastErrorCode) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Cleanup alert retry update is malformed.");
      }
      const ref = db.doc("accounts/" + accountId + "/mailboxCredentialCleanup/" + connectionId);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          const error = new Error("Cleanup alert ticket not found.");
          error.code = "not-found";
          throw error;
        }
        const previous = snapshot.data();
        if (previous.accountId !== accountId || previous.connectionId !== connectionId ||
            !validCleanupReason(previous.reason) || previous.status !== "exhausted" || previous.alertStatus !== "pending" ||
            !validExhaustedCleanupState(previous) || !validPendingAlertState(previous) ||
            timestamp < previous.updatedAt ||
            attempts !== (previous.alertAttempts ?? 0) + 1) {
          const error = new Error("Cleanup alert retry is stale or conflicting.");
          error.code = "failed-precondition";
          throw error;
        }
        tx.set(ref, {
          ...previous, alertAttempts: attempts, alertNextAttemptAt: nextAttemptAt,
          alertLastErrorCode: lastErrorCode, updatedAt: timestamp
        });
      });
    },

    async markCleanupAlertDelivered({ accountId, connectionId, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Cleanup alert acknowledgement is malformed.");
      }
      const ref = db.doc("accounts/" + accountId + "/mailboxCredentialCleanup/" + connectionId);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          const error = new Error("Cleanup alert ticket not found.");
          error.code = "not-found";
          throw error;
        }
        const previous = snapshot.data();
        if (previous.accountId !== accountId || previous.connectionId !== connectionId ||
            !validCleanupReason(previous.reason) || previous.status !== "exhausted") {
          const error = new Error("Cleanup alert ticket is not exhausted.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.alertStatus === "delivered") {
          const validDelivered = validExhaustedCleanupState({
            ...previous, status: "exhausted"
          });
          if (!validDelivered) {
            const error = new Error("Delivered cleanup alert metadata is malformed.");
            error.code = "failed-precondition";
            throw error;
          }
          return;
        }
        if (previous.alertStatus !== "pending" || !validExhaustedCleanupState(previous) ||
            !validPendingAlertState(previous) || timestamp < previous.updatedAt) {
          const error = new Error("Cleanup alert is not pending.");
          error.code = "failed-precondition";
          throw error;
        }
        tx.set(ref, { ...previous, alertStatus: "delivered", alertDeliveredAt: timestamp, alertNextAttemptAt: null, updatedAt: timestamp });
      });
    },

    async completeSecretCleanup({ accountId, connectionId, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Mailbox secret cleanup completion is malformed.");
      }
      const ref = db.doc(`accounts/${accountId}/mailboxCredentialCleanup/${connectionId}`);
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          const error = new Error("Cleanup record not found.");
          error.code = "not-found";
          throw error;
        }
        const previous = snapshot.data();
        if (previous.accountId !== accountId || previous.connectionId !== connectionId ||
            !validCleanupReason(previous.reason) ||
            !validSecretRef(previous.secretRef, accountId, connectionId)) {
          const error = new Error("Cleanup record is malformed.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.status === "complete") {
          if (!validCompleteCleanupState(previous)) {
            const error = new Error("Completed cleanup record metadata is malformed.");
            error.code = "failed-precondition";
            throw error;
          }
          return;
        }
        if (!["pending", "exhausted"].includes(previous.status)) {
          const error = new Error("Cleanup record is not pending or exhausted.");
          error.code = "failed-precondition";
          throw error;
        }
        if ((previous.status === "pending" &&
             (!validPendingCleanupState(previous) || !hasNoCleanupAlertMetadata(previous))) ||
            (previous.status === "exhausted" && !validExhaustedCleanupState(previous)) ||
            timestamp < previous.updatedAt) {
          const error = new Error("Cleanup ticket retry metadata is malformed.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.status === "exhausted" &&
            previous.alertStatus !== "pending" && previous.alertStatus !== "delivered") {
          const error = new Error("Exhausted cleanup alert state is invalid for completion.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.alertStatus === "pending" && !validPendingAlertState(previous)) {
          const error = new Error("Pending cleanup alert metadata is malformed.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.alertStatus !== undefined && previous.alertStatus !== null &&
            previous.alertStatus !== "pending" && previous.alertStatus !== "delivered") {
          const error = new Error("Cleanup alert state is not valid for completion.");
          error.code = "failed-precondition";
          throw error;
        }
        if (previous.alertStatus === "delivered" &&
            (!Number.isSafeInteger(previous.alertDeliveredAt) || previous.alertDeliveredAt < 1 ||
             (previous.alertNextAttemptAt !== null && previous.alertNextAttemptAt !== undefined))) {
          const error = new Error("Delivered cleanup alert metadata is malformed.");
          error.code = "failed-precondition";
          throw error;
        }
        // A later successful/manual deletion may recover a ticket after the
        // automated retry ceiling. Resolve its undelivered exhaustion alert.
        tx.set(ref, {
          ...previous, status: "complete", completedAt: timestamp, updatedAt: timestamp,
          nextAttemptAt: null,
          ...(previous.alertStatus === "pending"
            ? {alertStatus: "resolved", alertResolvedAt: timestamp, alertNextAttemptAt: null}
            : {})
        });
      });
    },

    async finalizeSetupFailure({ accountId, connectionId, secretRef, timestamp = Date.now() }) {
      if (!validId(accountId) || !validId(connectionId) ||
          !validSecretRef(secretRef, accountId, connectionId) ||
          !Number.isSafeInteger(timestamp) || timestamp < 1) {
        invalid("Mailbox setup cleanup finalization is malformed.");
      }
      const connectionRef = db.doc(`accounts/${accountId}/mailboxConnections/${connectionId}`);
      const eventKey = createHash("sha256")
        .update([accountId, connectionId, "mailbox_connection_revoked"].join("\\0"))
        .digest("hex");
      const auditRef = db.doc(`accounts/${accountId}/mailboxConnectionAudit/${eventKey}`);
      let result = "missing";
      await db.runTransaction(async tx => {
        const [connectionSnapshot, auditSnapshot] = await Promise.all([
          tx.get(connectionRef), tx.get(auditRef)
        ]);
        if (!connectionSnapshot.exists) {
          result = "missing";
          return;
        }
        const current = connectionSnapshot.data();
        try { validateConnection(accountId, connectionId, current); }
        catch {
          const error = new Error("Mailbox setup cleanup metadata is malformed.");
          error.code = "failed-precondition";
          throw error;
        }
        if (current.status === "revocation_pending") {
          if (current.credentialSecretRef !== secretRef || timestamp < current.updatedAt) {
            const error = new Error("Mailbox setup cleanup metadata no longer matches its ticket.");
            error.code = "failed-precondition";
            throw error;
          }
        } else if (current.status !== "revoked" || current.credentialSecretRef !== null) {
          const error = new Error("Mailbox setup cleanup cannot finalize an active connection.");
          error.code = "failed-precondition";
          throw error;
        }
        const auditRecord = {
          accountId, actorUid: current.createdByUid,
          action: "mailbox_connection_revoked", connectionId,
          mode: current.mode, provider: current.provider, timestamp
        };
        if (auditSnapshot.exists) {
          const previous = auditSnapshot.data();
          const sameEvent = previous &&
            ["accountId", "actorUid", "action", "connectionId", "mode", "provider"]
              .every(key => previous[key] === auditRecord[key]) &&
            Number.isSafeInteger(previous.timestamp) && previous.timestamp > 0;
          if (!sameEvent) {
            const error = new Error("A conflicting immutable mailbox revocation audit event exists.");
            error.code = "failed-precondition";
            throw error;
          }
        } else {
          tx.create(auditRef, auditRecord);
        }
        if (current.status === "revocation_pending") {
          tx.set(connectionRef, {
            ...current, status: "revoked", credentialSecretRef: null,
            updatedAt: timestamp, revokedAt: timestamp
          });
        }
        result = "revoked";
      });
      return Object.freeze({status: result});
    },

    async writeAudit(event) {
      if (!event || !validId(event.accountId) || !validId(event.actorUid) ||
          !validId(event.connectionId) ||
          !["mailbox_connection_created", "mailbox_connection_revoked"].includes(event.action) ||
          !MODES.has(event.mode) || !PROVIDERS.has(event.provider) ||
          !Number.isSafeInteger(event.timestamp)) {
        invalid("Mailbox audit event is malformed.");
      }
      // Stable event identity makes retries idempotent. Timestamp is not
      // part of the key because a retry may happen later than the first write.
      const eventKey = createHash("sha256")
        .update([event.accountId, event.connectionId, event.action].join("\\0"))
        .digest("hex");
      const ref = db.doc(
        `accounts/${event.accountId}/mailboxConnectionAudit/${eventKey}`
      );
      const record = {
        accountId: event.accountId,
        actorUid: event.actorUid,
        action: event.action,
        connectionId: event.connectionId,
        mode: event.mode,
        provider: event.provider,
        timestamp: event.timestamp
      };
      try {
        await ref.create(record);
      } catch (error) {
        if (error?.code !== "already-exists" && error?.code !== 6 && error?.code !== "6") {
          throw error;
        }
        const existing = await ref.get();
        const previous = existing.exists ? existing.data() : null;
        const sameEvent = previous &&
          ["accountId", "actorUid", "action", "connectionId", "mode", "provider"]
            .every(key => previous[key] === record[key]) &&
          Number.isSafeInteger(previous.timestamp) && previous.timestamp > 0;
        if (!sameEvent) {
          const conflict = new Error("A conflicting immutable mailbox audit event exists.");
          conflict.code = "failed-precondition";
          throw conflict;
        }
        // Keep the first timestamp; repeated delivery is an acknowledgement,
        // not a new audit event.
      }
    }
  });
}
