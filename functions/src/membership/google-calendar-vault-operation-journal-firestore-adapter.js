import { createHash, randomUUID } from "node:crypto";
import { createGoogleCalendarVaultOperationJournal } from "./google-calendar-vault-operation-journal.js";

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const OPERATION_ID_RE = /^[a-f0-9]{32}$/;
const TICKET_ID_RE = /^[a-f0-9]{64}$/;

/**
 * Binds the operation journal to account-scoped Firestore collections.
 * Collection names and document paths are owned by this adapter; callers
 * cannot supply arbitrary document references.
 */
export function createGoogleCalendarVaultOperationJournalFirestoreAdapter({
  firestore, now = () => Date.now()
}) {
  if (!firestore || typeof firestore.doc !== "function" ||
      typeof firestore.runTransaction !== "function") {
    throw new TypeError("Firestore googleCalendar vault journal dependency is required.");
  }

  function accountPath(accountId) {
    if (typeof accountId !== "string" || !ID_RE.test(accountId)) {
      const error = new Error("Google Calendar vault account scope is invalid.");
      error.code = "invalid-argument";
      throw error;
    }
    return "accounts/" + accountId;
  }

  const journal = createGoogleCalendarVaultOperationJournal({
    firestore,
    now,
    operationRefForOperation({accountId, operationId}) {
      if (!OPERATION_ID_RE.test(operationId)) {
        const error = new Error("Google Calendar vault operation identity is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      return firestore.doc(accountPath(accountId) +
        "/googleCalendarVaultOperations/" + operationId);
    },
    reviewRefForOperation({accountId, connectionId, ticketId}) {
      if (typeof connectionId !== "string" || !ID_RE.test(connectionId) ||
          typeof ticketId !== "string" || !TICKET_ID_RE.test(ticketId)) {
        const error = new Error("Google Calendar vault review scope is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      return firestore.doc(accountPath(accountId) +
        "/googleCalendarVaultOperationReviews/" + ticketId);
    }
  });

  function fingerprint(value) {
    return createHash("sha256").update(value, "utf8").digest("hex");
  }

  return Object.freeze({
    ...journal,
    async getOrCreateForTokenVersion({accountId, connectionId, provider, secretRef, version}) {
      const base = accountPath(accountId);
      if (typeof connectionId !== "string" || !ID_RE.test(connectionId) ||
          !["google_calendar_api"].includes(provider) ||
          typeof secretRef !== "string" || secretRef.length < 1 || secretRef.length > 512 ||
          typeof version !== "string" || version.length < 1 || version.length > 128) {
        const error = new Error("Google Calendar token operation request identity is invalid.");
        error.code = "invalid-argument"; throw error;
      }
      const tuple = [accountId, connectionId, provider, secretRef, version]
        .map(value => value.length + ":" + value).join("|");
      const requestKey = fingerprint("google-calendar-token-operation-request:v1|" + tuple);
      const requestRef = firestore.doc(base + "/googleCalendarVaultOperationRequests/" + requestKey);
      const requestIdentity = {
        accountId, connectionId, provider,
        secretRefFingerprint: fingerprint(secretRef),
        versionFingerprint: fingerprint(version), requestKey
      };
      let operationId;
      const createdAt = now();
      if (!Number.isSafeInteger(createdAt) || createdAt < 0) {
        const error = new Error("Google Calendar operation journal clock is invalid.");
        error.code = "unavailable"; throw error;
      }
      await firestore.runTransaction(async transaction => {
        const requestSnapshot = await transaction.get(requestRef);
        if (requestSnapshot?.exists) {
          const current = requestSnapshot.data?.() || {};
          if (current.accountId !== accountId || current.connectionId !== connectionId ||
              current.provider !== provider || current.secretRefFingerprint !== requestIdentity.secretRefFingerprint ||
              current.versionFingerprint !== requestIdentity.versionFingerprint || current.requestKey !== requestKey ||
              current.schemaVersion !== 1 || typeof current.operationId !== "string" ||
              !OPERATION_ID_RE.test(current.operationId)) {
            const error = new Error("Google Calendar token operation request identity conflicts.");
            error.code = "failed-precondition"; throw error;
          }
          operationId = current.operationId;
          const operationRef = firestore.doc(base + "/googleCalendarVaultOperations/" + operationId);
          const operationSnapshot = await transaction.get(operationRef);
          const operation = operationSnapshot?.data?.() || {};
          if (!operationSnapshot?.exists || operation.accountId !== accountId ||
              operation.connectionId !== connectionId || operation.operationId !== operationId ||
              operation.schemaVersion !== 1 ||
              !["started", "provider_refresh_started", "provider_write_started", "review_required", "completed"].includes(operation.status) ||
              !Number.isSafeInteger(operation.createdAt) || operation.createdAt < 0) {
            const error = new Error("Google Calendar token operation journal record is missing or malformed.");
            error.code = "failed-precondition"; throw error;
          }
          return;
        }
        operationId = randomUUID().replace(/-/g, "");
        const operationRef = firestore.doc(base + "/googleCalendarVaultOperations/" + operationId);
        const operationSnapshot = await transaction.get(operationRef);
        if (operationSnapshot?.exists) {
          const error = new Error("Google Calendar operation identity collision.");
          error.code = "failed-precondition"; throw error;
        }
        transaction.create(operationRef, {
          accountId, connectionId, operationId, schemaVersion: 1,
          status: "started", createdAt
        });
        transaction.create(requestRef, {
          ...requestIdentity, operationId, schemaVersion: 1, createdAt
        });
      });
      return operationId;
    }
  });
}
