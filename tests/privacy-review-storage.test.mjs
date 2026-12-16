import test from "node:test";
import assert from "node:assert/strict";
import { hashPrivacyReviewDocument, savePrivacyReviewState, loadPrivacyReviewState } from "../src/core/privacy/privacy-review-ui.mjs";

test("document review key is a stable SHA-256 digest of the exact file bytes", async () => {
  const first = new Blob(["synthetic payroll PDF bytes"]);
  const same = new Blob(["synthetic payroll PDF bytes"]);
  const changed = new Blob(["synthetic payroll PDF bytes changed"]);
  const firstHash = await hashPrivacyReviewDocument(first);
  assert.match(firstHash, /^[a-f0-9]{64}$/);
  assert.equal(await hashPrivacyReviewDocument(same), firstHash);
  assert.notEqual(await hashPrivacyReviewDocument(changed), firstHash);
});

test("privacy review storage fails closed when IndexedDB is unavailable", async () => {
  await assert.rejects(loadPrivacyReviewState("a".repeat(64), 1, null), /IndexedDB non disponibile/);
  await assert.rejects(savePrivacyReviewState({
    documentHash: "a".repeat(64), pageCount: 1,
    confirmedPageNumbers: [1], masksByPage: []
  }, null), /IndexedDB non disponibile/);
});

test("privacy review storage rejects invalid document identity and geometry before opening IndexedDB", async () => {
  await assert.rejects(savePrivacyReviewState({
    documentHash: "not-a-sha256", pageCount: 1,
    confirmedPageNumbers: [1], masksByPage: []
  }, null), /Revisione privacy non valida/);
  await assert.rejects(savePrivacyReviewState({
    documentHash: "b".repeat(64), pageCount: 0,
    confirmedPageNumbers: [], masksByPage: []
  }, null), /Revisione privacy non valida/);
});
