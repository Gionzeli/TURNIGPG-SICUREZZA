import test from "node:test";
import assert from "node:assert/strict";
import { writeAuditEvent } from "../src/audit-log.js";

test("audit writer persists only explicit metadata as JSON", async () => {
  let captured;
  const db = { async query(sql, values) { captured = { sql, values }; } };
  await writeAuditEvent(db, {
    actorUserId: "user-id",
    eventType: "document.uploaded",
    entityType: "source_document",
    entityId: "document-id",
    metadata: { documentType: "payslip", periodYear: 2026 }
  });
  assert.match(captured.sql, /INSERT INTO audit_events/);
  assert.deepEqual(JSON.parse(captured.values[4]), { documentType: "payslip", periodYear: 2026 });
});

test("audit writer rejects missing identity fields", async () => {
  await assert.rejects(() => writeAuditEvent({ query() {} }, {
    eventType: "document.uploaded",
    entityType: "source_document",
    entityId: "document-id"
  }), /mancanti/);
});
