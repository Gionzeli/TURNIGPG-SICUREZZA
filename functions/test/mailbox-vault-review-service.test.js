import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxVaultReviewService } from "../src/membership/mailbox-vault-review-service.js";

const accountId = "acct_1";
const reviewerUid = "reviewer_1";
const ticketId = "a".repeat(64);

function fixture({role = "admin", now = 100_000, leaseMs = 60_000, auditCollision = false} = {}) {
  let clock = now;
  const records = new Map();
  const path = (kind, ...parts) => [kind, ...parts].join("/");
  function ref(key, id) {
    return {
      key, id,
      get: async () => {
        const value = records.get(key);
        return {exists: value !== undefined, id, data: () => value};
      }
    };
  }
  const accountKey = path("account", accountId);
  const memberKey = path("member", accountId, reviewerUid);
  const ticketKey = path("ticket", accountId, ticketId);
  records.set(accountKey, {
    accountId, status: "active", schemaVersion: 1, version: 1
  });
  records.set(memberKey, {
    uid: reviewerUid, accountId, status: "active",
    validFrom: new Date(0), validUntil: null, role,
    scopeType: role === "admin" ? "account" : role === "manager" ? "site" : "department",
    scopeIds: role === "admin" ? [] : ["scope_1"]
  });
  records.set(ticketKey, {
    accountId, connectionId: "conn_1", operationIdFingerprint: "b".repeat(64),
    schemaVersion: 2, reason: "pointer_commit_ambiguous",
    status: "open", createdAt: 50_000
  });
  const collisionKey = path("audit", accountId, ticketId, "fixed-audit-id");
  if (auditCollision) records.set(collisionKey, {schemaVersion: 1, action: "preexisting"});
  const firestore = {
    async runTransaction(callback) {
      const writes = [];
      const tx = {
        get: async r => r.get(),
        update: (r, value) => writes.push({kind: "update", key: r.key, value}),
        create: (r, value) => writes.push({kind: "create", key: r.key, value})
      };
      await callback(tx);
      for (const write of writes) {
        if (write.kind === "create" && records.has(write.key)) {
          const error = new Error("already exists"); error.code = 6; throw error;
        }
      }
      for (const write of writes) {
        records.set(write.key, write.kind === "update"
          ? {...records.get(write.key), ...write.value}
          : write.value);
      }
    }
  };
  const service = createMailboxVaultReviewService({
    firestore, now: () => clock, claimLeaseMs: leaseMs,
    accountRefFor: id => ref(path("account", id), id),
    membershipRefFor: (id, uid) => ref(path("member", id, uid), uid),
    ticketRefFor: (id, tid) => ref(path("ticket", id, tid), tid),
    auditRefFor: (id, tid, eventId) => auditCollision
      ? ref(path("audit", id, tid, "fixed-audit-id"), "fixed-audit-id")
      : ref(path("audit", id, tid, eventId), eventId)
  });
  return {service, records, setNow: value => { clock = value; }};
}

test("only canonical account admins can claim; manager and member are denied", async () => {
  for (const role of ["manager", "member"]) {
    const {service, records} = fixture({role});
    await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
      code: "permission-denied"
    });
    assert.equal(records.get(pathKey("ticket")).status, "open");
    assert.equal([...records.keys()].filter(key => key.startsWith("audit/")).length, 0);
  }
});

function pathKey(kind = "ticket") {
  return kind === "ticket" ? ["ticket", accountId, ticketId].join("/") : kind;
}

test("claim stores only a token fingerprint and appends an audit event", async () => {
  const {service, records} = fixture();
  const claim = await service.claim({accountId, ticketId, reviewerUid});
  const ticket = records.get(pathKey());
  assert.equal(ticket.status, "claimed");
  assert.equal(ticket.claimReviewerUid, reviewerUid);
  assert.equal(ticket.claimGeneration, 1);
  assert.equal(ticket.claimTokenFingerprint.length, 64);
  assert.equal(Object.hasOwn(ticket, "claimToken"), false);
  assert.equal(claim.claimToken.length, 43);
  const audit = [...records.entries()].find(([key]) => key.startsWith("audit/"))[1];
  assert.equal(audit.action, "claimed");
  assert.equal(audit.reviewerUid, reviewerUid);
  assert.equal(JSON.stringify(audit).includes(claim.claimToken), false);
});

test("active claim cannot be taken over and expired claim increments fencing generation", async () => {
  const {service, records, setNow} = fixture();
  const first = await service.claim({accountId, ticketId, reviewerUid});
  await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
    code: "resource-exhausted"
  });
  setNow(first.claimExpiresAt);
  const second = await service.claim({accountId, ticketId, reviewerUid});
  assert.equal(second.claimGeneration, 2);
  await assert.rejects(() => service.resolve({
    accountId, ticketId, reviewerUid, claimToken: first.claimToken,
    claimGeneration: first.claimGeneration, resolutionCode: "provider_state_verified"
  }), {code: "failed-precondition"});
  assert.equal(records.get(pathKey()).status, "claimed");
});

test("resolution requires current claim and writes immutable audit atomically", async () => {
  const {service, records} = fixture();
  const claim = await service.claim({accountId, ticketId, reviewerUid});
  const result = await service.resolve({
    accountId, ticketId, reviewerUid, claimToken: claim.claimToken,
    claimGeneration: claim.claimGeneration, resolutionCode: "provider_state_verified"
  });
  assert.equal(result.status, "resolved");
  const ticket = records.get(pathKey());
  assert.equal(ticket.status, "resolved");
  assert.equal(ticket.claimTokenFingerprint, null);
  const audits = [...records.entries()].filter(([key]) => key.startsWith("audit/"));
  assert.equal(audits.length, 2);
  assert.deepEqual(audits.map(([, event]) => event.action).sort(), ["claimed", "resolved"]);
  await assert.rejects(() => service.resolve({
    accountId, ticketId, reviewerUid, claimToken: claim.claimToken,
    claimGeneration: claim.claimGeneration, resolutionCode: "provider_state_verified"
  }), {code: "failed-precondition"});
});

test("expired claim and unsupported resolution are rejected", async () => {
  const {service, setNow} = fixture();
  const claim = await service.claim({accountId, ticketId, reviewerUid});
  setNow(claim.claimExpiresAt);
  await assert.rejects(() => service.resolve({
    accountId, ticketId, reviewerUid, claimToken: claim.claimToken,
    claimGeneration: claim.claimGeneration, resolutionCode: "provider_state_verified"
  }), {code: "failed-precondition"});
  await assert.rejects(() => service.resolve({
    accountId, ticketId, reviewerUid, claimToken: claim.claimToken,
    claimGeneration: claim.claimGeneration, resolutionCode: "delete_secret_version"
  }), {code: "invalid-argument"});
});

test("malformed persisted claim state fails closed without takeover", async () => {
  const {service, records} = fixture();
  const ticket = records.get(pathKey());
  records.set(pathKey(), {
    ...ticket, status: "claimed", claimReviewerUid: reviewerUid,
    claimTokenFingerprint: "not-a-fingerprint", claimGeneration: 1,
    claimExpiresAt: 0, claimedAt: 10
  });
  await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
    code: "failed-precondition"
  });
  assert.equal(records.get(pathKey()).claimTokenFingerprint, "not-a-fingerprint");
});


test("inactive or malformed canonical account fails closed", async () => {
  for (const patch of [
    {status: "suspended"},
    {accountId: "different_account"},
    {schemaVersion: "1"},
    {version: 0}
  ]) {
    const {service, records} = fixture();
    const key = ["account", accountId].join("/");
    records.set(key, {...records.get(key), ...patch});
    await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
      code: "permission-denied"
    });
    assert.equal(records.get(pathKey()).status, "open");
    assert.equal([...records.keys()].filter(k => k.startsWith("audit/")).length, 0);
  }
});

test("revoked reviewer membership is rechecked at transaction boundary", async () => {
  const {service, records} = fixture();
  const key = ["member", accountId, reviewerUid].join("/");
  records.set(key, {...records.get(key), status: "revoked"});
  await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
    code: "permission-denied"
  });
  assert.equal(records.get(pathKey()).status, "open");
});

test("audit creation collision leaves ticket unchanged (transaction atomicity)", async () => {
  const {service, records} = fixture({auditCollision: true});
  await assert.rejects(() => service.claim({accountId, ticketId, reviewerUid}), {
    code: "unavailable"
  });
  assert.equal(records.get(pathKey()).status, "open");
  assert.equal(records.get(["audit", accountId, ticketId, "fixed-audit-id"].join("/")).action,
    "preexisting");
});
