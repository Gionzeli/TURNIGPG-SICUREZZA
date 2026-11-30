import { randomUUID } from "node:crypto";

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_TTL_MS = 5 * 60 * 1000;
function leaseError(code, message) { const error = new Error(message); error.code = code; return error; }

export function createMailboxTokenFirestoreLeaseService({
  firestore, leaseRefForConnection, connectionRefForConnection, now = () => Date.now(), createOwnerId = randomUUID
}) {
  if (!firestore || typeof firestore.runTransaction !== "function" ||
      typeof leaseRefForConnection !== "function" ||
      typeof connectionRefForConnection !== "function") {
    throw new TypeError("Firestore lease dependencies are required.");
  }

  function getRef(accountId, connectionId) {
    if (typeof accountId !== "string" || !ID_RE.test(accountId) ||
        typeof connectionId !== "string" || !ID_RE.test(connectionId)) {
      throw leaseError("invalid-argument", "Mailbox lease scope is invalid.");
    }
    const ref = leaseRefForConnection({accountId, connectionId});
    if (!ref || typeof ref.get !== "function") throw new TypeError("Trusted lease reference is invalid.");
    return ref;
  }

  function readClock() {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) {
      throw leaseError("unavailable", "Mailbox lease clock is invalid.");
    }
    return value;
  }

  function validateTtl(ttlMs) {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1_000 || ttlMs > MAX_TTL_MS) {
      throw leaseError("invalid-argument", "Mailbox lease duration is invalid.");
    }
  }

  async function acquire({accountId, connectionId, ttlMs = 60_000}) {
    validateTtl(ttlMs);
    const ref = getRef(accountId, connectionId);
    const ownerId = createOwnerId();
    if (typeof ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(ownerId)) {
      throw new Error("Mailbox lease owner generation failed.");
    }
    const acquiredAt = readClock();
    if (!Number.isSafeInteger(acquiredAt + ttlMs)) {
      throw leaseError("unavailable", "Mailbox lease expiry is invalid.");
    }
    let lease;
    try {
      await firestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot?.data?.() || {};
        if (snapshot?.exists && (!Number.isSafeInteger(current.fencingToken) ||
            current.fencingToken < 0 || !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0 ||
            (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean"))) {
          throw leaseError("unavailable", "Mailbox lease record is malformed.");
        }
        if (snapshot?.exists && current.revocationPending === true) {
          throw leaseError("failed-precondition", "Mailbox connection is being revoked.");
        }
        if (snapshot?.exists && current.expiresAt > acquiredAt) {
          throw leaseError("lease-held", "Mailbox refresh is already in progress.");
        }
        const previousFence = snapshot?.exists ? current.fencingToken : 0;
        if (previousFence >= Number.MAX_SAFE_INTEGER) {
          throw leaseError("unavailable", "Mailbox lease fencing limit reached.");
        }
        lease = Object.freeze({
          ownerId, fencingToken: previousFence + 1,
          acquiredAt, expiresAt: acquiredAt + ttlMs
        });
        if (snapshot?.exists) transaction.update(ref, lease);
        else transaction.create(ref, lease);
      });
    } catch (error) {
      if (["lease-held", "failed-precondition", "invalid-argument", "unavailable"].includes(error?.code)) throw error;
      throw leaseError("unavailable", "Mailbox lease acquisition failed.");
    }
    return lease;
  }

  async function renew({accountId, connectionId, lease, ttlMs = 60_000}) {
    if (!lease || typeof lease.ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(lease.ownerId) ||
        !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken < 1) {
      throw leaseError("invalid-argument", "Mailbox lease renewal is invalid.");
    }
    validateTtl(ttlMs);
    const ref = getRef(accountId, connectionId);
    const renewedAt = readClock();
    if (!Number.isSafeInteger(renewedAt + ttlMs)) {
      throw leaseError("unavailable", "Mailbox lease expiry is invalid.");
    }
    const next = Object.freeze({...lease, expiresAt: renewedAt + ttlMs});
    try {
      await firestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot?.data?.() || {};
        if (!snapshot?.exists || current.revocationPending === true ||
            (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean") ||
            typeof current.ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(current.ownerId) ||
            !Number.isSafeInteger(current.fencingToken) || current.fencingToken < 1 ||
            current.ownerId !== lease.ownerId || current.fencingToken !== lease.fencingToken ||
            !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0 || current.expiresAt <= renewedAt) {
          throw leaseError("lease-lost", "Mailbox lease is no longer owned.");
        }
        transaction.update(ref, {expiresAt: next.expiresAt});
      });
      return next;
    } catch (error) {
      if (error?.code === "lease-lost") throw error;
      throw leaseError("unavailable", "Mailbox lease renewal failed.");
    }
  }

  async function disable({accountId, connectionId}) {
    const ref = getRef(accountId, connectionId);
    const disabledAt = readClock();
    try {
      await firestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot?.data?.() || {};
        if (snapshot?.exists && (!Number.isSafeInteger(current.fencingToken) ||
            current.fencingToken < 0 || !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0 ||
            (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean"))) {
          throw leaseError("unavailable", "Mailbox lease record is malformed.");
        }
        if (snapshot?.exists && current.revocationPending === true) return;
        const disabled = {
          ownerId: current.ownerId ?? null,
          fencingToken: snapshot?.exists ? current.fencingToken : 0,
          acquiredAt: current.acquiredAt ?? disabledAt,
          expiresAt: current.expiresAt ?? 0,
          revocationPending: true,
          revocationRequestedAt: disabledAt
        };
        if (snapshot?.exists) transaction.update(ref, disabled);
        else transaction.create(ref, disabled);
      });
      return Object.freeze({status: "revocation_pending"});
    } catch (error) {
      if (error?.code === "unavailable") throw error;
      throw leaseError("unavailable", "Mailbox refresh disable failed.");
    }
  }

  async function reconcileSetupFailure({accountId, connectionId, secretRef}) {
    const ref = getRef(accountId, connectionId);
    const connectionRef = connectionRefForConnection({accountId, connectionId});
    if (!connectionRef || typeof connectionRef.get !== "function" ||
        typeof secretRef !== "string" ||
        !new RegExp("^mailbox/" + accountId + "/" + connectionId + "/[A-Za-z0-9_-]{16,128}$").test(secretRef)) {
      throw leaseError("invalid-argument", "Mailbox setup cleanup scope is invalid.");
    }
    const timestamp = readClock();
    try {
      await firestore.runTransaction(async transaction => {
        const [leaseSnapshot, connectionSnapshot] = await Promise.all([
          transaction.get(ref), transaction.get(connectionRef)
        ]);
        const current = leaseSnapshot?.data?.() || {};
        const connection = connectionSnapshot?.data?.() || {};
        if (leaseSnapshot?.exists && (!Number.isSafeInteger(current.fencingToken) ||
            current.fencingToken < 0 || !Number.isSafeInteger(current.expiresAt) ||
            current.expiresAt < 0 ||
            (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean"))) {
          throw leaseError("unavailable", "Mailbox lease record is malformed.");
        }
        if (connectionSnapshot?.exists) {
          if (connection.accountId !== accountId || connection.connectionId !== connectionId) {
            throw leaseError("failed-precondition", "Mailbox setup cleanup metadata scope does not match.");
          }
          if (connection.status === "active" || connection.status === "revocation_pending") {
            if (connection.credentialSecretRef !== secretRef) {
              throw leaseError("failed-precondition", "Mailbox setup cleanup credential reference does not match.");
            }
            if (connection.status === "active") {
              transaction.update(connectionRef, {status: "revocation_pending", updatedAt: timestamp});
            }
          } else if (connection.status !== "revoked" || connection.credentialSecretRef !== null) {
            throw leaseError("failed-precondition", "Mailbox setup cleanup metadata state is not safe.");
          }
        }
        if (!leaseSnapshot?.exists) {
          transaction.create(ref, {
            ownerId: null, fencingToken: 0, acquiredAt: timestamp, expiresAt: 0,
            revocationPending: true, revocationRequestedAt: timestamp
          });
        } else if (current.revocationPending !== true) {
          transaction.update(ref, {
            ownerId: current.ownerId ?? null,
            fencingToken: current.fencingToken,
            acquiredAt: current.acquiredAt ?? timestamp,
            expiresAt: current.expiresAt,
            revocationPending: true,
            revocationRequestedAt: timestamp
          });
        }
      });
      return Object.freeze({status: "revocation_pending"});
    } catch (error) {
      if (["invalid-argument", "failed-precondition", "unavailable"].includes(error?.code)) throw error;
      throw leaseError("unavailable", "Mailbox setup cleanup could not be reconciled.");
    }
  }

  async function assertRevocationPending({accountId, connectionId}) {
    const ref = getRef(accountId, connectionId);
    const connectionRef = connectionRefForConnection({accountId, connectionId});
    if (!connectionRef || typeof connectionRef.get !== "function") {
      throw new TypeError("Trusted mailbox connection reference is invalid.");
    }
    try {
      return await firestore.runTransaction(async transaction => {
        const [snapshot, connectionSnapshot] = await Promise.all([
          transaction.get(ref), transaction.get(connectionRef)
        ]);
        const current = snapshot?.data?.() || {};
        const connection = connectionSnapshot?.data?.() || {};
        if (!snapshot?.exists || current.revocationPending !== true ||
            !Number.isSafeInteger(current.fencingToken) || current.fencingToken < 0 ||
            !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0) {
          throw leaseError("failed-precondition", "Mailbox cleanup requires a durable revocation gate.");
        }
        // A lease fence alone is insufficient: never delete a credential while
        // connection metadata still advertises an active mailbox. A missing
        // connection is safe only after the durable lease gate is present.
        if (connectionSnapshot?.exists && connection.status !== "revocation_pending" &&
            connection.status !== "revoked") {
          throw leaseError("failed-precondition", "Mailbox connection metadata is not revoked.");
        }
        return Object.freeze({status: "revocation_pending"});
      });
    } catch (error) {
      if (["failed-precondition", "unavailable"].includes(error?.code)) throw error;
      throw leaseError("unavailable", "Mailbox revocation gate could not be verified.");
    }
  }

  async function release({accountId, connectionId, lease}) {
    if (!lease || typeof lease.ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(lease.ownerId) ||
        !Number.isSafeInteger(lease.fencingToken) || lease.fencingToken < 1) return false;
    const ref = getRef(accountId, connectionId);
    try {
      return await firestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const current = snapshot?.data?.() || {};
        if (!snapshot?.exists ||
            (current.revocationPending !== undefined && typeof current.revocationPending !== "boolean") ||
            typeof current.ownerId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(current.ownerId) ||
            !Number.isSafeInteger(current.fencingToken) || current.fencingToken < 1 ||
            !Number.isSafeInteger(current.expiresAt) || current.expiresAt < 0 ||
            current.ownerId !== lease.ownerId || current.fencingToken !== lease.fencingToken) return false;
        transaction.update(ref, {ownerId: null, expiresAt: 0});
        return true;
      });
    } catch {
      throw leaseError("unavailable", "Mailbox lease release failed.");
    }
  }

  return Object.freeze({acquire, renew, release, disable, assertRevocationPending, reconcileSetupFailure});
}
