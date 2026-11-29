import test from "node:test";
import assert from "node:assert/strict";
import { createEmployeeShiftCallableHandlers, deriveEmployeeShiftHours, deriveApprovedEmployeeShiftHours, safeOwnShiftDTO, validateEmployeeShiftProposalChanges, validateNoCreateUpdateDuplicates, assertNoActiveShiftCollisions, employeeShiftDateLockId } from "../src/membership/employee-shift-callable-handlers.js";

test("Direct employee shift mutations are disabled pending personal approval workflow", async () => {
  const handlers = createEmployeeShiftCallableHandlers({
    db: { doc: () => ({}) },
    verifyToken: async () => { throw new Error("Must not verify identity for disabled mutation endpoint."); }
  });
  for (const operation of ["create", "update", "delete"]) {
    await assert.rejects(handlers[operation]({ data: {} }), error => error.code === "failed-precondition");
  }
});

test("employee callable cannot self-assert employer email provenance", async () => {
  let transactionCalls = 0;
  const handlers = createEmployeeShiftCallableHandlers({
    db: {
      doc: () => ({}),
      runTransaction: async () => { transactionCalls++; }
    },
    verifyToken: async () => ({ uid: "synthetic-uid", email_verified: true })
  });
  const request = data => ({
    rawRequest: { headers: { authorization: "Bearer synthetic-token" } },
    data
  });
  const changes = [{ operation: "create", shift: {
    date: "2026-06-01", type: "turno", post: "Reception",
    start_time: "08:00", end_time: "16:00"
  } }];
  await assert.rejects(
    handlers.proposeOwn(request({ accountId: "account-1", changes, source: "employer_email" })),
    error => error.code === "invalid-argument"
  );
  await assert.rejects(
    handlers.proposeOwn(request({ accountId: "account-1", changes, source: "employee_manual", sourceVerified: true })),
    error => error.code === "invalid-argument"
  );
  assert.equal(transactionCalls, 0, "spoofed provenance must be rejected before opening a Firestore transaction");
});

test("Employee shift list rejects malformed or reversed date ranges", async () => {
  let verificationCalls = 0;
  const db = {
    doc: () => ({}),
    collection: () => ({ doc: () => ({ id: "synthetic-generated-id" }) })
  };
  const handlers = createEmployeeShiftCallableHandlers({
    db,
    verifyToken: async () => {
      verificationCalls++;
      return { uid: "synthetic-uid", email_verified: true };
    }
  });
  const request = data => ({
    rawRequest: { headers: { authorization: "Bearer synthetic-token" } },
    data
  });

  for (const [fromDate, toDate] of [
    ["2026-02-30", "2026-03-01"],
    ["2026-06-10", "2026-06-01"],
    ["2026-6-01", "2026-06-30"]
  ]) {
    await assert.rejects(
      handlers.listOwn(request({ accountId: "account-1", fromDate, toDate })),
      error => error.code === "invalid-argument"
    );
  }
  assert.equal(verificationCalls, 3);
});


test("approved shift duration is derived from times, including overnight shifts", () => {
  assert.equal(deriveEmployeeShiftHours("08:00", "16:30"), 8.5);
  assert.equal(deriveEmployeeShiftHours("22:00", "06:00"), 8);
  assert.equal(deriveEmployeeShiftHours("", ""), 0);
  assert.equal(deriveApprovedEmployeeShiftHours({
    start_time: "", end_time: "", hours: 8
  }), 0, "client-supplied hours must not survive when shift times are empty");
  assert.equal(deriveApprovedEmployeeShiftHours({
    start_time: "08:00", end_time: "16:30", hours: 99
  }), 8.5, "client-supplied hours must not override the time-derived duration");
  assert.equal(deriveApprovedEmployeeShiftHours({
    start_time: "", end_time: "", hours: 12
  }), 0, "an update retaining empty times must also clear stale stored hours");
});


test("employee shift read DTO validates fields and derives hours from times", () => {
  const valid = safeOwnShiftDTO({
    date: "2026-06-01", type: "turno", post: "Reception",
    start_time: "08:00", end_time: "16:30", hours: 99,
    revision: 2, is_night: false
  }, "shift-1");
  assert.equal(valid.hours, 8.5);
  assert.equal(valid.post, "Reception");
  assert.equal(valid.is_sunday, false);
  assert.equal(safeOwnShiftDTO({
    date: "2026-06-01", type: "turno", start_time: "08:00",
    end_time: "invalid", revision: 1
  }, "shift-2"), null);
  assert.equal(safeOwnShiftDTO({
    date: "2026-06-01", type: "unknown", revision: 1
  }, "shift-3"), null);
});


test("manual creation proposals reject incomplete working shifts but allow leave types", () => {
  for (const shift of [
    { date: "2026-06-01", type: "turno" },
    { date: "2026-06-01", type: "turno", post: "A", start_time: "08:00" },
    { date: "2026-06-01", type: "turno", post: " ", start_time: "08:00", end_time: "16:00" },
    { date: "2026-06-01", type: "turno", post: "A", start_time: "", end_time: "" }
  ]) {
    assert.throws(() => validateEmployeeShiftProposalChanges([{ operation: "create", shift }]), { code: "invalid-argument" });
  }
  assert.equal(validateEmployeeShiftProposalChanges([{ operation: "create", shift: { date: "2026-06-01", type: "ferie" } }]).length, 1);
});


test("manual shift updates cannot move a shift to another date", () => {
  assert.throws(() => validateEmployeeShiftProposalChanges([{
    operation: "update", shiftId: "shift-1", expectedRevision: 1,
    changes: { date: "2026-06-02" }
  }]), { code: "invalid-argument" });
});

test("manual proposals reject duplicate new shifts after post normalization", () => {
  const shift = { date: "2026-06-01", type: "turno", post: "Reception", start_time: "08:00", end_time: "16:00" };
  assert.throws(() => validateEmployeeShiftProposalChanges([
    { operation: "create", shift },
    { operation: "create", shift: { ...shift, post: "  RECEPTION  " } }
  ]), { code: "invalid-argument" });
});


test("manual proposals reject the same interval under different shift types", () => {
  const shift = { date: "2026-06-01", type: "turno", post: "Reception", start_time: "08:00", end_time: "16:00" };
  assert.throws(() => validateEmployeeShiftProposalChanges([
    { operation: "create", shift },
    { operation: "create", shift: { ...shift, type: "turno_riposo" } }
  ]), { code: "invalid-argument" });
});


test("manual proposals reject a create duplicating an updated shift resulting interval", () => {
  const created = { date: "2026-06-01", type: "turno", post: "Reception", start_time: "08:00", end_time: "16:00" };
  const changes = [
    { operation: "create", shift: created },
    { operation: "update", shiftId: "existing-shift", expectedRevision: 1, changes: { post: "Reception", start_time: "08:00", end_time: "16:00" } }
  ];
  const before = [null, { date: "2026-06-01", type: "turno", post: "Old post", start_time: "07:00", end_time: "15:00", revision: 1 }];
  assert.throws(() => validateNoCreateUpdateDuplicates(changes, before), { code: "invalid-argument" });
});

test("manual proposals reject duplicate resulting intervals across updated shifts", () => {
  const changes = [
    { operation: "update", shiftId: "shift-one", expectedRevision: 1, changes: { post: "Reception", start_time: "08:00", end_time: "16:00" } },
    { operation: "update", shiftId: "shift-two", expectedRevision: 1, changes: { post: " reception ", start_time: "08:00", end_time: "16:00" } }
  ];
  const before = [
    { date: "2026-06-01", type: "turno", post: "First", start_time: "07:00", end_time: "15:00", revision: 1 },
    { date: "2026-06-01", type: "turno", post: "Second", start_time: "09:00", end_time: "17:00", revision: 1 }
  ];
  assert.throws(() => validateNoCreateUpdateDuplicates(changes, before), { code: "invalid-argument" });
});

test("approval rejects an unchanged active shift that matches a proposed final interval", () => {
  const prepared = [{ operation: "create", shiftId: "new-shift", normalized: { date: "2026-06-01", post: "Reception", start_time: "08:00", end_time: "16:00" } }];
  const existing = [{ id: "untouched", data: () => ({ accountId: "account-1", employeeId: "employee-1", status: "active", date: "2026-06-01", post: " reception ", start_time: "08:00", end_time: "16:00" }) }];
  assert.throws(() => assertNoActiveShiftCollisions(prepared, existing, "account-1", "employee-1"), { code: "failed-precondition" });
});

test("approval ignores the prior version of a shift updated by the proposal", () => {
  const prepared = [{ operation: "update", shiftId: "existing", normalized: { date: "2026-06-01", post: "Reception", start_time: "08:00", end_time: "16:00" } }];
  const existing = [{ id: "existing", data: () => ({ accountId: "account-1", employeeId: "employee-1", status: "active", date: "2026-06-01", post: "Reception", start_time: "08:00", end_time: "16:00" }) }];
  assert.doesNotThrow(() => assertNoActiveShiftCollisions(prepared, existing, "account-1", "employee-1"));
});

test("employee shift date lock IDs are deterministic and scoped to a valid date", () => {
  assert.equal(employeeShiftDateLockId("employee-1", "2026-06-01"), "employee-1_2026-06-01");
  assert.throws(() => employeeShiftDateLockId("employee-1", "2026-02-30"), { code: "invalid-argument" });
  assert.throws(() => employeeShiftDateLockId("bad/id", "2026-06-01"), { code: "invalid-argument" });
});
