CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_normalized_name
  ON employees (lower(trim(full_name)));
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_normalized_name
  ON companies (lower(trim(name)));

CREATE TABLE IF NOT EXISTS source_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES employees(id),
  company_id UUID REFERENCES companies(id),
  document_type TEXT NOT NULL CHECK (document_type IN ('payslip', 'shift_roster', 'other')),
  period_year INTEGER CHECK (period_year IS NULL OR period_year BETWEEN 2000 AND 2100),
  period_month INTEGER CHECK (period_month IS NULL OR period_month BETWEEN 1 AND 12),
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'processing', 'review', 'confirmed', 'rejected')),
  extraction_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  extracted_text TEXT NOT NULL DEFAULT '',
  text_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  extraction_source TEXT NOT NULL DEFAULT 'pdf-text',
  ocr_confidence NUMERIC(5,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, page_number)
);

CREATE TABLE IF NOT EXISTS extracted_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  field_value JSONB,
  page_number INTEGER,
  source_excerpt TEXT,
  confidence NUMERIC(5,4),
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'confirmed', 'corrected', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_employee_period
  ON source_documents(employee_id, period_year, period_month);
CREATE INDEX IF NOT EXISTS idx_document_pages_document
  ON document_pages(document_id);
CREATE INDEX IF NOT EXISTS idx_extracted_values_document
  ON extracted_values(document_id);
