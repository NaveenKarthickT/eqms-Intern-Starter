-- Append-only regulatory audit trail for Assignment A workflows.

CREATE TABLE audit_logs (
  id          SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('document_revision', 'capa')),
  entity_id   INTEGER NOT NULL,
  action      TEXT NOT NULL,
  actor_id    INTEGER NOT NULL REFERENCES users(id),
  from_status TEXT,
  to_status   TEXT,
  e_signed    BOOLEAN NOT NULL DEFAULT false,
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_entity
  ON audit_logs (entity_type, entity_id, created_at);
