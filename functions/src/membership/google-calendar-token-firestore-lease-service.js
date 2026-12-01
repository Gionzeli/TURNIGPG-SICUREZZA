import { randomUUID } from "node:crypto";

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_TTL_MS = 5 * 60 * 1000;

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Calendar-only fencing leases. Firestore paths are fixed here and cannot
 * overlap the mailbox token lease collection.
 */
export function createGoogleCalendarTokenFirestoreLeaseService({
  firestore, now = () => Date.now(), createOwnerId = randomUUID
}) {
  if (!firestore || typeof firestore.doc !== "function" ||
      typeof firestore.runTransaction !== "function") {
    throw new TypeError("Google Calendar Firestore lease dependencies are required.");
  }

  function refForConnection({accountId, connectionId}) {
    if (!ID_RE.test(accountId ?? "") || !ID_RE.test(connectionId ?? "")) {
      throw failure("invalid-argument", "Google Calendar lease scope is invalid.");
    }
    return firestore.doc("accounts/" + accountId +
      "/googleCalendarTokenLeases/" + connectionId);
  }

  function clock() {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) {
      throw failure("unavailable", "Google Calendar lease clock is invalid.");
    }
    return value;
  }

  function ttl(value) {
    if (!Number.isSafeInteger(value) || value < 1000 || value > MAX_TTL_MS) {
      throw failure("invalid-argument", "Google Calendar lease duration is invalid.");
    }
  }

  async function acquire({accountId, connectionId, ttlMs = 60_000}) {
    ttl(ttlMs);
    const ref = refForConnection({accountId, connectionId});
    const ownerId = createOwnerId();
    if (typeof ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(ownerId)) {
      throw failure("unavailable", "Google Calendar lease owner generation failed.");
    }
    const acquiredAt = clock();
    if (!Number.isSafeInteger(acquiredAt + ttlMs)) {
      throw failure("unavailable", "Google Calendar lease expiry is invalid.");
    }
    let lease;
    await firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const current = snapshot?.data?.() || {};
      if (snapshot?.exists && (!Number.isSafeInteger(current.fencingToken) ||
          current.fencingToken < 0 || !Number.isSafeInteger(current.expiresAt) ||
          current.expiresAt < 0 ||
          (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean"))) {
        throw failure("unavailable", "Google Calendar lease record is malformed.");
      }
      if (snapshot?.exists && current.revocationPending === true) {
        throw failure("failed-precondition", "Google Calendar connection is being revoked.");
      }
      if (snapshot?.exists && current.expiresAt > acquiredAt) {
        throw failure("lease-held", "Google Calendar refresh is already in progress.");
      }
      const fence = snapshot?.exists ? current.fencingToken : 0;
      if (fence >= Number.MAX_SAFE_INTEGER) {
        throw failure("unavailable", "Google Calendar lease fencing limit reached.");
      }
      lease = Object.freeze({ownerId, fencingToken:fence + 1,
        acquiredAt, expiresAt:acquiredAt + ttlMs});
      if (snapshot?.exists) transaction.update(ref, lease);
      else transaction.create(ref, lease);
    });
    return lease;
  }

  async function renew({accountId, connectionId, lease, ttlMs = 60_000}) {
    if (!lease || typeof lease.ownerId !== "string" ||
        !/^[A-Za-z0-9_-]{16,128}$/.test(lease.ownerId) ||
        !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken < 1) {
      throw failure("invalid-argument", "Google Calendar lease renewal is invalid.");
    }
    ttl(ttlMs);
    const ref = refForConnection({accountId, connectionId});
    const renewedAt = clock();
    if (!Number.isSafeInteger(renewedAt + ttlMs)) {
      throw failure("unavailable", "Google Calendar lease expiry is invalid.");
    }
    const next = Object.freeze({...lease, expiresAt:renewedAt + ttlMs});
    await firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const current = snapshot?.data?.() || {};
      if (!snapshot?.exists || current.revocationPending === true ||
          (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean") ||
          current.ownerId !== lease.ownerId || current.fencingToken !== lease.fencingToken ||
          !Number.isSafeInteger(current.expiresAt) || current.expiresAt <= renewedAt) {
        throw failure("lease-lost", "Google Calendar lease is no longer owned.");
      }
      transaction.update(ref, {expiresAt:next.expiresAt});
    });
    return next;
  }

  async function release({accountId, connectionId, lease}) {
    if (!lease || typeof lease.ownerId !== "string" ||
        !/^[A-Za-z0-9_-]{16,128}$/.test(lease.ownerId) ||
        !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken < 1) return false;
    const ref = refForConnection({accountId, connectionId});
    return firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const current = snapshot?.data?.() || {};
      if (!snapshot?.exists || current.ownerId !== lease.ownerId ||
          current.fencingToken !== lease.fencingToken ||
          !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0) return false;
      transaction.update(ref, {ownerId:null, expiresAt:0});
      return true;
    });
  }


  async function disable({accountId, connectionId}) {
    const ref = refForConnection({accountId, connectionId});
    const disabledAt = clock();
    await firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const current = snapshot?.data?.() || {};
      if (snapshot?.exists && (!Number.isSafeInteger(current.fencingToken) ||
          current.fencingToken < 0 || !Number.isSafeInteger(current.expiresAt) ||
          current.expiresAt < 0 ||
          (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean"))) {
        throw failure("unavailable", "Google Calendar lease record is malformed.");
      }
      if (snapshot?.exists && current.revocationPending === true) return;
      const next = {
        ownerId: current.ownerId ?? null,
        fencingToken: snapshot?.exists ? current.fencingToken : 0,
        acquiredAt: current.acquiredAt ?? disabledAt,
        expiresAt: current.expiresAt ?? 0,
        revocationPending: true,
        revocationRequestedAt: disabledAt
      };
      if (snapshot?.exists) transaction.update(ref, next);
      else transaction.create(ref, next);
    });
    return Object.freeze({status:"revocation_pending"});
  }

  async function assertRevocationPending({accountId, connectionId}) {
    const ref = refForConnection({accountId, connectionId});
    return firestore.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const current = snapshot?.data?.() || {};
      if (!snapshot?.exists || current.revocationPending !== true ||
          !Number.isSafeInteger(current.fencingToken) || current.fencingToken < 0 ||
          !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0) {
        throw failure("failed-precondition", "Google Calendar cleanup requires a durable revocation gate.");
      }
      return Object.freeze({status:"revocation_pending", leaseActive:
        typeof current.ownerId === "string" && current.expiresAt > clock()});
    });
  }

  return Object.freeze({acquire, renew, release, disable, assertRevocationPending, leaseRefForConnection:refForConnection});
}
