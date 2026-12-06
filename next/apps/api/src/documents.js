import { Router } from "express";
import multer from "multer";
import { requireApiToken } from "./security.js";
import { storePdf, validatePdf } from "./document-storage.js";

export function createDocumentsRouter({ pool, config }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 1 }
  });

  router.post("/", requireApiToken(config.apiToken), upload.single("document"), async (req, res, next) => {
    let stored;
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

      stored = await storePdf(req.file.buffer, config.storageDir);
      const result = await pool.query(
        `INSERT INTO source_documents
          (document_type, period_year, period_month, original_filename, storage_key, sha256)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, document_type, period_year, period_month, original_filename, status, created_at`,
        [documentType, year, month, req.file.originalname.slice(0, 255), stored.storageKey, stored.sha256]
      );
      return res.status(201).json({ document: result.rows[0] });
    } catch (error) {
      if (stored) await stored.remove();
      next(error);
    }
  });

  return router;
}
