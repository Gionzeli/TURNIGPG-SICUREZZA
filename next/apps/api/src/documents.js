import { Router } from "express";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import multer from "multer";
import { requireUser } from "./auth-security.js";
import { storePdf, validatePdf } from "./document-storage.js";
import { extractPdfText } from "./pdf-extractor.js";
import { findPayrollLineCandidates } from "./payroll-line-candidates.js";
import { findLeaveCandidates } from "./leave-candidates.js";
import { findAttendanceCandidates } from "./attendance-candidates.js";
import { findShiftCandidates } from "./shift-candidates.js";
import { writeAuditEvent } from "./audit-log.js";
import { calculateShiftTotals } from "./shift-time-calculator.js";
import { buildPayrollWithholdingSummary } from "./payroll-withholding-reconciliation.js";
import { extractCandidatesWithAI } from "./ai-document-extractor.js";
import { compareConfirmedShiftAndPayroll } from "./shift-payroll-reconciliation.js";
import { reconcileLeaveBalances } from "./leave-balance-reconciliation.js";
import { compareAttendanceSummaryAndPayroll } from "./attendance-payroll-reconciliation.js";

export function createDocumentsRouter({ pool, config }) {
  const router = Router();
  const requireSameOrigin = (req, res, next) => {
    const allowedOrigins = config.webOrigin.split(",").map(value => value.trim());
    const origin = req.get("origin");
    if (!origin || !allowedOrigins.includes(origin)) return res.status(403).json({ error: "Origine non autorizzata" });
    next();
  };
  router.post("/compare-attendance", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    try {
      const { documentId } = req.body ?? {};
      if (!/^[0-9a-f-]{36}$/i.test(documentId ?? "")) return res.status(400).json({ error: "Indica un cedolino valido" });
      const document = await pool.query(
        "SELECT id FROM source_documents WHERE id = $1 AND owner_user_id = $2 AND document_type = 'payslip' AND status <> 'deleting'",
        [documentId, req.user.id]
      );
      if (!document.rowCount) return res.status(404).json({ error: "Cedolino non disponibile per questo account" });
      const rows = await pool.query(
        "SELECT id, field_key, field_value, verification_status FROM extracted_values WHERE document_id = $1 AND field_key = ANY($2::text[])",
        [documentId, ["attendance_summary", "paid_ordinary_hours", "paid_overtime_hours"]]
      );
      const attendanceRows = rows.rows.filter(row => row.field_key === "attendance_summary");
      const payrollRows = rows.rows.filter(row => row.field_key !== "attendance_summary");
      const report = compareAttendanceSummaryAndPayroll(attendanceRows, payrollRows);
      return res.json({ documentId, report });
    } catch (error) { next(error); }
  });

  router.post("/compare-leave-balances", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    try {
      const { previousDocumentId, currentDocumentId } = req.body ?? {};
      const validId = value => /^[0-9a-f-]{36}$/i.test(value ?? "");
      if (!validId(previousDocumentId) || !validId(currentDocumentId) || previousDocumentId === currentDocumentId) return res.status(400).json({ error: "Indica due cedolini validi e distinti" });
      const docs = await pool.query("SELECT id, employee_id, company_id, document_type, period_year, period_month FROM source_documents WHERE id = ANY($1::uuid[]) AND owner_user_id = $2 AND status <> $3", [[previousDocumentId, currentDocumentId], req.user.id, "deleting"]);
      if (docs.rowCount !== 2) return res.status(404).json({ error: "Uno dei cedolini non è disponibile per questo account" });
      const previous = docs.rows.find(doc => doc.id === previousDocumentId);
      const current = docs.rows.find(doc => doc.id === currentDocumentId);
      if (!previous || !current || previous.document_type !== "payslip" || current.document_type !== "payslip") return res.status(422).json({ error: "Seleziona due cedolini" });
      if (!previous.employee_id || previous.employee_id !== current.employee_id || !previous.company_id || previous.company_id !== current.company_id) return res.status(422).json({ error: "Dipendente o azienda non coincidono" });
      const period = doc => doc.period_year && doc.period_month ? String(doc.period_year).padStart(4, "0") + "-" + String(doc.period_month).padStart(2, "0") : null;
      const previousPeriod = period(previous);
      const currentPeriod = period(current);
      if (!previousPeriod || !currentPeriod) return res.status(422).json({ error: "Mese e anno mancanti" });
      const query = "SELECT field_key, field_value, verification_status FROM extracted_values WHERE document_id = $1 AND verification_status IN ($2,$3)";
      const [oldRows, newRows] = await Promise.all([pool.query(query, [previous.id, "confirmed", "corrected"]), pool.query(query, [current.id, "confirmed", "corrected"])]);
      const keys = { vacation_accrued:["vacation","accrued"], permits_accrued:["permits","accrued"], permits_used:["permits","used"], permits_residual:["permits","residual"], vacation_used:["vacation","used"], vacation_residual:["vacation","residual"], rol_accrued:["rol","accrued"], rol_used:["rol","used"], rol_residual:["rol","residual"], ex_holidays_accrued:["ex_holidays","accrued"], ex_holidays_used:["ex_holidays","used"], ex_holidays_residual:["ex_holidays","residual"], bank_hours_residual:["bank_hours","residual"] };
      const balances = rows => { const result = {}; for (const row of rows) { const key = keys[row.field_key]; if (!key) continue; const [category, movement] = key; const raw = row.field_value; const value = raw && typeof raw === "object" && !Array.isArray(raw) && "candidate" in raw ? raw.candidate : raw; const unit = raw && typeof raw === "object" && !Array.isArray(raw) ? raw.unit : null; result[category] ??= {}; result[category][movement] = { value, unit, confirmed: true }; } return result; };
      const report = reconcileLeaveBalances({ previousPeriod, currentPeriod, previousBalances: balances(oldRows.rows), currentBalances: balances(newRows.rows) });
      return res.json({ previousDocumentId, currentDocumentId, report });
    } catch (error) { next(error); }
  });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 1 }
  });

  router.get("/", requireUser(pool), async (req, res, next) => {
    try {
      const result = await pool.query(
        `SELECT d.id, d.document_type, d.period_year, d.period_month,
                d.original_filename, d.status, d.created_at,
                e.full_name AS employee_name, c.name AS company_name
         FROM source_documents d
         LEFT JOIN employees e ON e.id = d.employee_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.owner_user_id = $1 AND d.status <> 'deleting'
         ORDER BY d.period_year DESC NULLS LAST, d.period_month DESC NULLS LAST, d.created_at DESC
         LIMIT 100`,
        [req.user.id]
      );
      return res.json({ documents: result.rows });
    } catch (error) { next(error); }
  });

  router.get("/:id/pdf", requireUser(pool), async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
        return res.status(400).json({ error: "Identificativo documento non valido" });
      }
      const result = await pool.query(
        `SELECT storage_key, original_filename, sha256 FROM source_documents
         WHERE id = $1 AND owner_user_id = $2 AND status <> 'deleting'`,
        [req.params.id, req.user.id]
      );
      if (!result.rowCount) return res.status(404).json({ error: "PDF non disponibile per questo account" });
      const { storage_key: storageKey, original_filename: originalFilename } = result.rows[0];
      // Storage keys are generated UUID filenames; never trust a database path as a filesystem path.
      if (!/^[0-9a-f-]{36}\.pdf$/i.test(storageKey)) {
        return res.status(404).json({ error: "PDF non disponibile" });
      }
      let pdf;
      let recoveredFromBackup = false;
      try {
        pdf = await readFile(path.join(config.storageDir, storageKey));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        try {
          pdf = await readFile(path.join(config.backupStorageDir, storageKey));
          recoveredFromBackup = true;
        } catch (backupError) {
          if (backupError.code === "ENOENT") return res.status(404).json({ error: "Copia PDF non trovata nello storage primario né nel backup" });
          throw backupError;
        }
      }
      const actualSha256 = createHash("sha256").update(pdf).digest("hex");
      if (actualSha256 !== result.rows[0].sha256) {
        return res.status(503).json({ error: "Copia PDF presente ma verifica integrità non riuscita" });
      }
      // Restore a missing primary copy only after validating the backup hash.
      if (recoveredFromBackup) {
        try {
          await mkdir(config.storageDir, { recursive: true, mode: 0o700 });
          await writeFile(path.join(config.storageDir, storageKey), pdf, { flag: "wx", mode: 0o600 });
        } catch (restoreError) {
          if (restoreError.code !== "EEXIST") req.log?.warn?.({ code: restoreError.code }, "Ripristino copia PDF primaria non riuscito");
        }
      }
      const safeName = Array.from(path.basename(String(originalFilename || "documento.pdf")), character => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127 || character === "\"" ? "_" : character;
      }).join("").slice(0, 180) || "documento.pdf";
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Length", String(pdf.length));
      const fallbackName = Array.from(safeName, character => character.charCodeAt(0) < 32 || character.charCodeAt(0) > 126 ? "_" : character).join("");
      res.setHeader("Content-Disposition", "attachment; filename=\"" + fallbackName + "\"; filename*=UTF-8\'\'" + encodeURIComponent(safeName));
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).send(pdf);
    } catch (error) { next(error); }
  });

  router.get("/:id", requireUser(pool), async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
        return res.status(400).json({ error: "Identificativo documento non valido" });
      }
      const documentResult = await pool.query(
        `SELECT id, document_type, period_year, period_month, original_filename, status,
                extraction_error, created_at
         FROM source_documents WHERE id = $1 AND owner_user_id = $2 AND status <> 'deleting'`,
        [req.params.id, req.user.id]
      );
      if (!documentResult.rowCount) return res.status(404).json({ error: "Documento non trovato" });
      const identityResult = await pool.query(
        `SELECT e.full_name AS employee_name, c.name AS company_name
         FROM source_documents d
         LEFT JOIN employees e ON e.id = d.employee_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.id = $1 AND d.owner_user_id = $2`,
        [req.params.id, req.user.id]
      );
      const [pagesResult, valuesResult] = await Promise.all([
        pool.query(
          `SELECT page_number, extracted_text, extraction_source, ocr_confidence
           FROM document_pages WHERE document_id = $1 ORDER BY page_number`,
          [req.params.id]
        ),
        pool.query(
          `SELECT id, field_key, field_value, page_number, source_excerpt, confidence, verification_status
           FROM extracted_values WHERE document_id = $1 ORDER BY page_number, field_key`,
          [req.params.id]
        )
      ]);
      return res.json({
        document: { ...documentResult.rows[0], ...identityResult.rows[0] },
        pages: pagesResult.rows,
        candidates: valuesResult.rows,
        payrollSummary: documentResult.rows[0].document_type === "payslip"
          ? { withholdingReconciliation: buildPayrollWithholdingSummary(valuesResult.rows) }
          : null
      });
    } catch (error) {
      next(error);
    }
  });


  router.post("/:id/calculate-shifts", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
        return res.status(400).json({ error: "Identificativo documento non valido" });
      }
      const document = await pool.query(
        `SELECT id FROM source_documents
         WHERE id = $1 AND owner_user_id = $2 AND document_type = 'shift_roster' AND status <> 'deleting'`,
        [req.params.id, req.user.id]
      );
      if (!document.rowCount) return res.status(404).json({ error: "Documento turni non trovato" });
      const confirmed = await pool.query(
        `SELECT field_value FROM extracted_values
         WHERE document_id = $1 AND verification_status IN ('confirmed', 'corrected')
           AND field_key = 'shift_entry'
         ORDER BY page_number, created_at`,
        [req.params.id]
      );
      if (!confirmed.rowCount) {
        return res.status(422).json({ error: "Conferma almeno una riga turno prima del calcolo" });
      }
      const entries = confirmed.rows.map(row => row.field_value);
      const totals = calculateShiftTotals(entries);
      return res.json({
        sourceDocumentId: req.params.id,
        method: "deterministic-confirmed-entries",
        totals,
        warning: "Calcolo delle durate e delle ore notturne 22:00-06:00. Evidenzia il lavoro nei riposi solo se la giornata è stata esplicitamente marcata restDay=true; non deduce il riposo dalla domenica. Non applica ancora maggiorazioni CCNL o arrotondamenti di paga."
      });
    } catch (error) {
      if (/Data turno|Orario|Turni sovrapposti|durata nulla|Elenco turni|Intervalli turno|Indicatore riposo/.test(error.message)) {
        return res.status(422).json({ error: error.message });
      }
      next(error);
    }
  });

  router.post("/compare", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    try {
      const { shiftDocumentId, payslipDocumentId } = req.body ?? {};
      const uuidPattern = /^[0-9a-f-]{36}$/i;
      if (!uuidPattern.test(shiftDocumentId ?? "") || !uuidPattern.test(payslipDocumentId ?? "") ||
          shiftDocumentId === payslipDocumentId) {
        return res.status(400).json({ error: "Indica due identificativi documento validi e distinti" });
      }
      const docs = await pool.query(
        `SELECT id, employee_id, company_id, document_type, period_year, period_month
         FROM source_documents
         WHERE id = ANY($1::uuid[]) AND owner_user_id = $2 AND status <> 'deleting'`,
        [[shiftDocumentId, payslipDocumentId], req.user.id]
      );
      if (docs.rowCount !== 2) return res.status(404).json({ error: "Uno dei documenti non è disponibile per questo account" });
      const roster = docs.rows.find(doc => doc.id === shiftDocumentId);
      const payslip = docs.rows.find(doc => doc.id === payslipDocumentId);
      if (!roster || !payslip || roster.document_type !== "shift_roster" || payslip.document_type !== "payslip") {
        return res.status(422).json({ error: "Seleziona un PDF turni e un cedolino" });
      }
      if (!roster.employee_id || roster.employee_id !== payslip.employee_id ||
          !roster.company_id || roster.company_id !== payslip.company_id ||
          roster.period_year !== payslip.period_year ||
          (roster.period_month && roster.period_month !== payslip.period_month)) {
        return res.status(422).json({ error: "Dipendente, azienda o periodo non coincidono: confronto bloccato" });
      }
      const [shiftRows, payrollRows] = await Promise.all([
        pool.query(`SELECT field_value FROM extracted_values
          WHERE document_id = $1 AND field_key = 'shift_entry'
            AND verification_status IN ('confirmed','corrected')
          ORDER BY page_number, created_at`, [roster.id]),
        pool.query(`SELECT id, field_key, field_value, verification_status FROM extracted_values
          WHERE document_id = $1 AND verification_status IN ('confirmed','corrected')
            AND field_key = ANY($2::text[])`, [payslip.id, [
              "paid_hours_total","paid_ordinary_hours","paid_overtime_hours","paid_night_hours","paid_sunday_hours","paid_holiday_hours","paid_worked_rest_hours"
            ]])
      ]);
      if (!shiftRows.rowCount) return res.status(422).json({ error: "Conferma prima le righe turno del documento" });
      const report = compareConfirmedShiftAndPayroll(shiftRows.rows.map(row => row.field_value), payrollRows.rows);
      return res.json({ rosterDocumentId: roster.id, payslipDocumentId: payslip.id, report });
    } catch (error) {
      if (/Data turno|Orario|Turni sovrapposti|durata nulla|Elenco turni|Intervalli turno|Indicatore riposo/.test(error.message)) {
        return res.status(422).json({ error: error.message });
      }
      next(error);
    }
  });

  router.delete("/:id", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    const uuidPattern = /^[0-9a-f-]{36}$/i;
    if (!uuidPattern.test(req.params.id)) {
      return res.status(400).json({ error: "Identificativo documento non valido" });
    }
    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      const found = await client.query(
        `SELECT id, storage_key, status FROM source_documents
         WHERE id = $1 AND owner_user_id = $2 FOR UPDATE`,
        [req.params.id, req.user.id]
      );
      if (!found.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Documento non trovato" });
      }
      const document = found.rows[0];
      if (document.status !== "deleting") {
        await client.query(
          "UPDATE source_documents SET status = 'deleting' WHERE id = $1 AND owner_user_id = $2",
          [document.id, req.user.id]
        );
        await client.query(
          `INSERT INTO document_deletion_jobs (document_id, storage_key, requested_by)
           VALUES ($1, $2, $3) ON CONFLICT (document_id) DO NOTHING`,
          [document.id, document.storage_key, req.user.id]
        );
        await writeAuditEvent(client, {
          actorUserId: req.user.id,
          eventType: "document.deletion_requested",
          entityType: "source_document",
          entityId: document.id,
          metadata: { status: "queued" }
        });
      }
      await client.query("COMMIT");
      return res.status(202).json({ status: "deletion_pending" });
    } catch (error) {
      await client?.query("ROLLBACK").catch(() => {});
      next(error);
    } finally {
      client?.release();
    }
  });

  router.patch("/:id/candidates/:candidateId", requireUser(pool), requireSameOrigin, async (req, res, next) => {
    try {
      const uuidPattern = /^[0-9a-f-]{36}$/i;
      if (!uuidPattern.test(req.params.id) || !uuidPattern.test(req.params.candidateId)) {
        return res.status(400).json({ error: "Identificativo non valido" });
      }
      const { verificationStatus, fieldValue } = req.body ?? {};
      if (!["confirmed", "corrected", "rejected"].includes(verificationStatus)) {
        return res.status(400).json({ error: "Esito di verifica non valido" });
      }
      if (verificationStatus === "corrected" && (fieldValue === undefined || fieldValue === null)) {
        return res.status(400).json({ error: "Inserisci il valore corretto" });
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `UPDATE extracted_values
           SET verification_status = $3,
               field_value = CASE WHEN $4::jsonb IS NULL THEN field_value WHEN field_key = ANY(ARRAY['vacation_accrued','vacation_used','vacation_residual','permits_accrued','permits_used','permits_residual','rol_accrued','rol_used','rol_residual','ex_holidays_accrued','ex_holidays_used','ex_holidays_residual','bank_hours_residual']::text[]) THEN jsonb_build_object('candidate', $4::jsonb #>> '{}', 'unit', COALESCE(field_value->>'unit', 'unknown'), 'ambiguous', false) ELSE $4::jsonb END
           WHERE id = $1 AND document_id = $2
             AND EXISTS (SELECT 1 FROM source_documents d WHERE d.id = extracted_values.document_id AND d.owner_user_id = $5)
           RETURNING id, field_key, field_value, page_number, source_excerpt, verification_status`,
          [req.params.candidateId, req.params.id, verificationStatus,
            fieldValue === undefined ? null : JSON.stringify(fieldValue), req.user.id]
        );
        if (!result.rowCount) {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "Dato da verificare non trovato" });
        }
        await writeAuditEvent(client, {
          actorUserId: req.user.id,
          eventType: "candidate.reviewed",
          entityType: "extracted_value",
          entityId: result.rows[0].id,
          metadata: { verificationStatus: result.rows[0].verification_status }
        });
        await client.query("COMMIT");
        return res.json({ candidate: result.rows[0] });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      next(error);
    }
  });

  router.post("/", requireUser(pool), requireSameOrigin, upload.single("document"), async (req, res, next) => {
    let stored;
    let client;
    try {
      if (!req.file) return res.status(400).json({ error: "Seleziona un PDF" });
      if (!validatePdf(req.file.buffer)) {
        return res.status(415).json({ error: "Formato non valido: carica un PDF" });
      }
      const { documentType, periodYear, periodMonth } = req.body;
      const employeeName = String(req.body.employeeName ?? "").trim().replace(/\s+/g, " ");
      const companyName = String(req.body.companyName ?? "").trim().replace(/\s+/g, " ");
      if (documentType !== "other" && (!employeeName || !companyName)) {
        return res.status(400).json({ error: "Per cedolini e turni inserisci dipendente e azienda per evitare associazioni errate" });
      }
      if (employeeName.length > 160 || companyName.length > 200) {
        return res.status(400).json({ error: "Nome dipendente o azienda troppo lungo" });
      }
      if (!["payslip", "shift_roster", "other"].includes(documentType)) {
        return res.status(400).json({ error: "Tipo documento non valido" });
      }
      const year = periodYear ? Number(periodYear) : null;
      const month = periodMonth ? Number(periodMonth) : null;
      if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
        return res.status(400).json({ error: "Anno non valido" });
      }
      if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) {
        return res.status(400).json({ error: "Mese non valido" });
      }
      if (documentType === "payslip" && (year === null || month === null)) {
        return res.status(400).json({ error: "Per una busta paga anno e mese sono obbligatori" });
      }
      if (documentType === "shift_roster" && year === null) {
        return res.status(400).json({ error: "Per un turno PDF indica almeno l'anno di riferimento" });
      }

      let pages = [];
      let extractionError = null;
      let aiWarning = null;
      let aiCandidates = [];
      try {
        pages = await extractPdfText(req.file.buffer);
      } catch (error) {
        extractionError = "PDF non leggibile dal motore testo; è necessaria una verifica/OCR";
      }

      const aiConsent = req.body.aiConsent === "true";
      if (aiConsent && documentType !== "other") {
        try {
          const redactText = (source, identifier) => {
            const needle = String(identifier ?? "").trim();
            if (!needle) return source;
            let output = source;
            let lower = output.toLocaleLowerCase("it");
            const target = needle.toLocaleLowerCase("it");
            let index = lower.indexOf(target);
            while (index >= 0) {
              output = output.slice(0, index) + "[IDENTIFICATIVO OSCURATO]" + output.slice(index + needle.length);
              lower = output.toLocaleLowerCase("it");
              index = lower.indexOf(target, index + "[IDENTIFICATIVO OSCURATO]".length);
            }
            return output;
          };
          const minimizedPages = pages.map(page => ({
            ...page,
            text: redactText(redactText(String(page.text ?? ""), employeeName), companyName)
          }));
          aiCandidates = await extractCandidatesWithAI(minimizedPages, { apiKey: config.openaiApiKey, model: config.openaiModel });
        } catch (error) { aiWarning = error.message; }
      }
      stored = await storePdf(req.file.buffer, config.storageDir, config.backupStorageDir);
      client = await pool.connect();
      await client.query("BEGIN");
      const status = pages.some(page => page.text.length > 0) ? "uploaded" : "review";
      let employeeId = null;
      let companyId = null;
      if (employeeName) {
        const employee = await client.query(
          `INSERT INTO employees (owner_user_id, full_name) VALUES ($1, $2)
           ON CONFLICT (owner_user_id, (lower(trim(full_name)))) DO UPDATE SET full_name = EXCLUDED.full_name
           RETURNING id`,
          [req.user.id, employeeName]
        );
        employeeId = employee.rows[0].id;
      }
      if (companyName) {
        const company = await client.query(
          `INSERT INTO companies (owner_user_id, name) VALUES ($1, $2)
           ON CONFLICT (owner_user_id, (lower(trim(name)))) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [req.user.id, companyName]
        );
        companyId = company.rows[0].id;
      }
      const result = await client.query(
        `INSERT INTO source_documents
          (owner_user_id, employee_id, company_id, document_type, period_year, period_month, original_filename, storage_key, sha256, status, extraction_error)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, employee_id, company_id, document_type, period_year, period_month, original_filename, status, created_at`,
        [req.user.id, employeeId, companyId, documentType, year, month, req.file.originalname.slice(0, 255), stored.storageKey, stored.sha256, status, extractionError]
      );
      const document = result.rows[0];
      for (const page of pages) {
        await client.query(
          `INSERT INTO document_pages
             (document_id, page_number, extracted_text, text_items, extraction_source, ocr_confidence)
           VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
          [document.id, page.pageNumber, page.text, JSON.stringify(page.items), page.source, page.ocrConfidence]
        );
      }
      const payrollCandidates = documentType === "payslip" ? findPayrollLineCandidates(pages) : [];
      const leaveCandidates = documentType === "payslip" ? findLeaveCandidates(pages) : [];
      const attendanceCandidates = documentType === "payslip" ? findAttendanceCandidates(pages) : [];
      const shiftCandidates = documentType === "shift_roster"
        ? findShiftCandidates(pages, { periodYear: year })
        : [];
      const localPayrollKeys = new Set(payrollCandidates.map(candidate => `${candidate.fieldKey}:${candidate.pageNumber}`));
      const localLeaveKeys = new Set(leaveCandidates.map(candidate => `${candidate.fieldKey}:${candidate.pageNumber}`));
      const localShiftKeys = new Set(shiftCandidates.map(candidate => JSON.stringify({
        pageNumber: candidate.pageNumber,
        date: candidate.value.date,
        shifts: candidate.value.shifts.map(({ start, end }) => ({ start, end })),
        restDay: candidate.value.restDay === true
      })));
      const attendancePageNumbers = new Set(attendanceCandidates.map(candidate => candidate.pageNumber));
      const applicableAiCandidates = aiCandidates.filter(candidate => {
        if (documentType === "payslip") {
          // The first Securpol page is a presence summary (HH,MM with explicit hm),
          // not the payroll statistics table whose quantities are decimal hours.
          if (attendancePageNumbers.has(candidate.pageNumber) &&
              ["paid_ordinary_hours", "paid_overtime_hours"].includes(candidate.fieldKey)) return false;
          return candidate.fieldKey !== "shift_entry" &&
            !localPayrollKeys.has(`${candidate.fieldKey}:${candidate.pageNumber}`) &&
            !localLeaveKeys.has(`${candidate.fieldKey}:${candidate.pageNumber}`);
        }
        if (documentType === "shift_roster" && candidate.fieldKey === "shift_entry") {
          const key = JSON.stringify({
            pageNumber: candidate.pageNumber,
            date: candidate.candidateValue.date,
            shifts: candidate.candidateValue.shifts.map(({ start, end }) => ({ start, end })),
            restDay: candidate.candidateValue.restDay === true
          });
          return !localShiftKeys.has(key);
        }
        return false;
      });
      for (const candidate of payrollCandidates) {
        await client.query(
          `INSERT INTO extracted_values
             (document_id, field_key, field_value, page_number, source_excerpt, confidence, verification_status)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, 'pending')`,
          [
            document.id,
            candidate.fieldKey,
            JSON.stringify({
              candidate: candidate.candidateValue,
              alternatives: candidate.alternatives,
              ambiguous: candidate.ambiguous,
              extractionSource: candidate.extractionSource
            }),
            candidate.pageNumber,
            candidate.sourceExcerpt,
            candidate.ocrConfidence
          ]
        );
      }
      for (const candidate of attendanceCandidates) {
        await client.query(
          `INSERT INTO extracted_values
             (document_id, field_key, field_value, page_number, source_excerpt, confidence, verification_status)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, 'pending')`,
          [document.id, candidate.fieldKey, JSON.stringify({ ...candidate.candidateValue, ambiguous: candidate.ambiguous, extractionSource: candidate.extractionSource }),
            candidate.pageNumber, candidate.sourceExcerpt, candidate.ocrConfidence]
        );
      }
      for (const candidate of leaveCandidates) {
        await client.query(
          `INSERT INTO extracted_values
             (document_id, field_key, field_value, page_number, source_excerpt, confidence, verification_status)
           VALUES ($1, $2, $3::jsonb, $4, $5, $6, 'pending')`,
          [
            document.id,
            candidate.fieldKey,
            JSON.stringify({
              candidate: candidate.candidateValue,
              alternatives: candidate.alternatives,
              ambiguous: candidate.ambiguous,
              unit: candidate.unit,
              extractionSource: candidate.extractionSource
            }),
            candidate.pageNumber,
            candidate.sourceExcerpt,
            candidate.ocrConfidence
          ]
        );
      }
      for (const candidate of applicableAiCandidates) {
        const value = candidate.fieldKey === "shift_entry" ? candidate.candidateValue : {
          candidate: candidate.candidateValue, alternatives: [], ambiguous: false,
          extractionSource: candidate.extractionSource,
          ...(candidate.unit ? { unit: candidate.unit } : {})
        };
        await client.query(
          `INSERT INTO extracted_values (document_id, field_key, field_value, page_number, source_excerpt, confidence, verification_status)
           VALUES ($1, $2, $3::jsonb, $4, $5, NULL, 'pending')`,
          [document.id, candidate.fieldKey, JSON.stringify(value), candidate.pageNumber, candidate.sourceExcerpt]
        );
      }
      for (const candidate of shiftCandidates) {
        await client.query(
          `INSERT INTO extracted_values
             (document_id, field_key, field_value, page_number, source_excerpt, confidence, verification_status)
           VALUES ($1, 'shift_entry', $2::jsonb, $3, $4, $5, 'pending')`,
          [
            document.id,
            JSON.stringify({ ...candidate.value, ambiguous: candidate.ambiguous, extractionSource: candidate.extractionSource }),
            candidate.pageNumber,
            candidate.sourceExcerpt,
            candidate.ocrConfidence
          ]
        );
      }
      await writeAuditEvent(client, {
        actorUserId: req.user.id,
        eventType: "document.uploaded",
        entityType: "source_document",
        entityId: document.id,
        metadata: { documentType, periodYear: year, periodMonth: month }
      });
      await client.query("COMMIT");
      return res.status(201).json({
        document,
        candidates: [
          ...payrollCandidates.map(candidate => ({
            fieldKey: candidate.fieldKey,
            pageNumber: candidate.pageNumber,
            value: candidate.candidateValue,
            alternatives: candidate.alternatives,
            ambiguous: candidate.ambiguous,
            sourceExcerpt: candidate.sourceExcerpt,
            extractionSource: candidate.extractionSource
          })),
          ...leaveCandidates.map(candidate => ({
            fieldKey: candidate.fieldKey,
            pageNumber: candidate.pageNumber,
            value: candidate.candidateValue,
            alternatives: candidate.alternatives,
            unit: candidate.unit,
            ambiguous: candidate.ambiguous,
            sourceExcerpt: candidate.sourceExcerpt,
            extractionSource: candidate.extractionSource
          })),
          ...attendanceCandidates.map(candidate => ({
            fieldKey: candidate.fieldKey, pageNumber: candidate.pageNumber, value: candidate.candidateValue,
            ambiguous: candidate.ambiguous, sourceExcerpt: candidate.sourceExcerpt,
            extractionSource: candidate.extractionSource
          })),
          ...applicableAiCandidates.map(candidate => ({ fieldKey: candidate.fieldKey, pageNumber: candidate.pageNumber, value: candidate.candidateValue, unit: candidate.unit, ambiguous: false, sourceExcerpt: candidate.sourceExcerpt, extractionSource: candidate.extractionSource })),
          ...shiftCandidates.map(candidate => ({
            fieldKey: "shift_entry",
            pageNumber: candidate.pageNumber,
            value: candidate.value,
            ambiguous: candidate.ambiguous,
            sourceExcerpt: candidate.sourceExcerpt,
            extractionSource: candidate.extractionSource
          }))
        ],
        extraction: {
          method: pages.some(page => String(page.source ?? "").includes("ocr")) ? "pdfjs+ocr" : "pdfjs-text",
          pagesRead: pages.length,
          pagesWithText: pages.filter(page => page.text.length > 0).length,
          needsOcr: pages.length === 0 || pages.some(page => !page.text.length || (page.ocrError && page.text.length < 20)),
          ocrPages: pages.filter(page => String(page.source ?? "").includes("ocr")).map(page => page.pageNumber),
          payrollCandidates: payrollCandidates.length,
          leaveCandidates: leaveCandidates.length,
          attendanceCandidates: attendanceCandidates.length,
          shiftCandidates: shiftCandidates.length,
          aiRequested: aiConsent,
          aiCandidates: applicableAiCandidates.length,
          warning: [extractionError, pages.find(page => page.ocrError)?.ocrError, aiWarning].filter(Boolean).join(" · ") || null
        }
      });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => {});
      if (stored) await stored.remove();
      next(error);
    } finally {
      client?.release();
    }
  });

  return router;
}
