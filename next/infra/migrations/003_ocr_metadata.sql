ALTER TABLE document_pages
  ADD COLUMN IF NOT EXISTS extraction_source TEXT NOT NULL DEFAULT 'pdf-text',
  ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,4);
