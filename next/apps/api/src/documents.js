import { Router } from "express";
import multer from "multer";
import { requireApiToken } from "./security.js";
import { storePdf, validatePdf } from "./document-storage.js";
import { extractPdfText } from "./pdf-extractor.js";
import { findPayrollLineCandidates } from "./payroll-line-candidates.js";
import { findShiftCandidates } from "./shift-candidates.js";

export function createDocumentsRouter({ pool, config }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 1 }
  });

  router.get("/:id", requireApiToken(config.apiToken), async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
        return res.status(400).json({ error: "Identificativo documento non valido" });
      }
      const documentResult = await pool.query(
        `SELECT id, document_type, period_year, period_month, original_filename, status,
                extraction_error, created_at
         FROM source_documents WHERE id = $1`,
        [req.params.id]
      );
      if (!documentResult.rowCount) return res.status(404).json({ error: "Documento non trovato" });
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
        document: documentResult.rows[0],
        pages: pagesResult.rows,
        candidates: valuesResult.rows
      });
    } catch (error) {
      next(error);
    }
  });


  router.patch("/:id/candidates/:candidateId", requireApiToken(config.apiToken), async (req, res, next) => {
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
      const result = await pool.query(
        `UPDATE extracted_values
         SET verification_status = $3,
             field_value = CASE WHEN $4::jsonb IS NULL THEN field_value ELSE $4::jsonb END
         WHERE id = $1 AND document_id = $2
         RETURNING id, field_key, field_value, page_number, source_excerpt, verification_status`,
        [req.params.candidateId, req.params.id, verificationStatus,
          fieldValue === undefined ? null : JSON.stringify(fieldValue)]
      );
      if (!result.rowCount) return res.status(404).json({ error: "Dato da verificare non trovato" });
      return res.json({ candidate: result.rows[0] });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", requireApiToken(config.apiToken), upload.single("document"), async (req, res, next) => {
    let stored;
    let client;
    try {
      if (!req.file) return res.status(400).json({ error: "Seleziona un PDF" });
      if (!validatePdf(req.file.buffer)) {
        return res.status(415).json({ error: "Formato non valido: carica un PDF" });
      }
      const { documentType, periodYear, periodMonth } = req.body;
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

      let pages = [];
      let extractionError = null;
      try {
        pages = await extractPdfText(req.file.buffer);
      } catch (error) {
        extractionError = "PDF non leggibile dal motore testo; è necessaria una verifica/OCR";
      }

      stored = await storePdf(req.file.buffer, config.storageDir);
      client = await pool.connect();
      await client.query("BEGIN");
      const status = pages.some(page => page.text.length > 0) ? "uploaded" : "review";
      const result = await client.query(
        `INSERT INTO source_documents
          (document_type, period_year, period_month, original_filename, storage_key, sha256, status, extraction_error)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, document_type, period_year, period_month, original_filename, status, created_at`,
        [documentType, year, month, req.file.originalname.slice(0, 255), stored.storageKey, stored.sha256, status, extractionError]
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
      const shiftCandidates = documentType === "shift_roster"
        ? findShiftCandidates(pages, { periodYear: year })
        : [];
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
      await client.query("COMMIT");
      return res.status(201).json({
        document,
        extraction: {
          method: pages.some(page => page.source === "ocr") ? "pdfjs+ocr" : "pdfjs-text",
          pagesRead: pages.length,
          pagesWithText: pages.filter(page => page.text.length > 0).length,
          needsOcr: pages.length === 0 || pages.some(page => !page.text.length),
          ocrPages: pages.filter(page => page.source === "ocr").map(page => page.pageNumber),
          payrollCandidates: payrollCandidates.length,
          shiftCandidates: shiftCandidates.length,
          warning: extractionError || pages.find(page => page.ocrError)?.ocrError || null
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
