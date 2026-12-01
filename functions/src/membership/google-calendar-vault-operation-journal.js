import { createHash } from "node:crypto";

const ID_RE = /^[A-Za-z0-9_-]{16,128}$/;
const SCOPE_RE = /^[A-Za-z0-9_-]{1,128}$/;
const REASONS = new Set([
  "create_response_ambiguous",
  "created_version_unaddressable",
  "pointer_commit_ambiguous",
  "conflict_cleanup_failed",
  "revocation_destroy_failed",
  "journal_completion_failed",
  "provider_write_claim_ambiguous",
  "provider_refresh_claim_ambiguous",
  "refresh_response_ambiguous",
  "operation_interrupted"
]);

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function operationIdFingerprint(operationId) {
  return createHash("sha256").update("google-calendar-vault-operation-id:v1|")
    .update(operationId).digest("hex");
}

function ticketIdFor({accountId, connectionId, operationId}) {
  // Length-prefix each component to avoid ambiguous tuple encodings.
  const tuple = [accountId, connectionId, operationId]
    .map(value => value.length + ":" + value).join("|");
  return createHash("sha256").update("google-calendar-vault-operation-review:v1|")
    .update(tuple).digest("hex");
}

/**
 * Durable operation journal for OAuth refresh and Secret Manager CAS.
 *
 * This low-level journal accepts an operationId that has already been
 * durably assigned. The account-scoped Firestore adapter provides
 * getOrCreateForTokenVersion, which transactionally creates a cryptographically
 * random ID and a stable request-key mapping before any provider side effect.
 */
export function createGoogleCalendarVaultOperationJournal({
  firestore, operationRefForOperation, reviewRefForOperation, now = () => Date.now()
}) {
  if (!firestore || typeof firestore.runTransaction !== "function" ||
      typeof operationRefForOperation !== "function" ||
      typeof reviewRefForOperation !== "function") {
    throw new TypeError("Google Calendar vault operation journal dependencies are required.");
  }

  function scope(input) {
    const {accountId, connectionId, operationId} = input || {};
    if (typeof accountId !== "string" || !SCOPE_RE.test(accountId) ||
        typeof connectionId !== "string" || !SCOPE_RE.test(connectionId) ||
        typeof operationId !== "string" || !ID_RE.test(operationId)) {
      throw failure("invalid-argument", "Google Calendar vault operation identity is invalid.");
    }
    const identity = Object.freeze({accountId, connectionId, operationId});
    const operationRef = operationRefForOperation(identity);
    const reviewRef = reviewRefForOperation({
      accountId, connectionId,
      ticketId: ticketIdFor(identity)
    });
    if (!operationRef || typeof operationRef.get !== "function" ||
        !reviewRef || typeof reviewRef.get !== "function") {
      throw new TypeError("Trusted google_calendar vault journal references are invalid.");
    }
    return {identity, operationRef, reviewRef};
  }

  function timestamp() {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) {
      throw failure("unavailable", "Google Calendar vault journal clock is invalid.");
    }
    return value;
  }

  return Object.freeze({
    async claimProviderRefresh(input) {
      const {identity, operationRef} = scope(input);
      const claimedAt = timestamp();
      try {
        await firestore.runTransaction(async transaction => {
          const snapshot = await transaction.get(operationRef);
          const current = snapshot?.data?.() || {};
          if (!snapshot?.exists || current.accountId !== identity.accountId ||
              current.connectionId !== identity.connectionId || current.operationId !== identity.operationId ||
              current.schemaVersion !== 1 || current.status !== "started") {
            throw failure("failed-precondition", "Google Calendar refresh operation cannot be claimed.");
          }
          transaction.update(operationRef, {status: "provider_refresh_started", updatedAt: claimedAt});
        });
      } catch (error) {
        if (error?.code === "failed-precondition") throw error;
        throw failure("unavailable", "Google Calendar provider-refresh claim could not be persisted.");
      }
      return Object.freeze({...identity, status: "provider_refresh_started"});
    },

    async claimProviderWrite(input) {
      const {identity, operationRef} = scope(input);
      const claimedAt = timestamp();
      try {
        await firestore.runTransaction(async transaction => {
          const snapshot = await transaction.get(operationRef);
          const current = snapshot?.data?.() || {};
          if (!snapshot?.exists || current.accountId !== identity.accountId ||
              current.connectionId !== identity.connectionId || current.operationId !== identity.operationId ||
              current.schemaVersion !== 1 || !["started", "provider_refresh_started"].includes(current.status)) {
            throw failure("failed-precondition", "Google Calendar vault operation cannot claim a provider write.");
          }
          transaction.update(operationRef, {status: "provider_write_started", updatedAt: claimedAt});
        });
      } catch (error) {
        if (error?.code === "failed-precondition") throw error;
        throw failure("unavailable", "Google Calendar vault provider-write claim could not be persisted.");
      }
      return Object.freeze({...identity, status: "provider_write_started"});
    },

    async complete(input) {
      const {identity, operationRef} = scope(input);
      const completedAt = timestamp();
      try {
        await firestore.runTransaction(async transaction => {
          const snapshot = await transaction.get(operationRef);
          const current = snapshot?.data?.() || {};
          if (!snapshot?.exists || current.accountId !== identity.accountId ||
              current.connectionId !== identity.connectionId || current.operationId !== identity.operationId ||
              current.schemaVersion !== 1 || current.status !== "provider_write_started") {
            throw failure("failed-precondition", "Google Calendar vault operation cannot be completed.");
          }
          transaction.update(operationRef, {status: "completed", updatedAt: completedAt});
        });
      } catch (error) {
        if (error?.code === "failed-precondition") throw error;
        throw failure("unavailable", "Google Calendar vault operation completion could not be persisted.");
      }
      return Object.freeze({...identity, status: "completed"});
    },

    async begin(input) {
      const {identity, operationRef} = scope(input);
      const startedAt = timestamp();
      try {
        await firestore.runTransaction(async transaction => {
          const snapshot = await transaction.get(operationRef);
          if (snapshot?.exists) {
            const current = snapshot.data?.() || {};
            if (current.accountId !== identity.accountId ||
                current.connectionId !== identity.connectionId ||
                current.operationId !== identity.operationId ||
                current.schemaVersion !== 1 ||
                !["started", "provider_refresh_started", "provider_write_started"].includes(current.status)) {
              throw failure("failed-precondition", "Google Calendar vault operation identity conflicts with its journal.");
            }
            return;
          }
          transaction.create(operationRef, {
            ...identity, schemaVersion: 1, status: "started", createdAt: startedAt
          });
        });
      } catch (error) {
        if (error?.code === "failed-precondition") throw error;
        throw failure("unavailable", "Google Calendar vault operation journal could not be persisted.");
      }
      return Object.freeze({...identity, status: "started"});
    },

    async recordReview(input) {
      const {identity, operationRef, reviewRef} = scope(input);
      const reason = input?.reason;
      if (!REASONS.has(reason)) {
        throw failure("invalid-argument", "Google Calendar vault review reason is invalid.");
      }
      const recordedAt = timestamp();
      try {
        await firestore.runTransaction(async transaction => {
          const [operationSnapshot, reviewSnapshot] = await Promise.all([
            transaction.get(operationRef), transaction.get(reviewRef)
          ]);
          if (!operationSnapshot?.exists) {
            throw failure("failed-precondition", "Google Calendar vault operation was not journaled.");
          }
          const operation = operationSnapshot.data?.() || {};
          if (operation.accountId !== identity.accountId ||
              operation.connectionId !== identity.connectionId ||
              operation.operationId !== identity.operationId ||
              operation.schemaVersion !== 1 ||
              !(["provider_write_started", "provider_refresh_started", "review_required"].includes(operation.status) ||
                (["provider_write_claim_ambiguous", "provider_refresh_claim_ambiguous", "operation_interrupted"].includes(reason) && operation.status === "started"))) {
            throw failure("failed-precondition", "Google Calendar vault operation is not reviewable.");
          }
          if (reviewSnapshot?.exists) {
            const existing = reviewSnapshot.data?.() || {};
            if (existing.accountId !== identity.accountId ||
                existing.connectionId !== identity.connectionId ||
                existing.operationIdFingerprint !== operationIdFingerprint(identity.operationId) ||
                existing.reason !== reason || existing.schemaVersion !== 2 ||
                existing.status !== "open" ||
                !Number.isSafeInteger(existing.createdAt) || existing.createdAt < 0) {
              // Idempotent retries may observe only the original open ticket.
              // A future resolver's terminal state must never be reported as
              // a newly-open ticket or silently reopened by a delayed retry.
              throw failure("failed-precondition", "Google Calendar vault review ticket is not open or its identity conflicts.");
            }
          } else {
            transaction.create(reviewRef, {
              accountId: identity.accountId, connectionId: identity.connectionId,
              operationIdFingerprint: operationIdFingerprint(identity.operationId),
              schemaVersion: 2, reason, status: "open", createdAt: recordedAt
            });
          }
          if (operation.status !== "review_required") {
            transaction.update(operationRef, {status: "review_required", reviewReason: reason, updatedAt: recordedAt});
          } else if (operation.reviewReason !== reason) {
            throw failure("failed-precondition", "Google Calendar vault operation already has a different review reason.");
          }
        });
      } catch (error) {
        if (error?.code === "failed-precondition") throw error;
        throw failure("unavailable", "Google Calendar vault review ticket could not be persisted.");
      }
      return Object.freeze({
        accountId: identity.accountId,
        connectionId: identity.connectionId,
        ticketId: ticketIdFor(identity),
        reason,
        status: "open"
      });
    }
  });
}
