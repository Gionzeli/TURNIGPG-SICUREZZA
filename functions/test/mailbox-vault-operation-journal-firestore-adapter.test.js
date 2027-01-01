import test from "node:test";
import assert from "node:assert/strict";
import { createMailboxVaultOperationJournalFirestoreAdapter } from "../src/membership/mailbox-vault-operation-journal-firestore-adapter.js";

function fakeFirestore({failAfterCommit = false} = {}) {
  let failedAfterCommit = false;
  const paths = [];
  const records = new Map();
  const firestore = {
    doc(path) {
      paths.push(path);
      return {
        path,
        get: async () => ({exists: records.has(path), data: () => records.get(path)})
      };
    },
    async runTransaction(callback) {
      const writes = [];
      const tx = {
        get: ref => ref.get(),
        create: (ref, value) => writes.push({kind: "create", ref, value}),
        update: (ref, value) => writes.push({kind: "update", ref, value})
      };
      await callback(tx);
      for (const write of writes) {
        if (write.kind === "create" && records.has(write.ref.path)) {
          const error = new Error("already exists"); error.code = 6; throw error;
        }
        records.set(write.ref.path, write.kind === "update"
          ? {...records.get(write.ref.path), ...write.value}
          : write.value);
      }
      if (failAfterCommit && !failedAfterCommit) {
        failedAfterCommit = true;
        throw new Error("synthetic transaction response lost after commit");
      }
    }
  };
  return {firestore, paths, records};
}

const identity = {
  accountId: "acct_1",
  connectionId: "conn_1",
  operationId: "0123456789abcdef0123456789abcdef"
};

test("maps operations and reviews only into trusted account-scoped collections", async () => {
  const {firestore, paths, records} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({
    firestore, now: () => 100
  });
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  const ticket = await journal.recordReview({...identity, reason: "create_response_ambiguous"});
  assert.ok(paths.includes("accounts/acct_1/mailboxVaultOperations/" + identity.operationId));
  assert.ok(paths.includes("accounts/acct_1/mailboxVaultOperationReviews/" + ticket.ticketId));
  assert.equal(records.size, 2);
  assert.ok(paths.every(path => path.startsWith("accounts/acct_1/")));
});

test("rejects malformed scope before creating a Firestore document reference", async () => {
  const {firestore, paths} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore});
  await assert.rejects(() => journal.begin({...identity, accountId: "../other"}), {
    code: "invalid-argument"
  });
  assert.equal(paths.length, 0);
});

test("review ticket document IDs are opaque fixed-length digests", async () => {
  const {firestore} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore});
  await journal.begin(identity);
  await journal.claimProviderWrite(identity);
  const ticket = await journal.recordReview({...identity, reason: "pointer_commit_ambiguous"});
  assert.match(ticket.ticketId, /^[a-f0-9]{64}$/);
});


test("creates a random durable operation ID and reuses it for the same token version", async () => {
  const {firestore, paths, records} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({
    firestore, now: () => 200
  });
  const request = {
    accountId: "acct_1", connectionId: "conn_1", provider: "gmail_api",
    secretRef: "synthetic-secret-reference", version: "version-7"
  };
  const first = await journal.getOrCreateForTokenVersion(request);
  const second = await journal.getOrCreateForTokenVersion(request);
  assert.match(first, /^[a-f0-9]{32}$/);
  assert.equal(second, first);
  assert.ok(paths.some(path => path.startsWith("accounts/acct_1/mailboxVaultOperationRequests/")));
  assert.ok(records.has("accounts/acct_1/mailboxVaultOperations/" + first));
  const serialized = JSON.stringify([...records.values()]);
  assert.equal(serialized.includes(request.secretRef), false);
});

test("creates a distinct random operation for a new persisted token version", async () => {
  const {firestore} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore});
  const base = {
    accountId: "acct_1", connectionId: "conn_1", provider: "microsoft_graph",
    secretRef: "synthetic-secret-reference"
  };
  const first = await journal.getOrCreateForTokenVersion({...base, version: "version-7"});
  const second = await journal.getOrCreateForTokenVersion({...base, version: "version-8"});
  assert.notEqual(first, second);
});

test("rejects malformed token-version request identity before Firestore access", async () => {
  const {firestore, paths} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore});
  await assert.rejects(() => journal.getOrCreateForTokenVersion({
    accountId: "acct_1", connectionId: "../other", provider: "gmail_api",
    secretRef: "synthetic-secret-reference", version: "version-7"
  }), {code: "invalid-argument"});
  assert.equal(paths.length, 0);
});


test("recovers the same random operation ID when the initial transaction response is lost", async () => {
  const {firestore, records} = fakeFirestore({failAfterCommit: true});
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore, now: () => 300});
  const request = {
    accountId: "acct_1", connectionId: "conn_1", provider: "gmail_api",
    secretRef: "synthetic-secret-reference", version: "version-9"
  };
  await assert.rejects(() => journal.getOrCreateForTokenVersion(request), /response lost/);
  const recovered = await journal.getOrCreateForTokenVersion(request);
  assert.match(recovered, /^[a-f0-9]{32}$/);
  assert.ok(records.has("accounts/acct_1/mailboxVaultOperations/" + recovered));
});


test("fails closed when a persisted request mapping has an unsupported schema version", async () => {
  const {firestore, records} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore, now: () => 400});
  const request = {
    accountId: "acct_1", connectionId: "conn_1", provider: "gmail_api",
    secretRef: "synthetic-secret-reference", version: "version-10"
  };
  await journal.getOrCreateForTokenVersion(request);
  const requestPath = [...records.keys()].find(path =>
    path.startsWith("accounts/acct_1/mailboxVaultOperationRequests/"));
  records.get(requestPath).schemaVersion = 2;
  await assert.rejects(() => journal.getOrCreateForTokenVersion(request), {
    code: "failed-precondition"
  });
});

test("fails closed when a request mapping points to a malformed operation record", async () => {
  const {firestore, records} = fakeFirestore();
  const journal = createMailboxVaultOperationJournalFirestoreAdapter({firestore, now: () => 500});
  const request = {
    accountId: "acct_1", connectionId: "conn_1", provider: "gmail_api",
    secretRef: "synthetic-secret-reference", version: "version-11"
  };
  const operationId = await journal.getOrCreateForTokenVersion(request);
  records.get("accounts/acct_1/mailboxVaultOperations/" + operationId).status = "unknown";
  await assert.rejects(() => journal.getOrCreateForTokenVersion(request), {
    code: "failed-precondition"
  });
});
