import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { createEmployeeScheduleEmailIngestionFirestorePersistence } from "../src/membership/employee-schedule-email-ingestion-firestore-persistence.js";

const emulatorAvailable = typeof process.env.FIRESTORE_EMULATOR_HOST === "string" &&
  process.env.FIRESTORE_EMULATOR_HOST.length > 0;

test("Firestore Emulator persists a fenced job and proposal only for the reciprocal active Employee", {
  skip: !emulatorAvailable
}, async () => {
  const projectId = process.env.GCLOUD_PROJECT || "demo-dsm-mailbox";
  const app = initializeApp({ projectId }, "schedule-ingestion-emulator-" + process.pid);
  const db = getFirestore(app);
  const suffix = process.pid + "_" + Date.now();
  const accountId = "it_account_" + suffix;
  const employeeId = "it_employee_" + suffix;
  const uid = "it_uid_" + suffix;
  const connectionId = "it_mailbox_" + suffix;
  const jobKey = "a".repeat(64);
  const attachmentSha256 = "b".repeat(64);
  const accountRef = db.doc(`accounts/${accountId}`);
  const refs = [
    accountRef,
    db.doc(`accounts/${accountId}/mailboxConnections/${connectionId}`),
    db.doc(`accounts/${accountId}/mailboxRefreshLeases/${connectionId}`),
    db.doc(`accounts/${accountId}/members/${uid}`),
    db.doc(`accounts/${accountId}/employeeBindingsByUid/${uid}`),
    db.doc(`accounts/${accountId}/employeeBindingsByEmployee/${employeeId}`),
    db.doc(`accounts/${accountId}/employees/${employeeId}`),
    db.doc(`accounts/${accountId}/employeeControl/${employeeId}`),
    db.doc(`accounts/${accountId}/employees/${employeeId}/placements/placement-1`),
    db.doc(`accounts/${accountId}/sites/site-1`),
    db.doc(`accounts/${accountId}/departments/department-1`)
  ];
  try {
    await Promise.all([
      refs[0].create({ accountId, status: "active", schemaVersion: 1, version: 1 }),
      refs[1].create({ accountId, connectionId, provider: "gmail_api", status: "active" }),
      refs[2].create({ ownerId: "synthetic_mailbox_owner", fencingToken: 1, expiresAt: Date.now() + 60_000 }),
      refs[3].create({
        uid, accountId, status: "active", role: "member", scopeType: "site",
        scopeIds: ["site-1"], validFrom: Timestamp.fromMillis(1), validUntil: null
      }),
      refs[4].create({ accountId, uid, employeeId, status: "active", revision: 1 }),
      refs[5].create({ accountId, uid, employeeId, status: "active", revision: 1 }),
      refs[6].create({ accountId, employeeId, status: "active" }),
      refs[7].create({ accountId, employeeId, bindingRevision: 1, placementRevision: 1 }),
      refs[8].create({
        accountId, employeeId, placementId: "placement-1", siteId: "site-1",
        departmentId: "department-1", validFrom: "2026-01-01", validUntil: null, revision: 1
      }),
      refs[9].create({ accountId, siteId: "site-1", status: "active" }),
      refs[10].create({ accountId, departmentId: "department-1", siteId: "site-1", status: "active" })
    ]);
    const persistence = createEmployeeScheduleEmailIngestionFirestorePersistence({ db });
    const claim = await persistence.claimIngestionJob({
      accountId, connectionId, provider: "gmail_api",
      messageId: "synthetic-message", attachmentSha256, idempotencyKey: jobKey
    });
    assert.equal(claim.duplicate, false);

    await assert.rejects(persistence.createEmployeeProposal({
      accountId, connectionId, mailboxLeaseProof: { ownerId: "synthetic_mailbox_owner", fencingToken: 1 },
      employeeId: "it_other_employee_" + suffix,
      employeeUid: uid, proposerUid: uid,
      source: "employer_email", sourceVerified: true,
      ingestionJobId: claim.jobId, ingestionLeaseToken: claim.leaseToken,
      ingestionFencingToken: claim.fencingToken, attachmentSha256,
      receivedAt: Date.now(), sender: "turni@example.test",
      idempotencyKey: claim.jobId + "_it_other_employee_" + suffix,
      changes: [{
        operation: "create",
        shift: {
          date: "2026-12-02", type: "turno", post: "B",
          start_time: "09:00", end_time: "17:00", hours: 8
        }
      }],
      before: [null]
    }), { code: "permission-denied" });

    const proposalInput = {
      accountId, connectionId, mailboxLeaseProof: { ownerId: "synthetic_mailbox_owner", fencingToken: 1 },
      employeeId, employeeUid: uid, proposerUid: uid,
      source: "employer_email", sourceVerified: true,
      ingestionJobId: claim.jobId, ingestionLeaseToken: claim.leaseToken,
      ingestionFencingToken: claim.fencingToken, attachmentSha256,
      receivedAt: Date.now(), sender: "turni@example.test",
      idempotencyKey: claim.jobId + "_" + employeeId,
      changes: [{
        operation: "create",
        shift: {
          date: "2026-12-01", type: "turno", post: "A",
          start_time: "08:00", end_time: "16:00", hours: 8
        }
      }],
      before: [null]
    };
    const created = await persistence.createEmployeeProposal(proposalInput);
    assert.equal(created.status, "pending");
    assert.equal(created.duplicate, false);

    const proposalRef = db.doc(`accounts/${accountId}/employeeShiftProposals/${created.proposalId}`);
    const proposal = (await proposalRef.get()).data();
    assert.equal(proposal.employeeId, employeeId);
    assert.equal(proposal.proposerUid, uid);
    assert.equal(proposal.status, "pending");

    // A revocation racing with proposal persistence must block even an
    // idempotent retry: both mailbox documents are read in the proposal tx.
    await refs[1].update({ status: "revocation_pending" });
    await refs[2].update({ revocationPending: true });
    await assert.rejects(
      persistence.createEmployeeProposal(proposalInput),
      { code: "failed-precondition" }
    );

    const finished = await persistence.finishIngestionJob({
      accountId, jobId: claim.jobId, leaseToken: claim.leaseToken,
      status: "proposals_created", proposalCount: 1, blockedCount: 0
    });
    assert.equal(finished.status, "proposals_created");
    assert.equal((await db.doc(`accounts/${accountId}/scheduleIngestionJobs/${jobKey}`).get()).data().status, "proposals_created");
  } finally {
    const collections = [
      `accounts/${accountId}/employeeShiftProposals`,
      `accounts/${accountId}/scheduleIngestionJobs`
    ];
    for (const collectionPath of collections) {
      const snapshot = await db.collection(collectionPath).get();
      await Promise.all(snapshot.docs.map(doc => doc.ref.delete()));
    }
    await Promise.all(refs.map(ref => ref.delete()));
    await deleteApp(app);
  }
});
