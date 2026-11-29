import test from "node:test";
import assert from "node:assert/strict";
import { createEmployeeScheduleProposalFirestoreAdapter } from "../src/membership/employee-schedule-proposal-firestore-adapter.js";

const accountId = "synthetic-account";
const jobId = "a".repeat(64);
const leaseToken = "b".repeat(64);
const employeeId = "synthetic-employee";
const employeeUid = "synthetic-uid";
const connectionId = "synthetic-mailbox";
const mailboxOwnerId = "synthetic_mailbox_owner";
const mailboxFence = 4;
const input = {
  accountId, connectionId, employeeId, employeeUid, proposerUid: employeeUid,
  mailboxLeaseProof: { ownerId: mailboxOwnerId, fencingToken: mailboxFence },
  source: "employer_email", sourceVerified: true, ingestionJobId: jobId,
  ingestionLeaseToken: leaseToken, ingestionFencingToken: 2,
  attachmentSha256: "c".repeat(64), receivedAt: 1_000,
  sender: "schedules@example.test", idempotencyKey: jobId + "_" + employeeId,
  changes: [{ operation: "create", shift: { date: "2026-12-01", type: "turno", post: "A", start_time: "08:00", end_time: "16:00", hours: 8 } }],
  before: [null]
};

function harness({ employeeStatus = "active" } = {}) {
  const values = new Map([
    [`accounts/${accountId}`, { status: "active" }],
    [`accounts/${accountId}/mailboxConnections/${connectionId}`, { accountId, connectionId, provider: "gmail_api", status: "active" }],
    [`accounts/${accountId}/mailboxRefreshLeases/${connectionId}`, { ownerId: mailboxOwnerId, fencingToken: mailboxFence, expiresAt: 30_000 }],
    [`accounts/${accountId}/scheduleIngestionJobs/${jobId}`, {
      jobId, idempotencyKey: jobId, attachmentSha256: input.attachmentSha256, accountId, status: "processing", leaseToken, fencingToken: 2, leaseExpiresAt: 20_000
    }]
  ]);
  const db = {
    values,
    doc: path => ({ path, id: path.split("/").at(-1), get: async () => ({ exists: values.has(path), data: () => values.get(path) }) }),
    runTransaction: callback => callback({
      get: async ref => ({ exists: values.has(ref.path), id: ref.id, data: () => values.get(ref.path) }),
      create: (ref, value) => {
        if (values.has(ref.path)) { const error = new Error("exists"); error.code = "already-exists"; throw error; }
        values.set(ref.path, value);
      }
    })
  };
  const adapter = createEmployeeScheduleProposalFirestoreAdapter({
    db, now: () => 10_000,
    connectionRefForConnection: ({ accountId, connectionId }) => db.doc(`accounts/${accountId}/mailboxConnections/${connectionId}`),
    leaseRefForConnection: ({ accountId, connectionId }) => db.doc(`accounts/${accountId}/mailboxRefreshLeases/${connectionId}`),
    authorizeEmployee: async (_tx, args) => ({
      accountId: args.accountId, employeeId: args.employeeId, uid: args.employeeUid, status: employeeStatus
    })
  });
  return { adapter, db };
}

test("creates a proposal only under a live matching fenced ingestion lease", async () => {
  const { adapter, db } = harness();
  const result = await adapter.createEmployeeProposal(input);
  assert.equal(result.status, "pending");
  assert.equal(result.duplicate, false);
  assert.equal(db.values.size, 5);
  const proposal = [...db.values.entries()].find(([path]) => path.includes("/employeeShiftProposals/"))[1];
  assert.equal(proposal.sourceVerified, true);
  assert.equal(proposal.employeeId, employeeId);
});

test("retries return the same proposal without duplicating it", async () => {
  const { adapter, db } = harness();
  const first = await adapter.createEmployeeProposal(input);
  const retry = await adapter.createEmployeeProposal(input);
  assert.equal(retry.proposalId, first.proposalId);
  assert.equal(retry.duplicate, true);
  assert.equal(db.values.size, 5);
});

test("stale fencing token and expired lease cannot persist a proposal", async () => {
  const { adapter, db } = harness();
  await assert.rejects(adapter.createEmployeeProposal({ ...input, ingestionFencingToken: 1 }), { code: "failed-precondition" });
  db.values.set(`accounts/${accountId}/scheduleIngestionJobs/${jobId}`, {
    ...db.values.get(`accounts/${accountId}/scheduleIngestionJobs/${jobId}`), leaseExpiresAt: 10_000
  });
  await assert.rejects(adapter.createEmployeeProposal(input), { code: "failed-precondition" });
  assert.equal(db.values.size, 4);
});

test("revoked mailbox and stale mailbox fencing proof block proposal persistence", async () => {
  const { adapter, db } = harness();
  db.values.set(`accounts/${accountId}/mailboxConnections/${connectionId}`, {
    accountId, connectionId, provider: "gmail_api", status: "revocation_pending"
  });
  await assert.rejects(adapter.createEmployeeProposal(input), { code: "failed-precondition" });
  db.values.set(`accounts/${accountId}/mailboxConnections/${connectionId}`, {
    accountId, connectionId, provider: "gmail_api", status: "active"
  });
  db.values.set(`accounts/${accountId}/mailboxRefreshLeases/${connectionId}`, {
    ownerId: "successor_mailbox_owner", fencingToken: mailboxFence + 1, expiresAt: 30_000
  });
  await assert.rejects(adapter.createEmployeeProposal(input), { code: "failed-precondition" });
  assert.equal([...db.values.keys()].some(path => path.includes("employeeShiftProposals")), false);
});

test("inactive canonical Employee binding blocks proposal persistence", async () => {
  const { adapter, db } = harness({ employeeStatus: "suspended" });
  await assert.rejects(adapter.createEmployeeProposal(input), { code: "permission-denied" });
  assert.equal(db.values.size, 4);
});

test("same idempotency key cannot silently change proposal content", async () => {
  const { adapter } = harness();
  await adapter.createEmployeeProposal(input);
  await assert.rejects(adapter.createEmployeeProposal({
    ...input, changes: [{ operation: "create", shift: { ...input.changes[0].shift, date: "2026-12-02" } }]
  }), { code: "failed-precondition" });
});


test("invalid calendar dates and shift fields are rejected before transaction", async () => {
  const { adapter, db } = harness();
  await assert.rejects(adapter.createEmployeeProposal({
    ...input, changes: [{ operation: "create", shift: { ...input.changes[0].shift, date: "2026-02-30" } }]
  }), { code: "invalid-argument" });
  await assert.rejects(adapter.createEmployeeProposal({
    ...input, changes: [{ operation: "create", shift: { ...input.changes[0].shift, is_night: "false" } }]
  }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});


test("incomplete time edits are rejected before proposal persistence", async () => {
  const { adapter, db } = harness();
  const update = {
    ...input,
    changes: [{ operation: "update", shiftId: "existing-shift", expectedRevision: 4, changes: { start_time: "09:00" } }],
    before: [{ date: "2026-12-01", type: "turno", post: "A", start_time: "08:00", end_time: "16:00", hours: 8, revision: 4 }]
  };
  await assert.rejects(adapter.createEmployeeProposal(update), { code: "invalid-argument" });
  await assert.rejects(adapter.createEmployeeProposal({
    ...update, changes: [{ ...update.changes[0], changes: { end_time: "17:00" } }]
  }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});


test("reclaimed lease can recover an already-created proposal without duplicating it", async () => {
  const { adapter, db } = harness();
  const first = await adapter.createEmployeeProposal(input);
  const jobPath = `accounts/${accountId}/scheduleIngestionJobs/${jobId}`;
  db.values.set(jobPath, {
    ...db.values.get(jobPath),
    leaseToken: "d".repeat(64),
    fencingToken: 3,
    leaseExpiresAt: 30_000
  });

  await assert.rejects(adapter.createEmployeeProposal(input), { code: "failed-precondition" });
  const recovered = await adapter.createEmployeeProposal({
    ...input, ingestionLeaseToken: "d".repeat(64), ingestionFencingToken: 3
  });
  assert.equal(recovered.proposalId, first.proposalId);
  assert.equal(recovered.duplicate, true);
  assert.equal(db.values.size, 5);
});


test("bounded additional information is stored separately and included in idempotency", async () => {
  const { adapter, db } = harness();
  const withInfo = { ...input, additionalInfo: ["Portare il badge", "Ingresso lato nord"] };
  await adapter.createEmployeeProposal(withInfo);
  const proposal = [...db.values.entries()].find(([path]) => path.includes("/employeeShiftProposals/"))[1];
  assert.deepEqual(proposal.additionalInfo, withInfo.additionalInfo);
  assert.equal(Object.hasOwn(proposal.changes[0].shift, "additionalInfo"), false);
  await assert.rejects(adapter.createEmployeeProposal({
    ...withInfo, additionalInfo: ["Nota modificata"]
  }), { code: "failed-precondition" });
});

test("unbounded or malformed additional information is rejected before transaction", async () => {
  const { adapter, db } = harness();
  await assert.rejects(adapter.createEmployeeProposal({
    ...input, additionalInfo: Array.from({ length: 9 }, () => "Nota")
  }), { code: "invalid-argument" });
  await assert.rejects(adapter.createEmployeeProposal({
    ...input, additionalInfo: ["nota\u0000non valida"]
  }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});


test("new working-shift proposals require a post and complete non-empty times", async () => {
  const { adapter, db } = harness();
  for (const shift of [
    { date: "2026-12-01", type: "turno" },
    { date: "2026-12-01", type: "turno", post: "A", start_time: "08:00" },
    { date: "2026-12-01", type: "turno", post: "   ", start_time: "08:00", end_time: "16:00" },
    { date: "2026-12-01", type: "turno", post: "A", start_time: "", end_time: "" }
  ]) {
    await assert.rejects(adapter.createEmployeeProposal({
      ...input, changes: [{ operation: "create", shift }], before: [null]
    }), { code: "invalid-argument" });
  }
  assert.equal(db.values.size, 4);
});


test("duplicate new shifts are rejected before proposal persistence", async () => {
  const { adapter, db } = harness();
  const shift = input.changes[0].shift;
  await assert.rejects(adapter.createEmployeeProposal({
    ...input,
    changes: [
      { operation: "create", shift },
      { operation: "create", shift: { ...shift, post: "  a  " } }
    ],
    before: [null, null]
  }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});


test("same date, post and interval cannot be created twice under different shift types", async () => {
  const { adapter, db } = harness();
  const shift = input.changes[0].shift;
  await assert.rejects(adapter.createEmployeeProposal({
    ...input,
    changes: [
      { operation: "create", shift },
      { operation: "create", shift: { ...shift, type: "turno_riposo" } }
    ],
    before: [null, null]
  }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});


test("rejects a create that duplicates the resulting interval of an updated shift", async () => {
  const { adapter, db } = harness();
  const shift = input.changes[0].shift;
  const before = { date: shift.date, type: shift.type, post: "Old post", start_time: "07:00", end_time: "15:00", revision: 1 };
  await assert.rejects(adapter.createEmployeeProposal({ ...input, changes: [
    { operation: "create", shift },
    { operation: "update", shiftId: "existing-shift", expectedRevision: 1, changes: { post: shift.post, start_time: shift.start_time, end_time: shift.end_time } }
  ], before: [null, before] }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});

test("rejects duplicate final intervals across multiple updated shifts", async () => {
  const { adapter, db } = harness();
  const shift = input.changes[0].shift;
  const before = [
    { date: shift.date, type: shift.type, post: "First", start_time: "07:00", end_time: "15:00", revision: 1 },
    { date: shift.date, type: shift.type, post: "Second", start_time: "09:00", end_time: "17:00", revision: 1 }
  ];
  await assert.rejects(adapter.createEmployeeProposal({ ...input, changes: [
    { operation: "update", shiftId: "shift-one", expectedRevision: 1, changes: { post: "Reception", start_time: "08:00", end_time: "16:00" } },
    { operation: "update", shiftId: "shift-two", expectedRevision: 1, changes: { post: " reception ", start_time: "08:00", end_time: "16:00" } }
  ], before }), { code: "invalid-argument" });
  assert.equal(db.values.size, 4);
});
