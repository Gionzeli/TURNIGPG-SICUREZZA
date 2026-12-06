-- Durable deletion queue: DB rows become inaccessible immediately; private files are removed by a retryable worker.
ALTER TABLE source_documents
  DROP CONSTRAINT IF EXISTS source_documents_status_check;
ALTER TABLE source_documents
  ADD CONSTRAINT source_documents_status_check
  CHECK (status IN ('uploaded', 'processing', 'review', 'confirmed', 'rejected', 'deleting'));

CREATE TABLE IF NOT EXISTS document_deletion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL UNIQUE,
  storage_key TEXT NOT NULL,
  requested_by UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_deletion_jobs_created
  ON document_deletion_jobs (created_at);

ALTER TABLE audit_events
  DROP CONSTRAINT IF EXISTS audit_events_event_type_check;
ALTER TABLE audit_events
  ADD CONSTRAINT audit_events_event_type_check
  CHECK (event_type IN (
    'document.uploaded',
    'candidate.reviewed',
    'auth.sessions_revoked',
    'document.deletion_requested'
  ));
