-- Minimal security audit trail. Do not store payroll values, excerpts, passwords or session tokens.
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'document.uploaded',
    'candidate.reviewed',
    'auth.sessions_revoked'
  )),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('source_document', 'extracted_value', 'app_user')),
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_actor_created
  ON audit_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity_created
  ON audit_events (entity_type, entity_id, created_at DESC);
