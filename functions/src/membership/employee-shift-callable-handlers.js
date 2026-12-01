import { randomUUID } from "node:crypto";
import { verifyIdentity } from "../auth/verify-identity.js";
import { createEmployeeShiftFirestoreAuthorization } from "./employee-shift-firestore-authorization.js";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const validId = value => typeof value === "string" && ID.test(value);
function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function bearer(request) {
  const header = request?.rawRequest?.headers?.authorization;
  const match = typeof header === "string" ? /^Bearer ([^\s]+)$/i.exec(header) : null;
  if (!match) fail("unauthenticated", "Bearer ID token required.");
  return match[1];
}
function dataObject(request, allowed) {
  const data = request?.data;
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).some(k => !allowed.includes(k))) {
    fail("invalid-argument", "Callable data contains unsupported fields.");
  }
  return data;
}
function id(value) { if (!validId(value)) fail("invalid-argument", "Invalid identifier."); return value; }
function validDate(value) { if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(value + "T00:00:00Z"); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value; }
const DTO_KEYS = ["date", "type", "post", "start_time", "end_time", "hours", "is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher", "scheduleInfo"];

export function deriveEmployeeShiftHours(startTime, endTime) {
  if (!startTime || !endTime) return 0;
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  let minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  if (minutes < 0) minutes += 24 * 60;
  return minutes / 60;
}

export function deriveApprovedEmployeeShiftHours(shift) {
  return deriveEmployeeShiftHours(shift?.start_time ?? "", shift?.end_time ?? "");
}

const PROPOSAL_FIELDS = new Set(["date", "type", "post", "start_time", "end_time", "hours", "is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"]);
function validateProposedFields(fields, { allowDate }) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) fail("invalid-argument", "Shift fields must be an object.");
  for (const [key, value] of Object.entries(fields)) {
    if (!PROPOSAL_FIELDS.has(key) || (!allowDate && key === "date")) fail("invalid-argument", "Unsupported shift field.");
    if (key === "date" && !validDate(value)) fail("invalid-argument", "Invalid proposed shift date.");
    if (key === "type" && (typeof value !== "string" || !["turno", "turno_riposo", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"].includes(value))) fail("invalid-argument", "Invalid shift type.");
    if (key === "post" && (typeof value !== "string" || value.length > 80)) fail("invalid-argument", "Invalid shift post.");
    if (["start_time", "end_time"].includes(key) && (typeof value !== "string" || (value !== "" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)))) fail("invalid-argument", "Invalid shift time.");
    if (key === "hours" && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 48)) fail("invalid-argument", "Invalid shift hours.");
    if (["is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"].includes(key) && typeof value !== "boolean") fail("invalid-argument", "Invalid shift flag.");
  }
  if (Object.hasOwn(fields, "start_time") !== Object.hasOwn(fields, "end_time")) fail("invalid-argument", "Shift start and end times must be supplied together.");
  if (fields.start_time && fields.end_time && fields.start_time === fields.end_time) fail("invalid-argument", "Shift start and end times must differ.");
}
export function validateEmployeeShiftProposalChanges(changes) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 30) fail("invalid-argument", "A proposal must contain 1 to 30 shift changes.");
  const seen = new Set();
  const createdShifts = new Set();
  return changes.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        !["create", "update", "delete"].includes(item.operation)) fail("invalid-argument", "Invalid shift proposal operation.");
    const operation = item.operation;
    if (operation === "create") {
      if (Object.keys(item).some(k => !["operation", "shift"].includes(k))) fail("invalid-argument", "Invalid create proposal.");
      validateProposedFields(item.shift, { allowDate: true });
      if (!validDate(item.shift.date) || typeof item.shift.type !== "string") fail("invalid-argument", "Create proposal requires date and type.");
      if (item.shift.type === "turno" &&
          (typeof item.shift.post !== "string" || !item.shift.post.trim() ||
            typeof item.shift.start_time !== "string" || !item.shift.start_time ||
            typeof item.shift.end_time !== "string" || !item.shift.end_time)) {
        fail("invalid-argument", "A new working shift requires a post and complete time interval.");
      }
      const createKey = [
        item.shift.date,
        typeof item.shift.post === "string" ? item.shift.post.trim().normalize("NFC").toLowerCase() : "",
        item.shift.start_time ?? "", item.shift.end_time ?? ""
      ].join("|");
      if (createdShifts.has(createKey)) fail("invalid-argument", "Proposal contains duplicate new shifts.");
      createdShifts.add(createKey);
      return { operation, shift: { ...item.shift } };
    }
    if (Object.keys(item).some(k => !["operation", "shiftId", "expectedRevision", "changes"].includes(k)) ||
        !validId(item.shiftId) || !Number.isSafeInteger(item.expectedRevision) || item.expectedRevision < 1 ||
        seen.has(item.shiftId)) fail("invalid-argument", "Invalid or duplicate shift proposal target.");
    seen.add(item.shiftId);
    if (operation === "delete") {
      if (item.changes !== undefined) fail("invalid-argument", "Delete proposal cannot contain changes.");
      return { operation, shiftId: item.shiftId, expectedRevision: item.expectedRevision };
    }
    validateProposedFields(item.changes, { allowDate: false });
    if (Object.keys(item.changes).length < 1) fail("invalid-argument", "Update proposal requires changes.");
    return { operation, shiftId: item.shiftId, expectedRevision: item.expectedRevision, changes: { ...item.changes } };
  });
}


function isVerifiedEmployerProposal(proposal) {
  return proposal?.source === "employer_email" && proposal.sourceVerified === true &&
    validId(proposal.ingestionJobId) && typeof proposal.attachmentSha256 === "string" &&
    /^[a-f0-9]{64}$/.test(proposal.attachmentSha256) &&
    Number.isSafeInteger(proposal.receivedAt) && proposal.receivedAt > 0 &&
    typeof proposal.sender === "string" && proposal.sender.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(proposal.sender);
}
function canEmployeeDecideProposal(proposal) {
  return proposal?.source === "employee_manual" || isVerifiedEmployerProposal(proposal);
}
function shiftIdentityKey(shift) {
  return [shift.date, typeof shift.post === "string" ? shift.post.trim().normalize("NFC").toLowerCase() : "", shift.start_time ?? "", shift.end_time ?? ""].join("|");
}
export function validateNoCreateUpdateDuplicates(changes, before) {
  const finalIntervals = new Set(changes.filter(item => item.operation === "create").map(item => shiftIdentityKey(item.shift)));
  for (let index = 0; index < changes.length; index++) {
    if (changes[index].operation !== "update") continue;
    const key = shiftIdentityKey({ ...before[index], ...changes[index].changes });
    if (finalIntervals.has(key)) fail("invalid-argument", "Proposal produces duplicate active shift intervals.");
    finalIntervals.add(key);
  }
}
export function employeeShiftDateLockId(employeeId, date) {
  if (!validId(employeeId) || !validDate(date)) fail("invalid-argument", "Invalid employee shift lock identity.");
  return `${employeeId}_${date}`;
}
export function assertNoActiveShiftCollisions(prepared, existingShifts, accountId, employeeId) {
  const touched = new Set(prepared.filter(item => item.operation !== "create").map(item => item.shiftId));
  const proposed = new Set();
  for (const item of prepared) {
    if (item.operation === "delete") continue;
    const key = shiftIdentityKey(item.normalized);
    if (proposed.has(key)) fail("failed-precondition", "Proposal would create duplicate active shift intervals.");
    proposed.add(key);
  }
  for (const snapshot of existingShifts) {
    if (touched.has(snapshot.id)) continue;
    const shift = snapshot.data();
    if (shift.accountId !== accountId || shift.employeeId !== employeeId || shift.status !== "active") continue;
    if (proposed.has(shiftIdentityKey(shift))) fail("failed-precondition", "Proposal conflicts with another active shift.");
  }
}
function safeAdditionalInfo(value) {
  if (!Array.isArray(value) || value.length > 8) return [];
  const items = value.filter(item => typeof item === "string" && item.length <= 300 &&
    item === item.trim() && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(item));
  const unique = [...new Set(items)];
  return unique.join("\n").length <= 1500 ? unique : [];
}

const SHIFT_TYPES = new Set(["turno", "turno_riposo", "riposo", "riposo_compensativo", "ferie", "permesso", "malattia"]);
const SHIFT_FLAGS = ["is_night", "is_sunday", "is_piantonato", "is_rest_not_enjoyed", "has_meal_voucher"];
export function safeOwnShiftDTO(shift, shiftId) {
  if (!shift || typeof shift !== "object" || !SHIFT_TYPES.has(shift.type)) return null;
  const post = shift.post ?? "";
  const startTime = shift.start_time ?? "";
  const endTime = shift.end_time ?? "";
  if (typeof post !== "string" || post.length > 80 ||
      typeof startTime !== "string" || (startTime !== "" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) ||
      typeof endTime !== "string" || (endTime !== "" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(endTime)) ||
      (!!startTime !== !!endTime) || (startTime && startTime === endTime) ||
      SHIFT_FLAGS.some(key => shift[key] !== undefined && typeof shift[key] !== "boolean")) return null;
  const dto = {
    shiftId, date: shift.date, type: shift.type, post, start_time: startTime, end_time: endTime,
    hours: deriveEmployeeShiftHours(startTime, endTime),
    scheduleInfo: safeAdditionalInfo(shift.scheduleInfo),
    revision: shift.revision
  };
  for (const key of SHIFT_FLAGS) dto[key] = shift[key] ?? false;
  return dto;
}

export function createEmployeeShiftCallableHandlers({ db, verifyToken, now = () => Date.now(), enqueueCalendarChanges = null }) {
  if (!db || typeof verifyToken !== "function") throw new TypeError("Trusted Firestore and token verifier required.");
  const authorization = createEmployeeShiftFirestoreAuthorization({ db, now });
  async function actor(request) {
    try { return await verifyIdentity(bearer(request), verifyToken); }
    catch { fail("unauthenticated", "Identity verification failed."); }
  }
  return Object.freeze({
    async listOwn(request) {
      const data = dataObject(request, ["accountId", "fromDate", "toDate"]);
      const identity = await actor(request), accountId = id(data.accountId);
      if (!validDate(data.fromDate) || !validDate(data.toDate) || data.toDate < data.fromDate) fail("invalid-argument", "Invalid shift date range.");
      return db.runTransaction(async tx => {
        const principal = await authorization.loadOwnPrincipal(tx, { accountId, actorUid: identity.uid, operation: "read" });
        const query = db.collection(`accounts/${accountId}/employeeShifts`)
          .where("employeeId", "==", principal.employeeId)
          .where("date", ">=", data.fromDate)
          .where("date", "<=", data.toDate)
          .orderBy("date", "asc")
          .limit(201);
        const snapshots = await tx.get(query);
        if (snapshots.size > 200) fail("resource-exhausted", "Shift result exceeds the safe response bound.");
        const result = [];
        for (const snapshot of snapshots.docs) {
          const shift = snapshot.data();
          if (shift.accountId !== accountId || shift.employeeId !== principal.employeeId ||
              shift.status !== "active" || !validDate(shift.date) || shift.date < data.fromDate ||
              shift.date > data.toDate || !validId(shift.placementId) || !validId(shift.siteId) ||
              !validId(shift.departmentId) || !Number.isSafeInteger(shift.revision) || shift.revision < 1) continue;
          const placement = await authorization.loadPlacementAt(tx, accountId, principal.employeeId, shift.date);
          const inMembershipScope = principal.scopeType === "site"
            ? principal.scopeIds.includes(placement.siteId)
            : principal.scopeType === "department" && principal.scopeIds.includes(placement.departmentId);
          if (!inMembershipScope || placement.placementId !== shift.placementId ||
              placement.siteId !== shift.siteId || placement.departmentId !== shift.departmentId) continue;
          const dto = safeOwnShiftDTO(shift, snapshot.id);
          if (!dto) continue;
          result.push(dto);
        }
        return result.sort((a, b) => a.date.localeCompare(b.date));
      });
    },

    async proposeOwn(request) {
      const data = dataObject(request, ["accountId", "changes", "source"]);
      const identity = await actor(request), accountId = id(data.accountId);
      if (data.source !== undefined && data.source !== "employee_manual") fail("invalid-argument", "Only employee-entered proposals are accepted here.");
      const changes = validateEmployeeShiftProposalChanges(data.changes);
      const proposalId = randomUUID().replace(/-/g, "");
      return db.runTransaction(async tx => {
        const principal = await authorization.loadOwnPrincipal(tx, { accountId, actorUid: identity.uid, operation: "propose" });
        const accountRef = db.doc(`accounts/${accountId}`);
        const accountSnap = await tx.get(accountRef);
        if (!accountSnap.exists || accountSnap.data().status !== "active") fail("failed-precondition", "Active account required.");
        const before = [];
        for (const change of changes) {
          if (change.operation === "create") {
            before.push(null);
            const placement = await authorization.loadPlacementAt(tx, accountId, principal.employeeId, change.shift.date);
            if (!principal.scopeIds.includes(principal.scopeType === "site" ? placement.siteId : placement.departmentId)) fail("permission-denied", "Proposed shift is outside the employee membership scope.");
            continue;
          }
          const shiftRef = db.doc(`accounts/${accountId}/employeeShifts/${change.shiftId}`);
          const shiftSnap = await tx.get(shiftRef);
          if (!shiftSnap.exists) fail("not-found", "A referenced shift no longer exists.");
          const shift = shiftSnap.data();
          if (shift.accountId !== accountId || shift.employeeId !== principal.employeeId || shift.status !== "active" ||
              shift.revision !== change.expectedRevision || !validDate(shift.date)) fail("failed-precondition", "A referenced shift changed or is not owned by this employee.");
          const placement = await authorization.loadPlacementAt(tx, accountId, principal.employeeId, shift.date);
          if (placement.placementId !== shift.placementId || placement.siteId !== shift.siteId || placement.departmentId !== shift.departmentId || !principal.scopeIds.includes(principal.scopeType === "site" ? placement.siteId : placement.departmentId)) fail("permission-denied", "Shift placement no longer matches canonical membership history.");
          before.push({ ...Object.fromEntries(DTO_KEYS.filter(key => Object.hasOwn(shift, key)).map(key => [key, shift[key]])), revision: shift.revision });
        }
        validateNoCreateUpdateDuplicates(changes, before);
        const timestamp = now();
        if (!Number.isSafeInteger(timestamp)) fail("failed-precondition", "Invalid trusted clock.");
        const ref = db.doc(`accounts/${accountId}/employeeShiftProposals/${proposalId}`);
        tx.create(ref, {
          proposalId, accountId, employeeId: principal.employeeId, proposerUid: identity.uid,
          source: "employee_manual", changes, before, status: "pending", createdAt: timestamp,
          updatedAt: timestamp, schemaVersion: 1
        });
        return { proposalId, status: "pending", changeCount: changes.length };
      });
    },
    async listOwnProposals(request) {
      const data = dataObject(request, ["accountId"]);
      const identity = await actor(request), accountId = id(data.accountId);
      return db.runTransaction(async tx => {
        const principal = await authorization.loadOwnPrincipal(tx, { accountId, actorUid: identity.uid, operation: "read" });
        const query = db.collection(`accounts/${accountId}/employeeShiftProposals`)
          .where("employeeId", "==", principal.employeeId).limit(50);
        const snapshots = await tx.get(query);
        return snapshots.docs.map(snapshot => {
          const proposal = snapshot.data();
          if (proposal.accountId !== accountId || proposal.employeeId !== principal.employeeId ||
              !["pending", "rejected", "approved", "superseded"].includes(proposal.status) ||
              !Array.isArray(proposal.changes) || !Number.isSafeInteger(proposal.createdAt)) return null;
          let safeChanges;
          try { safeChanges = validateEmployeeShiftProposalChanges(proposal.changes); } catch { return null; }
          const safeBefore = Array.isArray(proposal.before) && proposal.before.length === safeChanges.length
            ? proposal.before.map(item => {
                if (item === null) return null;
                if (!item || typeof item !== "object" || Array.isArray(item)) return null;
                const snapshot = Object.fromEntries(DTO_KEYS.filter(key =>
                  Object.hasOwn(item, key) && ["string", "number", "boolean"].includes(typeof item[key])
                ).map(key => [key, item[key]]));
                snapshot.scheduleInfo = safeAdditionalInfo(item.scheduleInfo);
                if (Number.isSafeInteger(item.revision) && item.revision > 0) snapshot.revision = item.revision;
                return snapshot;
              })
            : [];
          return {
            proposalId: snapshot.id, status: proposal.status,
            source: proposal.source === "employee_manual" || isVerifiedEmployerProposal(proposal) ? proposal.source : "unverified",
            canDecide: proposal.status === "pending" && canEmployeeDecideProposal(proposal),
            createdAt: proposal.createdAt, changeCount: safeChanges.length,
            changes: safeChanges, before: safeBefore,
            additionalInfo: safeAdditionalInfo(proposal.additionalInfo)
          };
        }).filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
      });
    },

    async approveOwnProposal(request) {
      const data = dataObject(request, ["accountId", "proposalId"]);
      const identity = await actor(request), accountId = id(data.accountId), proposalId = id(data.proposalId);
      const createdShiftIds = new Map();
      // Stable IDs across Firestore transaction retries.
      for (let index = 0; index < 30; index++) {
        createdShiftIds.set(index, randomUUID().replace(/-/g, ""));
      }
      return db.runTransaction(async tx => {
        const principal = await authorization.loadOwnPrincipal(tx, { accountId, actorUid: identity.uid, operation: "decide" });
        const proposalRef = db.doc(`accounts/${accountId}/employeeShiftProposals/${proposalId}`);
        const decisionRef = db.doc(`accounts/${accountId}/employeeShiftProposalDecisions/${proposalId}`);
        const [proposalSnap, decisionSnap] = await Promise.all([tx.get(proposalRef), tx.get(decisionRef)]);
        if (!proposalSnap.exists) fail("not-found", "Proposal not found.");
        const proposal = proposalSnap.data();
        if (proposal.accountId !== accountId || proposal.employeeId !== principal.employeeId ||
            proposal.proposerUid !== identity.uid) fail("permission-denied", "Proposal does not belong to this employee.");
        if (proposal.status !== "pending" || !canEmployeeDecideProposal(proposal)) {
          fail("failed-precondition", "Only pending employee-entered or verified employer-email proposals can be approved.");
        }
        if (decisionSnap.exists) fail("already-exists", "Proposal decision already exists.");
        const changes = validateEmployeeShiftProposalChanges(proposal.changes);
        const timestamp = now();
        if (!Number.isSafeInteger(timestamp)) fail("failed-precondition", "Invalid trusted clock.");

        // Complete all reads before any writes: Firestore transaction ordering requirement.
        const prepared = [];
        for (let index = 0; index < changes.length; index++) {
          const change = changes[index];
          if (change.operation === "create") {
            const placement = await authorization.loadPlacementAt(tx, accountId, principal.employeeId, change.shift.date);
            if (!principal.scopeIds.includes(principal.scopeType === "site" ? placement.siteId : placement.departmentId)) {
              fail("permission-denied", "Proposed shift is outside the employee membership scope.");
            }
            const normalized = {
              date: change.shift.date, type: change.shift.type, post: change.shift.post ?? "",
              start_time: change.shift.start_time ?? "", end_time: change.shift.end_time ?? "",
              hours: deriveApprovedEmployeeShiftHours(change.shift),
              scheduleInfo: safeAdditionalInfo(proposal.additionalInfo),
              is_night: change.shift.is_night ?? false, is_sunday: change.shift.is_sunday ?? false,
              is_piantonato: change.shift.is_piantonato ?? false,
              is_rest_not_enjoyed: change.shift.is_rest_not_enjoyed ?? false,
              has_meal_voucher: change.shift.has_meal_voucher ?? false
            };
            const shiftId = createdShiftIds.get(index);
            const shiftRef = db.doc(`accounts/${accountId}/employeeShifts/${shiftId}`);
            const existing = await tx.get(shiftRef);
            if (existing.exists) fail("already-exists", "Generated shift identifier already exists.");
            prepared.push({ operation: "create", shiftId, shiftRef, normalized, placement, index });
            continue;
          }
          const shiftRef = db.doc(`accounts/${accountId}/employeeShifts/${change.shiftId}`);
          const shiftSnap = await tx.get(shiftRef);
          if (!shiftSnap.exists) fail("not-found", "A referenced shift no longer exists.");
          const current = shiftSnap.data();
          if (current.accountId !== accountId || current.employeeId !== principal.employeeId ||
              current.status !== "active" || current.revision !== change.expectedRevision ||
              !validDate(current.date) || !validId(current.placementId) ||
              !validId(current.siteId) || !validId(current.departmentId)) {
            fail("failed-precondition", "A referenced shift changed or is not owned by this employee.");
          }
          const placement = await authorization.loadPlacementAt(tx, accountId, principal.employeeId, current.date);
          if (placement.placementId !== current.placementId || placement.siteId !== current.siteId ||
              placement.departmentId !== current.departmentId || !principal.scopeIds.includes(principal.scopeType === "site" ? placement.siteId : placement.departmentId)) fail("permission-denied", "Shift placement no longer matches canonical membership history.");
          const merged = {
            date: current.date, type: current.type, post: current.post ?? "",
            start_time: current.start_time ?? "", end_time: current.end_time ?? "",
            hours: current.hours ?? 0, is_night: current.is_night ?? false,
            is_sunday: current.is_sunday ?? false, is_piantonato: current.is_piantonato ?? false,
            is_rest_not_enjoyed: current.is_rest_not_enjoyed ?? false,
            has_meal_voucher: current.has_meal_voucher ?? false,
            ...(change.operation === "update" ? change.changes : {}),
            scheduleInfo: safeAdditionalInfo(proposal.additionalInfo).length
              ? safeAdditionalInfo(proposal.additionalInfo)
              : safeAdditionalInfo(current.scheduleInfo)
          };
          if (change.operation === "update") {
            validateProposedFields(change.changes, { allowDate: false });
            merged.hours = deriveApprovedEmployeeShiftHours(merged);
            const validatedFields = Object.fromEntries(
              [...PROPOSAL_FIELDS]
                .filter(key => Object.hasOwn(merged, key))
                .map(key => [key, merged[key]])
            );
            try {
              validateProposedFields(validatedFields, { allowDate: true });
            } catch {
              fail("failed-precondition", "Existing or proposed shift fields are not valid for an update.");
            }
          }
          const historyRef = db.doc(`accounts/${accountId}/employeeShiftRevisions/${change.shiftId}_${current.revision}`);
          prepared.push({ operation: change.operation, shiftId: change.shiftId, shiftRef, historyRef, current, normalized: merged, index });
        }

        for (const item of prepared) {
          const auditRef = db.doc(`accounts/${accountId}/employeeAudit/shift-proposal-${proposalId}-${item.index}`);
          const auditSnap = await tx.get(auditRef);
          if (auditSnap.exists) fail("already-exists", "Proposal audit event already exists.");
          item.auditRef = auditRef;
          if (item.historyRef) {
            const historySnap = await tx.get(item.historyRef);
            if (historySnap.exists) fail("already-exists", "Shift revision history already exists.");
          }
        }
        // Read per-employee/date locks before writes. Competing approvals for the same date conflict and retry.
        const affectedDates = [...new Set(prepared.map(item => item.normalized.date))].sort();
        const lockRefs = affectedDates.map(date => db.doc(`accounts/${accountId}/employeeShiftDateLocks/${employeeShiftDateLockId(principal.employeeId, date)}`));
        const lockSnapshots = await Promise.all(lockRefs.map(ref => tx.get(ref)));
        const lockUpdates = lockSnapshots.map((snapshot, index) => {
          const current = snapshot.exists ? snapshot.data() : null;
          if (current && (current.accountId !== accountId || current.employeeId !== principal.employeeId || current.date !== affectedDates[index] || !Number.isSafeInteger(current.revision) || current.revision < 0)) {
            fail("failed-precondition", "Employee shift date lock is malformed.");
          }
          const revision = (current?.revision ?? 0) + 1;
          if (!Number.isSafeInteger(revision)) fail("failed-precondition", "Employee shift date lock revision exhausted.");
          return { ref: lockRefs[index], date: affectedDates[index], revision };
        });
        // Also compare the proposal with all unchanged active shifts on the affected dates.
        if (affectedDates.length) {
          const existingQuery = db.collection(`accounts/${accountId}/employeeShifts`)
            .where("employeeId", "==", principal.employeeId)
            .where("date", "in", affectedDates)
            .limit(201);
          const existingSnapshots = await tx.get(existingQuery);
          if (existingSnapshots.size > 200) fail("resource-exhausted", "Too many shifts on affected dates to safely approve this proposal.");
          assertNoActiveShiftCollisions(prepared, existingSnapshots.docs, accountId, principal.employeeId);
        }
        // Calendar outbox entries commit atomically with the approved shift changes.
        if (enqueueCalendarChanges) await enqueueCalendarChanges({ tx, accountId, prepared, timestamp });
        // Persist lock revisions in the same transaction as the shift mutations.
        for (const lock of lockUpdates) {
          tx.set(lock.ref, { accountId, employeeId: principal.employeeId, date: lock.date, revision: lock.revision, updatedAt: timestamp });
        }
        // No writes have occurred before this point.
        for (const item of prepared) {
          if (item.operation === "create") {
            tx.create(item.shiftRef, {
              ...item.normalized, accountId, employeeId: principal.employeeId,
              placementId: item.placement.placementId, siteId: item.placement.siteId,
              departmentId: item.placement.departmentId, status: "active", revision: 1,
              createdAt: timestamp, createdBy: identity.uid, updatedAt: timestamp,
              sourceProposalId: proposalId
            });
            tx.create(item.auditRef, {
              eventId: "shift-proposal-" + proposalId + "-" + item.index,
              type: "employee.shift.created_from_proposal", accountId, employeeId: principal.employeeId,
              shiftId: item.shiftId, proposalId, actorUid: identity.uid, occurredAt: timestamp, revision: 1
            });
          } else if (item.operation === "update") {
            tx.create(item.historyRef, {
              ...Object.fromEntries(DTO_KEYS.filter(key => Object.hasOwn(item.current, key)).map(key => [key, item.current[key]])),
              accountId, employeeId: principal.employeeId, shiftId: item.shiftId,
              status: item.current.status, revision: item.current.revision,
              snapshotAt: timestamp, supersededByProposalId: proposalId
            });
            const revision = item.current.revision + 1;
            if (!Number.isSafeInteger(revision)) fail("failed-precondition", "Shift revision exhausted.");
            tx.update(item.shiftRef, {
              ...item.normalized, revision, updatedAt: timestamp, updatedBy: identity.uid,
              lastProposalId: proposalId
            });
            tx.create(item.auditRef, {
              eventId: "shift-proposal-" + proposalId + "-" + item.index,
              type: "employee.shift.updated_from_proposal", accountId, employeeId: principal.employeeId,
              shiftId: item.shiftId, proposalId, actorUid: identity.uid, occurredAt: timestamp, revision
            });
          } else {
            tx.create(item.historyRef, {
              ...Object.fromEntries(DTO_KEYS.filter(key => Object.hasOwn(item.current, key)).map(key => [key, item.current[key]])),
              accountId, employeeId: principal.employeeId, shiftId: item.shiftId,
              status: item.current.status, revision: item.current.revision,
              snapshotAt: timestamp, supersededByProposalId: proposalId
            });
            const revision = item.current.revision + 1;
            if (!Number.isSafeInteger(revision)) fail("failed-precondition", "Shift revision exhausted.");
            tx.update(item.shiftRef, {
              status: "deleted", revision, deletedAt: timestamp, deletedBy: identity.uid,
              updatedAt: timestamp, lastProposalId: proposalId
            });
            tx.create(item.auditRef, {
              eventId: "shift-proposal-" + proposalId + "-" + item.index,
              type: "employee.shift.deleted_from_proposal", accountId, employeeId: principal.employeeId,
              shiftId: item.shiftId, proposalId, actorUid: identity.uid, occurredAt: timestamp, revision
            });
          }
        }
        const appliedShiftIds = prepared.map(item => item.shiftId);
        tx.update(proposalRef, {
          status: "approved", decidedAt: timestamp, decidedBy: identity.uid,
          updatedAt: timestamp, appliedShiftIds
        });
        tx.create(decisionRef, {
          proposalId, accountId, employeeId: principal.employeeId, actorUid: identity.uid,
          decision: "approved", decidedAt: timestamp, appliedShiftIds, source: proposal.source, schemaVersion: 1
        });
        return { proposalId, status: "approved", appliedCount: prepared.length, shiftIds: prepared.map(item => item.shiftId) };
      });
    },
    async rejectOwnProposal(request) {
      const data = dataObject(request, ["accountId", "proposalId"]);
      const identity = await actor(request), accountId = id(data.accountId), proposalId = id(data.proposalId);
      return db.runTransaction(async tx => {
        const principal = await authorization.loadOwnPrincipal(tx, { accountId, actorUid: identity.uid, operation: "decide" });
        const ref = db.doc(`accounts/${accountId}/employeeShiftProposals/${proposalId}`);
        const decisionRef = db.doc(`accounts/${accountId}/employeeShiftProposalDecisions/${proposalId}`);
        const [snapshot, decisionSnap] = await Promise.all([tx.get(ref), tx.get(decisionRef)]);
        if (!snapshot.exists) fail("not-found", "Proposal not found.");
        const proposal = snapshot.data();
        if (proposal.accountId !== accountId || proposal.employeeId !== principal.employeeId || proposal.proposerUid !== identity.uid) fail("permission-denied", "Proposal does not belong to this employee.");
        if (proposal.status !== "pending" || !canEmployeeDecideProposal(proposal)) fail("failed-precondition", "Only pending verified proposals can be rejected.");
        if (decisionSnap.exists) fail("already-exists", "Proposal decision already exists.");
        const timestamp = now();
        if (!Number.isSafeInteger(timestamp)) fail("failed-precondition", "Invalid trusted clock.");
        tx.update(ref, { status: "rejected", decidedAt: timestamp, decidedBy: identity.uid, updatedAt: timestamp });
        tx.create(decisionRef, { proposalId, accountId, employeeId: principal.employeeId, actorUid: identity.uid, decision: "rejected", decidedAt: timestamp, appliedShiftIds: [], source: proposal.source, schemaVersion: 1 });
        return { proposalId, status: "rejected" };
      });
    },
    async create() {
      fail("failed-precondition", "Direct shift mutations are disabled; use the personal schedule proposal and approval workflow.");
    },
    async update() {
      fail("failed-precondition", "Direct shift mutations are disabled; use the personal schedule proposal and approval workflow.");
    },
    async delete() {
      fail("failed-precondition", "Direct shift mutations are disabled; use the personal schedule proposal and approval workflow.");
    }
  });
}
