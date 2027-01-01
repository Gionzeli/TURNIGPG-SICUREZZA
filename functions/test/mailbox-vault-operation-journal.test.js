import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createMailboxVaultOperationJournal } from "../src/membership/mailbox-vault-operation-journal.js";

function fixture() {
  const records = new Map();
  const operationRefForOperation = ({accountId, connectionId, operationId}) => ({
    key: ["operation", accountId, connectionId, operationId].join("/"),
    get: async () => snapshot(records.get(["operation", accountId, connectionId, operationId].join("/")))
  });
  const reviewRefForOperation = ({accountId, connectionId, ticketId}) => ({
    key: ["review", accountId, connectionId, ticketId].join("/"),
    get: async () => snapshot(records.get(["review", accountId, connectionId, ticketId].join("/")))
  });
  function snapshot(value) {
    return {exists: value !== undefined, data: () => value};
  }
  const firestore = {
    async runTransaction(callback) {
      const writes = [];
      const transaction = {
        get: async ref => ref.get(),
        create: (ref, value) => writes.push({type: "create", key: ref.key, value}),
        update: (ref, value) => writes.push({type: "update", key: ref.key, value})
      };
      await callback(transaction);
      for (const write of writes) {
        if (write.type === "create" && records.has(write.key)) {
          const error = new Error("already exists"); error.code = 6; throw error;
        }
        records.set(write.key, write.type === "update"
          ? {...records.get(write.key), ...write.value}
          : write.value);
      }
    }
  };
  return {
    records,
    journal: createMailboxVaultOperationJournal({
      firestore, operationRefForOperation, reviewRefForOperation, now: () => 12345
    })
  };
}

const identity = {
  accountId: "account_1",
  connectionId: "connection_1",
  operationId: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
};

test("begin durably creates an operation and retries resume the same identity", async () => {
  const {journal, records} = fixture();
  await journal.begin(identity);
  await journal.begin(identity);
  assert.equal(records.size, 1);
  const record = [...records.values()][0];
  assert.equal(record.operationId, identity.operationId);
  assert.equal(record.status, "started");
  assert.equal(record.schemaVersion, 1);
});

test("review ticket is durable, scoped, and idempotent for the same operation", async () => {
  const {journal, records} = fixture();
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  const first = await journal.recordReview({...identity, reason: "pointer_commit_ambiguous"});
  const second = await journal.recordReview({...identity, reason: "pointer_commit_ambiguous"});
  assert.deepEqual(second, first);
  assert.equal(records.size, 2);
  const ticket = [...records.entries()].find(([key]) => key.startsWith("review/"))[1];
  assert.equal(ticket.status, "open");
  assert.equal(ticket.operationIdFingerprint,
    createHash("sha256").update("mailbox-vault-operation-id:v1|")
      .update(identity.operationId).digest("hex"));
  assert.equal(Object.hasOwn(ticket, "operationId"), false);
  assert.equal(ticket.schemaVersion, 2);
  assert.equal(ticket.reason, "pointer_commit_ambiguous");
});

test("review fails closed when operation was not journaled or reason is not allowlisted", async () => {
  const {journal} = fixture();
  await assert.rejects(
    () => journal.recordReview({...identity, reason: "pointer_commit_ambiguous"}),
    {code: "failed-precondition"}
  );
  await journal.begin(identity);
  await assert.rejects(
    () => journal.recordReview({...identity, reason: "provider_error_contains_secret"}),
    {code: "invalid-argument"}
  );
});


test("does not reopen or misreport a terminal review ticket on delayed retry", async () => {
  const {journal, records} = fixture();
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  const first = await journal.recordReview({...identity, reason: "pointer_commit_ambiguous"});
  const reviewEntry = [...records.entries()].find(([key]) => key.startsWith("review/"));
  records.set(reviewEntry[0], {...reviewEntry[1], status: "resolved"});
  await assert.rejects(
    () => journal.recordReview({...identity, reason: "pointer_commit_ambiguous"}),
    {code: "failed-precondition"}
  );
  assert.equal(records.get(reviewEntry[0]).status, "resolved");
});

test("rejects malformed or missing operation identity before Firestore access", async () => {
  let transactions = 0;
  const journal = createMailboxVaultOperationJournal({
    firestore: {runTransaction: async () => { transactions++; }},
    operationRefForOperation: () => ({get: async () => ({exists: false})}),
    reviewRefForOperation: () => ({get: async () => ({exists: false})})
  });
  await assert.rejects(() => journal.begin({...identity, operationId: "short"}), {code: "invalid-argument"});
  assert.equal(transactions, 0);
});

test("does not overwrite an existing ticket with a different reason", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  await journal.recordReview({...identity, reason: "create_response_ambiguous"});
  await assert.rejects(
    () => journal.recordReview({...identity, reason: "pointer_commit_ambiguous"}),
    {code: "failed-precondition"}
  );
});


test("refuses to resume an operation after it has entered review_required", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  await journal.recordReview({...identity, reason: "pointer_commit_ambiguous"});
  await assert.rejects(() => journal.begin(identity), {code: "failed-precondition"});
});


test("provider write claim is one-shot and completed operations cannot be reclaimed", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  await assert.rejects(() => journal.claimProviderWrite(identity), {code: "failed-precondition"});
  await journal.complete(identity);
  await assert.rejects(() => journal.claimProviderWrite(identity), {code: "failed-precondition"});
});

test("review can be recorded only after a provider write claim", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await assert.rejects(
    () => journal.recordReview({...identity, reason: "create_response_ambiguous"}),
    {code: "failed-precondition"}
  );
  await journal.claimProviderWrite(identity);
  await journal.recordReview({...identity, reason: "create_response_ambiguous"});
  await assert.rejects(() => journal.begin(identity), {code: "failed-precondition"});
});


test("records an ambiguous provider-write claim while operation remains started", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  const ticket = await journal.recordReview({...identity, reason: "provider_write_claim_ambiguous"});
  assert.equal(ticket.status, "open");
  await assert.rejects(() => journal.begin(identity), {code: "failed-precondition"});
});


test("provider refresh claim is one-shot and transitions into the CAS claim", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderRefresh(identity);
  await assert.rejects(() => journal.claimProviderRefresh(identity), {code: "failed-precondition"});
  await journal.claimProviderWrite(identity);
  await journal.complete(identity);
  await assert.rejects(() => journal.claimProviderWrite(identity), {code: "failed-precondition"});
});

test("records an ambiguous OAuth refresh result and blocks another refresh attempt", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderRefresh(identity);
  const ticket = await journal.recordReview({...identity, reason: "refresh_response_ambiguous"});
  assert.equal(ticket.status, "open");
  await assert.rejects(() => journal.begin(identity), {code: "failed-precondition"});
});


test("records an interrupted operation after an earlier provider claim", async () => {
  const {journal} = fixture();
  await journal.begin(identity);
  await journal.claimProviderRefresh(identity);
  await journal.claimProviderWrite(identity);
  const ticket = await journal.recordReview({...identity, reason: "operation_interrupted"});
  assert.equal(ticket.status, "open");
  assert.equal(ticket.reason, "operation_interrupted");
});
