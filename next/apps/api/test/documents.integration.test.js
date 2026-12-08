import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import PDFDocument from "pdfkit";
import request from "supertest";
import pg from "pg";
import { mkdtemp, readFile, unlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDocumentsRouter } from "../src/documents.js";
import { createSessionToken, hashSessionToken } from "../src/auth-security.js";

async function makePdf(text) {
  const pdf = new PDFDocument({ size: "A4", margin: 48 });
  const chunks = [];
  pdf.on("data", chunk => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on("end", resolve);
    pdf.on("error", reject);
  });
  pdf.fontSize(12).text(text);
  pdf.end();
  await finished;
  return Buffer.concat(chunks);
}

const integrationTest = process.env.TEST_DATABASE_URL ? test : test.skip;

integrationTest("uploads a PDF, stores evidence, and allows manual verification", async t => {
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const storageDir = await mkdtemp(path.join(os.tmpdir(), "turni-gpg-test-"));
  const app = express();
  const aiRequests = [];
  const config = {
    webOrigin: "http://localhost:3000",
    maxUploadBytes: 15 * 1024 * 1024,
    storageDir,
    backupStorageDir: path.join(storageDir, "backup-volume"),
    openaiApiKey: "test-key",
    openaiModel: "mock-model",
    aiFetchImpl: async (_url, options) => {
      aiRequests.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [] }) } }] }) };
    }
  };
  app.use(express.json());
  app.use("/api/documents", createDocumentsRouter({ pool, config }));

  let documentId;
  let aiDocumentId;
  let otherDocumentId;
  let shiftDocumentId;
  let otherUserId;
  const user = await pool.query(
    "INSERT INTO app_users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id",
    ["integration-" + Date.now() + "@example.test", "test-only-hash", "Integration Test"]
  );
  const userId = user.rows[0].id;
  const sessionToken = createSessionToken();
  const otherUser = await pool.query(
    "INSERT INTO app_users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id",
    ["other-" + Date.now() + "@example.test", "test-only-hash", "Other User"]
  );
  otherUserId = otherUser.rows[0].id;
  const otherToken = createSessionToken();
  await pool.query(
    "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
    [otherUserId, hashSessionToken(otherToken)]
  );
  await pool.query(
    "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
    [userId, hashSessionToken(sessionToken)]
  );
  t.after(async () => {
    if (documentId) await pool.query("DELETE FROM document_deletion_jobs WHERE document_id = $1", [documentId]);
    if (documentId) await pool.query("DELETE FROM source_documents WHERE id = $1", [documentId]);
    if (aiDocumentId) await pool.query("DELETE FROM source_documents WHERE id = $1", [aiDocumentId]);
    if (otherDocumentId) await pool.query("DELETE FROM source_documents WHERE id = $1", [otherDocumentId]);
    if (shiftDocumentId) await pool.query("DELETE FROM source_documents WHERE id = $1", [shiftDocumentId]);
    await pool.query("DELETE FROM employees WHERE owner_user_id = $1 OR owner_user_id = $2", [userId, otherUserId]);
    await pool.query("DELETE FROM companies WHERE owner_user_id = $1 OR owner_user_id = $2", [userId, otherUserId]);
    await pool.query("DELETE FROM audit_events WHERE actor_user_id = $1 OR actor_user_id = $2", [userId, otherUserId]);
    await pool.query("DELETE FROM app_users WHERE id = $1", [userId]);
    await pool.query("DELETE FROM app_users WHERE id = $1", [otherUserId]);
    await pool.end();
    await rm(storageDir, { recursive: true, force: true });
  });

  const pdf = await makePdf("Paga base 1.468,88");
  const uploaded = await request(app)
    .post("/api/documents")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .field("documentType", "payslip")
    .field("employeeName", "DIPENDENTE   TEST   INTEGRAZIONE")
    .field("companyName", "AZIENDA   TEST INTEGRAZIONE")
    .field("periodYear", "2026")
    .field("periodMonth", "9")
    .attach("document", pdf, { filename: "cedolino-test.pdf", contentType: "application/pdf" });

  assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
  documentId = uploaded.body.document.id;
  assert.equal(uploaded.body.extraction.payrollCandidates, 1);
  assert.equal(uploaded.body.candidates[0].fieldKey, "base_pay");
  assert.equal(uploaded.body.candidates[0].value, "1.468,88");
  assert.equal(uploaded.body.candidates[0].pageNumber, 1);
  assert.equal(aiRequests.length, 0, "senza consenso AI non deve partire alcuna richiesta esterna");

  const aiPdf = await makePdf(
    "DIPENDENTE TEST INTEGRAZIONE AZIENDA TEST INTEGRAZIONE\\n" +
    "Codice fiscale RSSMRA80A01H501U\\n" +
    "IBAN IT60X0542811101000000123456\\n" +
    "Paga base 1.468,88"
  );
  const aiUpload = await request(app)
    .post("/api/documents")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .field("documentType", "payslip")
    .field("employeeName", "DIPENDENTE TEST INTEGRAZIONE")
    .field("companyName", "AZIENDA TEST INTEGRAZIONE")
    .field("periodYear", "2026")
    .field("periodMonth", "9")
    .field("aiConsent", "true")
    .attach("document", aiPdf, { filename: "cedolino-ai-consenso.pdf", contentType: "application/pdf" });
  assert.equal(aiUpload.status, 201, JSON.stringify(aiUpload.body));
  aiDocumentId = aiUpload.body.document.id;
  assert.equal(aiRequests.length, 1, "con consenso deve partire una sola richiesta AI");
  const sentText = aiRequests[0].messages[1].content.replace(/\\s+/g, " ").toUpperCase();
  assert.equal(sentText.includes("DIPENDENTE TEST INTEGRAZIONE"), false);
  assert.equal(sentText.includes("AZIENDA TEST INTEGRAZIONE"), false);
  assert.equal(sentText.replace(/\\s+/g, "").includes("RSSMRA80A01H501U"), false);
  assert.equal(sentText.replace(/\\s+/g, "").includes("IT60X0542811101000000123456"), false);
  const aiStoredPdf = await request(app)
    .get("/api/documents/" + aiDocumentId + "/pdf")
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(aiStoredPdf.status, 200);
  assert.deepEqual(aiStoredPdf.body, aiPdf, "il PDF originale deve restare identico nello storage locale");

  const uploadAudit = await pool.query(
    "SELECT event_type, entity_type, entity_id, metadata FROM audit_events WHERE actor_user_id = $1 AND entity_id = $2",
    [userId, documentId]
  );
  assert.equal(uploadAudit.rowCount, 1);
  assert.equal(uploadAudit.rows[0].event_type, "document.uploaded");
  assert.deepEqual(uploadAudit.rows[0].metadata, { documentType: "payslip", periodYear: 2026, periodMonth: 9 });

  const otherUpload = await request(app)
    .post("/api/documents")
    .set("Cookie", "turni_session=" + otherToken)
    .set("Origin", "http://localhost:3000")
    .field("documentType", "payslip")
    .field("employeeName", "DIPENDENTE   TEST   INTEGRAZIONE")
    .field("companyName", "AZIENDA   TEST INTEGRAZIONE")
    .field("periodYear", "2026")
    .field("periodMonth", "9")
    .attach("document", pdf, { filename: "cedolino-secondo-account.pdf", contentType: "application/pdf" });
  assert.equal(otherUpload.status, 201, JSON.stringify(otherUpload.body));
  otherDocumentId = otherUpload.body.document.id;
  assert.notEqual(otherUpload.body.document.employee_id, uploaded.body.document.employee_id);
  assert.notEqual(otherUpload.body.document.company_id, uploaded.body.document.company_id);

  const originalPdf = await request(app)
    .get("/api/documents/" + documentId + "/pdf")
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(originalPdf.status, 200);
  assert.match(originalPdf.headers["content-type"], /application\/pdf/);
  assert.equal(originalPdf.headers["content-disposition"].includes("cedolino-test.pdf"), true);
  assert.equal(originalPdf.body.subarray(0, 5).toString(), "%PDF-");
  const storedFile = await pool.query("SELECT storage_key FROM source_documents WHERE id = $1", [documentId]);
  const storageKey = storedFile.rows[0].storage_key;
  const backupBytes = await readFile(path.join(config.backupStorageDir, storageKey));
  assert.deepEqual(backupBytes, pdf, "la seconda copia deve essere byte-identica");
  await unlink(path.join(storageDir, storageKey));
  const recoveredPdf = await request(app)
    .get("/api/documents/" + documentId + "/pdf")
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(recoveredPdf.status, 200, "se il primario manca, il download deve recuperare la copia secondaria");
  assert.deepEqual(await readFile(path.join(storageDir, storageKey)), pdf, "il download deve ripristinare il file primario dal backup verificato");
  assert.equal(recoveredPdf.body.subarray(0, 5).toString(), "%PDF-");

  const otherPdf = await request(app)
    .get("/api/documents/" + documentId + "/pdf")
    .set("Cookie", "turni_session=" + otherToken);
  assert.equal(otherPdf.status, 404, "un altro account non deve poter scaricare il PDF");

  const details = await request(app)
    .get("/api/documents/" + documentId)
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(details.status, 200);
  assert.equal(details.body.document.employee_name, "DIPENDENTE TEST INTEGRAZIONE");
  assert.equal(details.body.document.company_name, "AZIENDA TEST INTEGRAZIONE");
  assert.equal(details.body.candidates.length, 1);
  assert.equal(details.body.candidates[0].verification_status, "pending");

  const otherDetails = await request(app)
    .get("/api/documents/" + documentId)
    .set("Cookie", "turni_session=" + otherToken);
  assert.equal(otherDetails.status, 404, "un altro account non deve poter leggere il documento");
  const ownerCannotReadOther = await request(app)
    .get("/api/documents/" + otherDocumentId)
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(ownerCannotReadOther.status, 404, "il proprietario non deve leggere documenti di un altro account");

  const candidateId = details.body.candidates[0].id;
  const reviewed = await request(app)
    .patch("/api/documents/" + documentId + "/candidates/" + candidateId)
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .send({ verificationStatus: "confirmed" });
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.candidate.verification_status, "confirmed");

  const reviewAudit = await pool.query(
    "SELECT event_type, entity_type, entity_id, metadata FROM audit_events WHERE actor_user_id = $1 AND entity_id = $2",
    [userId, candidateId]
  );
  assert.equal(reviewAudit.rowCount, 1);
  assert.equal(reviewAudit.rows[0].event_type, "candidate.reviewed");
  assert.deepEqual(reviewAudit.rows[0].metadata, { verificationStatus: "confirmed" });

  // Exercise the real attendance-comparison API: pending values must never
  // be treated as paid hours until the operator confirms them.
  const attendanceRows = await pool.query(
    `INSERT INTO extracted_values
       (document_id, field_key, field_value, page_number, source_excerpt, verification_status)
     VALUES
       ($1, 'attendance_summary', $2::jsonb, 1, 'Ore ordinarie 1,00 · ST 0,30', 'confirmed'),
       ($1, 'paid_ordinary_hours', $3::jsonb, 1, 'Ore ordinarie retribuite 1,00', 'confirmed'),
       ($1, 'paid_overtime_hours', $4::jsonb, 1, 'Ore straordinarie retribuite 0,50', 'pending')
     RETURNING id, field_key`,
    [
      documentId,
      JSON.stringify({ ordinaryMinutes: 60, overtimeMinutes: 30, codeTotals: [{ code: "ST", minutes: 30 }] }),
      JSON.stringify({ candidate: "1,00" }),
      JSON.stringify({ candidate: "0,50" })
    ]
  );
  const pendingOvertime = await request(app)
    .post("/api/documents/compare-attendance")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .send({ documentId });
  assert.equal(pendingOvertime.status, 200, JSON.stringify(pendingOvertime.body));
  assert.equal(pendingOvertime.body.report.comparisons.find(item => item.fieldKey === "paid_ordinary_hours").status, "matched");
  assert.equal(pendingOvertime.body.report.comparisons.find(item => item.fieldKey === "paid_overtime_hours").status, "not_found");

  const overtimeCandidate = attendanceRows.rows.find(row => row.field_key === "paid_overtime_hours");
  await pool.query(
    "UPDATE extracted_values SET verification_status = 'confirmed' WHERE id = $1 AND document_id = $2",
    [overtimeCandidate.id, documentId]
  );
  const confirmedOvertime = await request(app)
    .post("/api/documents/compare-attendance")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .send({ documentId });
  assert.equal(confirmedOvertime.status, 200, JSON.stringify(confirmedOvertime.body));
  assert.equal(confirmedOvertime.body.report.status, "matched");
  assert.equal(confirmedOvertime.body.report.comparisons.find(item => item.fieldKey === "paid_overtime_hours").differenceMinutes, 0);

  // Exercise the real shift-roster/payroll comparison route with explicit
  // rest-day data. Pending roster rows must be excluded until reviewed.
  const shiftDocument = await pool.query(
    `INSERT INTO source_documents
       (owner_user_id, employee_id, company_id, document_type, period_year, period_month,
        original_filename, storage_key, sha256, status)
     SELECT owner_user_id, employee_id, company_id, 'shift_roster', 2026, 9,
            'turni-integrazione.pdf', gen_random_uuid()::text || '.pdf', repeat('0', 64), 'uploaded'
     FROM source_documents WHERE id = $1
     RETURNING id`,
    [documentId]
  );
  shiftDocumentId = shiftDocument.rows[0].id;
  const shiftValues = await pool.query(
    `INSERT INTO extracted_values
       (document_id, field_key, field_value, page_number, source_excerpt, verification_status)
     VALUES
       ($1, 'shift_entry', $2::jsonb, 1, 'Domenica 06/09/2026 RIPOSO 08:00-10:00', 'confirmed'),
       ($1, 'shift_entry', $3::jsonb, 1, 'Lunedì 07/09/2026 08:00-10:00', 'pending')
     RETURNING id, verification_status`,
    [
      shiftDocumentId,
      JSON.stringify({ date: "2026-09-06", restDay: true, shifts: [{ start: "08:00", end: "10:00" }] }),
      JSON.stringify({ date: "2026-09-07", shifts: [{ start: "08:00", end: "10:00" }] })
    ]
  );
  // Discard any automatically extracted duplicate hour candidates from the
  // upload fixture so this route test isolates the explicitly reviewed values.
  await pool.query(
    "UPDATE extracted_values SET verification_status = 'rejected' WHERE document_id = $1 AND field_key = ANY($2::text[])",
    [documentId, ["paid_ordinary_hours", "paid_overtime_hours"]]
  );
  await pool.query(
    `INSERT INTO extracted_values
       (document_id, field_key, field_value, page_number, source_excerpt, verification_status)
     VALUES
       ($1, 'paid_hours_total', $2::jsonb, 1, 'Ore totali 2,00', 'confirmed'),
       ($1, 'paid_night_hours', $3::jsonb, 1, 'Ore notturne 0,00', 'confirmed'),
       ($1, 'paid_sunday_hours', $4::jsonb, 1, 'Ore domenicali 2,00', 'confirmed'),
       ($1, 'paid_holiday_hours', $5::jsonb, 1, 'Ore festive 0,00', 'confirmed'),
       ($1, 'paid_worked_rest_hours', $6::jsonb, 1, 'Riposo lavorato 2,00', 'confirmed'),
       ($1, 'paid_ordinary_hours', $7::jsonb, 1, 'Ore ordinarie 1,50', 'confirmed'),
       ($1, 'paid_overtime_hours', $8::jsonb, 1, 'Ore straordinarie 0,50', 'confirmed')`,
    [
      documentId,
      JSON.stringify({ candidate: "2,00" }),
      JSON.stringify({ candidate: "0,00" }),
      JSON.stringify({ candidate: "2,00" }),
      JSON.stringify({ candidate: "0,00" }),
      JSON.stringify({ candidate: "2,00" }),
      JSON.stringify({ candidate: "1,50" }),
      JSON.stringify({ candidate: "0,50" })
    ]
  );
  const pendingShiftCompare = await request(app)
    .post("/api/documents/compare")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .send({ shiftDocumentId, payslipDocumentId: documentId });
  assert.equal(pendingShiftCompare.status, 200, JSON.stringify(pendingShiftCompare.body));
  assert.equal(pendingShiftCompare.body.report.comparisons.find(item => item.fieldKey === "paid_hours_total").status, "matched");
  assert.equal(pendingShiftCompare.body.report.comparisons.find(item => item.fieldKey === "paid_worked_rest_hours").status, "matched");
  assert.deepEqual(pendingShiftCompare.body.report.payrollHoursBreakdown, {
    ordinary: { status: "confirmed", minutes: 90 },
    overtime: { status: "confirmed", minutes: 30 }
  });
  const pendingShift = shiftValues.rows.find(row => row.verification_status === "pending");
  await pool.query(
    "UPDATE extracted_values SET verification_status = 'confirmed' WHERE id = $1 AND document_id = $2",
    [pendingShift.id, shiftDocumentId]
  );
  const confirmedShiftCompare = await request(app)
    .post("/api/documents/compare")
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .send({ shiftDocumentId, payslipDocumentId: documentId });
  assert.equal(confirmedShiftCompare.status, 200, JSON.stringify(confirmedShiftCompare.body));
  assert.equal(confirmedShiftCompare.body.report.comparisons.find(item => item.fieldKey === "paid_hours_total").status, "mismatch");
  assert.equal(confirmedShiftCompare.body.report.comparisons.find(item => item.fieldKey === "paid_hours_total").differenceMinutes, 120);
  assert.equal(confirmedShiftCompare.body.report.comparisons.find(item => item.fieldKey === "paid_worked_rest_hours").status, "matched");

  const otherReview = await request(app)
    .patch("/api/documents/" + documentId + "/candidates/" + candidateId)
    .set("Cookie", "turni_session=" + otherToken)
    .set("Origin", "http://localhost:3000")
    .send({ verificationStatus: "rejected" });
  assert.equal(otherReview.status, 404, "un altro account non deve poter modificare il documento");

  const queuedDeletion = await request(app)
    .delete("/api/documents/" + documentId)
    .set("Cookie", "turni_session=" + sessionToken)
    .set("Origin", "http://localhost:3000")
    .expect(202);
  assert.equal(queuedDeletion.body.status, "deletion_pending");
  const hiddenDuringDeletion = await request(app)
    .get("/api/documents/" + documentId)
    .set("Cookie", "turni_session=" + sessionToken);
  assert.equal(hiddenDuringDeletion.status, 404, "il documento deve diventare subito inaccessibile");
  const deletionJob = await pool.query(
    "SELECT storage_key, requested_by FROM document_deletion_jobs WHERE document_id = $1",
    [documentId]
  );
  assert.equal(deletionJob.rowCount, 1);
  assert.equal(deletionJob.rows[0].requested_by, userId);

});
