import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleCalendarOutboxDispatcher } from "../src/membership/google-calendar-outbox-dispatcher.js";

const ids = [
  "a".repeat(64),
  "b".repeat(64),
  "c".repeat(64)
];

test("dispatcher processes due jobs sequentially and reports bounded outcomes", async () => {
  const calls = [];
  let running = 0;
  let maxRunning = 0;
  const dispatcher = createGoogleCalendarOutboxDispatcher({
    maxBatchSize: 3,
    outbox: { async listDueJobs(input) { assert.deepEqual(input, {accountId:"acct_1",limit:3}); return ids; } },
    worker: { async process(input) {
      running++;
      maxRunning = Math.max(maxRunning, running);
      calls.push(input.jobId);
      running--;
      return [{status:"synced"},{status:"retry"},{status:"superseded"}][calls.length-1];
    } }
  });
  const result = await dispatcher.dispatchAccount({accountId:"acct_1"});
  assert.deepEqual(calls, ids);
  assert.equal(maxRunning, 1);
  assert.equal(result.scanned, 3);
  assert.equal(result.processed, 3);
  assert.equal(result.synced, 1);
  assert.equal(result.retried, 1);
  assert.equal(result.superseded, 1);
});

test("dispatcher rejects an excessive batch before scanning", async () => {
  let scanned = false;
  const dispatcher = createGoogleCalendarOutboxDispatcher({
    maxBatchSize: 2,
    outbox: { async listDueJobs() { scanned = true; return []; } },
    worker: { async process() {} }
  });
  await assert.rejects(dispatcher.dispatchAccount({accountId:"acct_1",limit:3}), {code:"invalid-argument"});
  assert.equal(scanned, false);
});

test("dispatcher fails closed on malformed or duplicate due-job identifiers", async () => {
  for (const batch of [[ids[0], "not-a-job-id"], [ids[0], ids[0]], ids]) {
    const dispatcher = createGoogleCalendarOutboxDispatcher({
      maxBatchSize: 2,
      outbox: { async listDueJobs() { return batch; } },
      worker: { async process() { assert.fail("worker must not run for invalid scan output"); } }
    });
    await assert.rejects(dispatcher.dispatchAccount({accountId:"acct_1",limit:2}), {code:"failed-precondition"});
  }
});

test("dispatcher validates account and limit selectors", async () => {
  const dispatcher = createGoogleCalendarOutboxDispatcher({
    outbox: { async listDueJobs() { return []; } },
    worker: { async process() {} }
  });
  await assert.rejects(dispatcher.dispatchAccount({accountId:"../other"}), {code:"invalid-argument"});
  await assert.rejects(dispatcher.dispatchAccount({accountId:"acct_1",limit:0}), {code:"invalid-argument"});
});

test("dispatcher does not swallow a worker failure", async () => {
  const dispatcher = createGoogleCalendarOutboxDispatcher({
    outbox: { async listDueJobs() { return ids.slice(0,1); } },
    worker: { async process() { throw new Error("unexpected worker failure"); } }
  });
  await assert.rejects(dispatcher.dispatchAccount({accountId:"acct_1"}), /unexpected worker failure/);
});
