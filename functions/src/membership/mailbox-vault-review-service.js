import { createHash, randomBytes, randomUUID } from "node:crypto";
import { resolveCanonicalMembership } from "./membership-policy.js";

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TICKET_RE = /^[a-f0-9]{64}$/;
const RESOLUTIONS = new Set([
  "provider_state_verified",
  "cleanup_independently_confirmed",
  "false_positive",
  "escalated"
]);
const PERMISSION = "dsm:review:mailbox-vault:account";
const REVIEW_REASONS = new Set([
  "create_response_ambiguous", "created_version_unaddressable",
  "pointer_commit_ambiguous", "conflict_cleanup_failed",
  "journal_completion_failed", "provider_write_claim_ambiguous",
  "provider_refresh_claim_ambiguous", "refresh_response_ambiguous",
  "operation_interrupted"
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}
function fingerprint(token) {
  return createHash("sha256").update("mailbox-vault-review-claim:v1|")
    .update(token).digest("hex");
}
function safeTime(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw fail("unavailable", "Mailbox review clock is invalid.");
  }
  return value;
}

/**
 * Isolated human-review state machine. reviewerUid MUST come from a verified
 * server-side identity boundary; it is deliberately not resolved from request
 * data here. This module is not a callable and is not wired into production.
 */
export function createMailboxVaultReviewService({
  firestore, accountRefFor, membershipRefFor, ticketRefFor, auditRefFor,
  now = () => Date.now(), claimLeaseMs = 5 * 60 * 1000
} = {}) {
  if (!firestore || typeof firestore.runTransaction !== "function" ||
      ![accountRefFor, membershipRefFor, ticketRefFor, auditRefFor].every(fn => typeof fn === "function") ||
      typeof now !== "function" || !Number.isSafeInteger(claimLeaseMs) ||
      claimLeaseMs < 60_000 || claimLeaseMs > 30 * 60 * 1000) {
    throw new TypeError("Trusted Firestore references, clock and bounded claim lease are required.");
  }

  function refs(accountId, ticketId, reviewerUid) {
    if (!ID_RE.test(accountId || "") || !TICKET_RE.test(ticketId || "") ||
        !ID_RE.test(reviewerUid || "")) {
      throw fail("invalid-argument", "Mailbox review selector is invalid.");
    }
    const identity = {accountId, ticketId, reviewerUid};
    const result = {
      account: accountRefFor(accountId),
      membership: membershipRefFor(accountId, reviewerUid),
      ticket: ticketRefFor(accountId, ticketId)
    };
    for (const [name, ref] of Object.entries(result)) {
      if (!ref || typeof ref.get !== "function") throw new TypeError("Trusted " + name + " reference required.");
    }
    return {identity, ...result};
  }

  async function authorized(transaction, identity, accountRef, membershipRef) {
    const [accountSnapshot, membershipSnapshot] = await Promise.all([
      transaction.get(accountRef), transaction.get(membershipRef)
    ]);
    if (!accountSnapshot?.exists || !membershipSnapshot?.exists) {
      throw fail("permission-denied", "Active canonical account reviewer required.");
    }
    const account = accountSnapshot.data?.() || {};
    if (account.accountId !== identity.accountId ||
        accountSnapshot.id !== identity.accountId ||
        account.status !== "active" ||
        !Number.isSafeInteger(account.schemaVersion) || account.schemaVersion < 1 ||
        !Number.isSafeInteger(account.version) || account.version < 1) {
      throw fail("permission-denied", "Canonical account is inactive or malformed.");
    }
    const principal = resolveCanonicalMembership({
      uid: identity.reviewerUid, accountId: identity.accountId,
      membership: membershipSnapshot.data?.() || {}, nowMs: safeTime(now())
    });
    if (!principal || !principal.permissions.includes(PERMISSION)) {
      throw fail("permission-denied", "Mailbox review permission required.");
    }
    return principal;
  }

  function validateTicket(ticket, identity, ticketSnapshot) {
    if (!ticketSnapshot?.exists || ticket.accountId !== identity.accountId ||
        ticket.schemaVersion !== 2 || ticket.status !== "open" &&
          ticket.status !== "claimed" ||
        !ID_RE.test(ticket.connectionId || "") ||
        !/^[a-f0-9]{64}$/.test(ticket.operationIdFingerprint || "") ||
        !Number.isSafeInteger(ticket.createdAt) || ticket.createdAt < 0 ||
        !REVIEW_REASONS.has(ticket.reason)) {
      throw fail("failed-precondition", "Mailbox review ticket is missing, malformed, or terminal.");
    }
  }

  return Object.freeze({
    async claim({accountId, ticketId, reviewerUid} = {}) {
      const {identity, account, membership, ticket} = refs(accountId, ticketId, reviewerUid);
      const claimedAt = safeTime(now());
      const expiresAt = claimedAt + claimLeaseMs;
      if (!Number.isSafeInteger(expiresAt)) throw fail("unavailable", "Mailbox review lease expiry is invalid.");
      const claimToken = randomBytes(32).toString("base64url");
      const claimFingerprint = fingerprint(claimToken);
      const auditRef = auditRefFor(accountId, ticketId, randomUUID().replace(/-/g, ""));
      if (!auditRef || typeof auditRef.get !== "function") throw new TypeError("Trusted audit reference required.");
      let generation;
      try {
        await firestore.runTransaction(async transaction => {
          await authorized(transaction, identity, account, membership);
          const snapshot = await transaction.get(ticket);
          const current = snapshot?.data?.() || {};
          validateTicket(current, identity, snapshot);
          if (current.status === "claimed" &&
              (!Number.isSafeInteger(current.claimExpiresAt) || current.claimExpiresAt < 0 ||
               !Number.isSafeInteger(current.claimGeneration) || current.claimGeneration < 1 ||
               !ID_RE.test(current.claimReviewerUid || "") ||
               !/^[a-f0-9]{64}$/.test(current.claimTokenFingerprint || "") ||
               !Number.isSafeInteger(current.claimedAt) || current.claimedAt < 0)) {
            throw fail("failed-precondition", "Existing mailbox review claim is malformed.");
          }
          if (current.status === "open" &&
              ["claimReviewerUid", "claimTokenFingerprint", "claimGeneration",
                "claimExpiresAt", "claimedAt"].some(key =>
                current[key] !== undefined && current[key] !== null)) {
            throw fail("failed-precondition", "Open mailbox review ticket contains unexpected claim state.");
          }
          if (current.status === "claimed" && current.claimExpiresAt > claimedAt) {
            throw fail("resource-exhausted", "Mailbox review ticket is already claimed.");
          }
          generation = current.status === "claimed" ? current.claimGeneration + 1 : 1;
          if (!Number.isSafeInteger(generation)) throw fail("failed-precondition", "Mailbox review claim generation is invalid.");
          transaction.update(ticket, {
            status: "claimed", claimReviewerUid: identity.reviewerUid,
            claimTokenFingerprint: claimFingerprint, claimGeneration: generation,
            claimExpiresAt: expiresAt, claimedAt
          });
          transaction.create(auditRef, {
            schemaVersion: 1, accountId, ticketId, reviewerUid: identity.reviewerUid,
            action: "claimed", claimGeneration: generation, occurredAt: claimedAt
          });
        });
      } catch (error) {
        if (["permission-denied", "invalid-argument", "failed-precondition", "resource-exhausted"].includes(error?.code)) throw error;
        throw fail("unavailable", "Mailbox review claim could not be persisted.");
      }
      return Object.freeze({
        accountId, ticketId, claimToken, claimGeneration: generation,
        claimExpiresAt: expiresAt
      });
    },

    async resolve({accountId, ticketId, reviewerUid, claimToken, claimGeneration, resolutionCode} = {}) {
      const {identity, account, membership, ticket} = refs(accountId, ticketId, reviewerUid);
      if (typeof claimToken !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(claimToken) ||
          !Number.isSafeInteger(claimGeneration) || claimGeneration < 1 ||
          !RESOLUTIONS.has(resolutionCode)) {
        throw fail("invalid-argument", "Mailbox review resolution input is invalid.");
      }
      let resolvedAt;
      const auditRef = auditRefFor(accountId, ticketId, randomUUID().replace(/-/g, ""));
      if (!auditRef || typeof auditRef.get !== "function") throw new TypeError("Trusted audit reference required.");
      let finalStatus;
      try {
        await firestore.runTransaction(async transaction => {
          await authorized(transaction, identity, account, membership);
          const snapshot = await transaction.get(ticket);
          const current = snapshot?.data?.() || {};
          validateTicket(current, identity, snapshot);
          resolvedAt = safeTime(now());
          if (!snapshot?.exists || current.accountId !== accountId ||
              current.schemaVersion !== 2 || current.status !== "claimed" ||
              current.claimReviewerUid !== reviewerUid ||
              current.claimGeneration !== claimGeneration ||
              current.claimTokenFingerprint !== fingerprint(claimToken) ||
              !Number.isSafeInteger(current.claimExpiresAt) ||
              current.claimExpiresAt <= resolvedAt) {
            throw fail("failed-precondition", "Mailbox review claim is stale, expired, or not owned by this reviewer.");
          }
          finalStatus = resolutionCode === "escalated" ? "escalated" : "resolved";
          transaction.update(ticket, {
            status: finalStatus, resolutionCode, resolvedBy: reviewerUid,
            resolvedAt, claimTokenFingerprint: null, claimExpiresAt: null
          });
          transaction.create(auditRef, {
            schemaVersion: 1, accountId, ticketId, reviewerUid,
            action: finalStatus, resolutionCode, claimGeneration,
            occurredAt: resolvedAt
          });
        });
      } catch (error) {
        if (["permission-denied", "invalid-argument", "failed-precondition"].includes(error?.code)) throw error;
        throw fail("unavailable", "Mailbox review resolution could not be persisted.");
      }
      return Object.freeze({accountId, ticketId, status: finalStatus, resolutionCode});
    }
  });
}
