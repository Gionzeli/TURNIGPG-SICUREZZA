import test from "node:test";
import assert from "node:assert/strict";
import { payrollRequestDatabaseName, normalizeMissingDocumentRequest, missingDocumentMessage, markRequestDocumentReceived } from "../src/core/payroll/payroll-document-requests.mjs";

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
  assert.ok(missingDocumentMessage(request).includes("\nRecuperalo"));
});
test("limits free text and preserves only known fields", () => {
  const request = normalizeMissingDocumentRequest({ type: "cedolino", month: "2026-09", note: "x".repeat(1500), secret: "no" });
  assert.equal(request.note.length, 1000);
  assert.equal("secret" in request, false);
});

test("links only a matching received document and changes request state", async () => {
  let updated = null;
  const item = { id:"r1", type:"statino", month:"2026-09" };
  const requests = {
    list: async () => [item],
    update: async (id, patch) => { updated = { id, patch }; return updated; }
  };
  const result = await markRequestDocumentReceived(requests, "r1", { id:"d1", type:"statino", month:"2026-09" });
  assert.equal(result.patch.status,"received");
  assert.equal(result.patch.linkedDocumentId,"d1");
  await assert.rejects(() => markRequestDocumentReceived(requests, "r1", { id:"d2", type:"cedolino", month:"2026-09" }), /non corrisponde/);
});

test("links a statino request to a payslip PDF only when attendance pages were extracted", async () => {
  let updated = null;
  const item = { id:"r-statino", type:"statino", month:"2026-09" };
  const requests = {
    list: async () => [item],
    update: async (id, patch) => { updated = { id, patch }; return updated; }
  };
  await markRequestDocumentReceived(requests, "r-statino", {
    id:"pdf-cedolino", type:"cedolino", month:"2026-09", includes:["statino"]
  });
  assert.equal(updated.patch.status, "received");
  assert.equal(updated.patch.linkedDocumentId, "pdf-cedolino");
  await assert.rejects(() => markRequestDocumentReceived(requests, "r-statino", {
    id:"pdf-no-statino", type:"cedolino", month:"2026-09", includes:[]
  }), /non corrisponde/);
});
