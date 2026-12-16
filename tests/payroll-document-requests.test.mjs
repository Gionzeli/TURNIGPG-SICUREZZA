import test from "node:test";
import assert from "node:assert/strict";
import { payrollRequestDatabaseName, normalizeMissingDocumentRequest, missingDocumentMessage } from "../src/core/payroll/payroll-document-requests.mjs";

test("isolates request queues by authenticated UID", () => {
  assert.notEqual(payrollRequestDatabaseName("uid_A"), payrollRequestDatabaseName("uid_B"));
  assert.throws(() => payrollRequestDatabaseName(""));
  assert.throws(() => payrollRequestDatabaseName("../shared"));
});
test("validates type, competence and status", () => {
  assert.throws(() => normalizeMissingDocumentRequest({ type: "altro", month: "2026-09" }));
  assert.throws(() => normalizeMissingDocumentRequest({ type: "turni", month: "2026-19" }));
  assert.throws(() => normalizeMissingDocumentRequest({ type: "turni", month: "2026-09", status: "sent" }));
});
test("normalizes a request and produces an exact attachment instruction", () => {
  const request = normalizeMissingDocumentRequest({ type: "statino", month: "2026-09", company: "Securpol", collaboratorId: "uid1" });
  assert.equal(request.type, "statino");
  assert.match(missingDocumentMessage(request), /statino presenze/);
  assert.match(missingDocumentMessage(request), /2026-09/);
  assert.match(missingDocumentMessage(request), /allegalo a questa richiesta/);
});
test("limits free text and preserves only known fields", () => {
  const request = normalizeMissingDocumentRequest({ type: "cedolino", month: "2026-09", note: "x".repeat(1500), secret: "no" });
  assert.equal(request.note.length, 1000);
  assert.equal("secret" in request, false);
});
