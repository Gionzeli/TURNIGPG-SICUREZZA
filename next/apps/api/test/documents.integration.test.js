import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import PDFDocument from "pdfkit";
import request from "supertest";
import pg from "pg";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDocumentsRouter } from "../src/documents.js";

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
  const config = {
    apiToken: "integration-test-token",
    maxUploadBytes: 15 * 1024 * 1024,
    storageDir
  };
  app.use(express.json());
  app.use("/api/documents", createDocumentsRouter({ pool, config }));

  let documentId;
  t.after(async () => {
    if (documentId) await pool.query("DELETE FROM source_documents WHERE id = $1", [documentId]);
    await pool.end();
    await rm(storageDir, { recursive: true, force: true });
  });

  const pdf = await makePdf("Paga base 1.468,88");
  const uploaded = await request(app)
    .post("/api/documents")
    .set("Authorization", "Bearer integration-test-token")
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

  const details = await request(app)
    .get("/api/documents/" + documentId)
    .set("Authorization", "Bearer integration-test-token");
  assert.equal(details.status, 200);
  assert.equal(details.body.document.employee_name, "DIPENDENTE TEST INTEGRAZIONE");
  assert.equal(details.body.document.company_name, "AZIENDA TEST INTEGRAZIONE");
  assert.equal(details.body.candidates.length, 1);
  assert.equal(details.body.candidates[0].verification_status, "pending");

  const candidateId = details.body.candidates[0].id;
  const reviewed = await request(app)
    .patch("/api/documents/" + documentId + "/candidates/" + candidateId)
    .set("Authorization", "Bearer integration-test-token")
    .send({ verificationStatus: "confirmed" });
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.candidate.verification_status, "confirmed");
});
