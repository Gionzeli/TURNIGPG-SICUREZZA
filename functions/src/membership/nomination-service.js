import { validateCanonicalMembership } from "./membership-policy.js";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const ROLES = new Set(["member", "manager", "admin"]);
const SCOPE_TYPES = new Set(["account", "site", "department"]);
const MAX_NOMINATION_LIFETIME_MS = 24 * 60 * 60 * 1000;
const RECENT_AUTH_WINDOW_SECONDS = 5 * 60;
const REQUIRED_MFA_FACTOR = "totp";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function validId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}
function validAccount(snapshot, accountId) {
  if (!snapshot.exists) return false;
  const account = snapshot.data();
  return account.accountId === accountId && snapshot.id === accountId &&
    account.status === "active" && Number.isSafeInteger(account.schemaVersion) &&
    account.schemaVersion >= 1 && Number.isSafeInteger(account.version) && account.version >= 1;
}
function validRequest({ targetUid, role, scopeType, scopeIds }) {
  if (!validId(targetUid) || !ROLES.has(role) || !SCOPE_TYPES.has(scopeType)) return false;
  if (!Array.isArray(scopeIds) || scopeIds.some(id => !validId(id)) || new Set(scopeIds).size !== scopeIds.length) return false;
  if (role === "admin") return scopeType === "account" && scopeIds.length === 0;
  if (role === "manager") return scopeType === "site" && scopeIds.length > 0;
  return scopeType !== "account" && scopeIds.length > 0;
}
function requireAdmin(membership, uid, accountId, identity, nowMs) {
  if (!Number.isSafeInteger(nowMs)) fail("failed-precondition", "Trusted clock returned an invalid authorization timestamp.");
  if (!identity || identity.uid !== uid || identity.emailVerified !== true || !Number.isSafeInteger(identity.authTime)) {
    fail("permission-denied", "Verified recent MFA authentication required.");
  }
  const authAgeSeconds = Math.floor(nowMs / 1000) - identity.authTime;
  if (authAgeSeconds < 0 || authAgeSeconds > RECENT_AUTH_WINDOW_SECONDS ||
      identity.secondFactor !== REQUIRED_MFA_FACTOR) {
    fail("permission-denied", "Verified recent MFA authentication required.");
  }
  const normalized = validateCanonicalMembership(membership, uid, accountId, nowMs);
  if (!normalized || normalized.role !== "admin") fail("permission-denied", "Active account admin required.");
  return normalized;
}

/**
 * INTERNAL SERVICE API: actorIdentity must be the immutable result of verifyIdentity
 * applied to a bearer token by trusted server code. Never pass request.data or
 * client-supplied claims here. No callable currently exposes this service.
 * Creates a pending nomination. Only active canonical admins with recent MFA
 * can propose. The 24-hour expiry is computed by the trusted service clock.
 */
export async function createAdminNomination({ db, accountId, actorUid, actorIdentity, nominationId, targetUid, role, scopeType, scopeIds, now = () => Date.now() }) {
  if (!validId(accountId) || !validId(actorUid) || !validId(nominationId) || !validRequest({ targetUid, role, scopeType, scopeIds })) fail("invalid-argument", "Invalid nomination fields.");
  const accountRef = db.doc(`accounts/${accountId}`);
  const nominationRef = db.doc(`accounts/${accountId}/adminNominations/${nominationId}`);
  const actorRef = db.doc(`accounts/${accountId}/members/${actorUid}`);
  return db.runTransaction(async tx => {
    const [accountSnap, actorSnap, nominationSnap] = await Promise.all([tx.get(accountRef), tx.get(actorRef), tx.get(nominationRef)]);
    const createdAt = now();
    if (!validAccount(accountSnap, accountId)) fail("failed-precondition", "Active canonical account required.");
    requireAdmin(actorSnap.exists ? actorSnap.data() : null, actorUid, accountId, actorIdentity, createdAt);
    if (nominationSnap.exists) fail("already-exists", "Nomination ID already used.");
    const expiresAt = createdAt + MAX_NOMINATION_LIFETIME_MS;
    if (!Number.isSafeInteger(expiresAt)) fail("failed-precondition", "Trusted clock returned an invalid nomination expiry.");
    const record = { accountId, nominationId, targetUid, role, scopeType, scopeIds: [...scopeIds], status: "pending", nominatedBy: actorUid, createdAt, expiresAt };
    tx.create(nominationRef, record);
    return Object.freeze({ ...record, scopeIds: Object.freeze([...scopeIds]) });
  });
}

/** INTERNAL SERVICE API: actorIdentity must come from verifyIdentity, never request.data.
 * Approves a pending, unexpired nomination by a distinct active admin; writes are atomic.
 */
export async function approveAdminNomination({ db, accountId, actorUid, actorIdentity, nominationId, now = () => Date.now() }) {
  if (!validId(accountId) || !validId(actorUid) || !validId(nominationId)) fail("invalid-argument", "Invalid approval selector.");
  const accountRef = db.doc(`accounts/${accountId}`);
  const nominationRef = db.doc(`accounts/${accountId}/adminNominations/${nominationId}`);
  const actorRef = db.doc(`accounts/${accountId}/members/${actorUid}`);
  return db.runTransaction(async tx => {
    const [accountSnap, actorSnap, nominationSnap] = await Promise.all([tx.get(accountRef), tx.get(actorRef), tx.get(nominationRef)]);
    const approvedAt = now();
    if (!validAccount(accountSnap, accountId)) fail("failed-precondition", "Active canonical account required.");
    const actor = requireAdmin(actorSnap.exists ? actorSnap.data() : null, actorUid, accountId, actorIdentity, approvedAt);
    if (!nominationSnap.exists) fail("not-found", "Nomination not found.");
    const nomination = nominationSnap.data();
    if (nomination.status !== "pending") fail("failed-precondition", "Nomination is not pending.");
    if (nomination.accountId !== accountId || nomination.nominationId !== nominationId || !validRequest(nomination)) {
      fail("failed-precondition", "Nomination fields are invalid.");
    }
    if (!Number.isSafeInteger(nomination.createdAt) ||
        !Number.isSafeInteger(nomination.expiresAt) ||
        nomination.createdAt > approvedAt ||
        !Number.isSafeInteger(nomination.createdAt + MAX_NOMINATION_LIFETIME_MS) ||
        nomination.expiresAt !== nomination.createdAt + MAX_NOMINATION_LIFETIME_MS ||
        nomination.expiresAt <= approvedAt) {
      fail("failed-precondition", "Nomination has expired or has an invalid expiry.");
    }
    if (!validId(nomination.nominatedBy)) fail("failed-precondition", "Nomination proposer is invalid.");
    if (nomination.nominatedBy === actorUid) fail("permission-denied", "A different admin must approve.");
    const proposerRef = db.doc(`accounts/${accountId}/members/${nomination.nominatedBy}`);
    const targetRef = db.doc(`accounts/${accountId}/members/${nomination.targetUid}`);
    const [proposerSnap, targetSnap] = await Promise.all([tx.get(proposerRef), tx.get(targetRef)]);
    const proposer = validateCanonicalMembership(
      proposerSnap.exists ? proposerSnap.data() : null,
      nomination.nominatedBy,
      accountId,
      approvedAt
    );
    if (!proposer || proposer.role !== "admin") {
      fail("failed-precondition", "Proposing admin is no longer active.");
    }
    if (targetSnap.exists && targetSnap.data()?.status === "active") fail("already-exists", "Target already has active membership.");
    const membership = { uid: nomination.targetUid, accountId, status: "active", validFrom: new Date(approvedAt), validUntil: null, role: nomination.role, scopeType: nomination.scopeType, scopeIds: [...nomination.scopeIds], grantedBy: nomination.nominatedBy, approvedBy: actorUid, activatedAt: approvedAt };
    if (!validateCanonicalMembership(membership, nomination.targetUid, accountId)) fail("failed-precondition", "Proposed membership violates role/scope policy.");
    tx.set(targetRef, membership);
    tx.update(nominationRef, { status: "approved", approvedBy: actorUid, approvedAt });
    return Object.freeze({ status: "approved", targetUid: nomination.targetUid, role: nomination.role, approvedBy: actor.uid });
  });
}

/**
 * INTERNAL SERVICE API: actorIdentity must come from verifyIdentity, never request.data.
 * Cancels a pending nomination. Policy: only its original proposer, while still
 * an active canonical account admin, may cancel. Cancellation and audit append
 * are committed in one Firestore transaction. The free-text reason must not
 * contain personal, account, or other sensitive data.
 */
export async function cancelAdminNomination({ db, accountId, actorUid, actorIdentity, nominationId, eventId, reason, now = () => Date.now() }) {
  if (!validId(accountId) || !validId(actorUid) || !validId(nominationId) || !validId(eventId)) {
    fail("invalid-argument", "Invalid cancellation selector.");
  }
  if (typeof reason !== "string" || reason.trim().length < 1 || reason.trim().length > 500) {
    fail("invalid-argument", "Cancellation reason must be 1–500 characters.");
  }
  const cleanReason = reason.trim();
  const accountRef = db.doc(`accounts/${accountId}`);
  const nominationRef = db.doc(`accounts/${accountId}/adminNominations/${nominationId}`);
  const actorRef = db.doc(`accounts/${accountId}/members/${actorUid}`);
  const auditRef = db.doc(`accounts/${accountId}/membershipAudit/${eventId}`);
  return db.runTransaction(async tx => {
    const [accountSnap, actorSnap, nominationSnap, auditSnap] = await Promise.all([
      tx.get(accountRef), tx.get(actorRef), tx.get(nominationRef), tx.get(auditRef)
    ]);
    const timestamp = now();
    if (!validAccount(accountSnap, accountId)) fail("failed-precondition", "Active canonical account required.");
    requireAdmin(actorSnap.exists ? actorSnap.data() : null, actorUid, accountId, actorIdentity, timestamp);
    if (!nominationSnap.exists) fail("not-found", "Nomination not found.");
    const nomination = nominationSnap.data();
    if (nomination.status !== "pending") fail("failed-precondition", "Nomination is not pending.");
    if (nomination.accountId !== accountId || nomination.nominationId !== nominationId || !validRequest(nomination)) {
      fail("failed-precondition", "Nomination fields are invalid.");
    }
    if (nomination.nominatedBy !== actorUid) fail("permission-denied", "Only the proposing admin may cancel this nomination.");
    if (auditSnap.exists) fail("already-exists", "Audit event ID already used.");
    const audit = {
      eventId, type: "admin_nomination_cancelled", accountId, nominationId,
      actorUid, reason: cleanReason, occurredAt: timestamp
    };
    tx.update(nominationRef, {
      status: "cancelled", cancelledBy: actorUid, cancelledAt: timestamp,
      cancellationReason: cleanReason, cancellationEventId: eventId
    });
    tx.create(auditRef, audit);
    return Object.freeze({ status: "cancelled", nominationId, cancelledBy: actorUid, cancelledAt: timestamp, eventId });
  });
}
