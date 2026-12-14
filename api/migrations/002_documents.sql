-- Document Control tables for Assignment A.
-- Derived from sample-data/assignment-a/documents.json.

CREATE TABLE documents (
  id         SERIAL PRIMARY KEY,
  number     TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('SOP', 'Form')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_revisions (
  id                SERIAL PRIMARY KEY,
  document_id       INTEGER NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  revision          INTEGER NOT NULL CHECK (revision >= 1),
  status            TEXT NOT NULL CHECK (status IN ('Draft', 'In review', 'Effective', 'Obsolete')),
  owner_id          INTEGER NOT NULL REFERENCES users(id),
  reason_for_change TEXT NOT NULL,
  summary           TEXT NOT NULL,
  effective_date    DATE,
  approved_by       INTEGER REFERENCES users(id),
  approved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, revision),
  CHECK (
    status <> 'Effective'
    OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND effective_date IS NOT NULL)
  )
);

-- At most one Effective revision may exist per controlled document.
CREATE UNIQUE INDEX uniq_effective_revision_per_doc
  ON document_revisions (document_id)
  WHERE status = 'Effective';

CREATE INDEX idx_document_revisions_doc_status
  ON document_revisions (document_id, status);
