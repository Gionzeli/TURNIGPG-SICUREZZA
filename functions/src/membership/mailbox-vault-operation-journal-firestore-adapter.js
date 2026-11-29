import { createMailboxVaultOperationJournal } from "./mailbox-vault-operation-journal.js";

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const OPERATION_ID_RE = /^[A-Za-z0-9_-]{16,128}$/;
const TICKET_ID_RE = /^[a-f0-9]{64}$/;

/**
 * Binds the operation journal to account-scoped Firestore collections.
 * Collection names and document paths are owned by this adapter; callers
 * cannot supply arbitrary document references.
 */
export function createMailboxVaultOperationJournalFirestoreAdapter({
  firestore, now = () => Date.now()
}) {
  if (!firestore || typeof firestore.doc !== "function" ||
      typeof firestore.runTransaction !== "function") {
    throw new TypeError("Firestore mailbox vault journal dependency is required.");
  }

  function accountPath(accountId) {
    if (typeof accountId !== "string" || !ID_RE.test(accountId)) {
      const error = new Error("Mailbox vault account scope is invalid.");
      error.code = "invalid-argument";
      throw error;
    }
    return "accounts/" + accountId;
  }

  return createMailboxVaultOperationJournal({
    firestore,
    now,
    operationRefForOperation({accountId, operationId}) {
      if (!OPERATION_ID_RE.test(operationId)) {
        const error = new Error("Mailbox vault operation identity is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      return firestore.doc(accountPath(accountId) +
        "/mailboxVaultOperations/" + operationId);
    },
    reviewRefForOperation({accountId, connectionId, ticketId}) {
      if (typeof connectionId !== "string" || !ID_RE.test(connectionId) ||
          typeof ticketId !== "string" || !TICKET_ID_RE.test(ticketId)) {
        const error = new Error("Mailbox vault review scope is invalid.");
        error.code = "invalid-argument";
        throw error;
      }
      return firestore.doc(accountPath(accountId) +
        "/mailboxVaultOperationReviews/" + ticketId);
    }
  });
}
