-- CAPA (Corrective and Preventive Action) table for Assignment A.
-- Derived from sample-data/assignment-a/capas.json.

CREATE TABLE capas (
  id          SERIAL PRIMARY KEY,
  number      TEXT NOT NULL UNIQUE,
  source      TEXT NOT NULL CHECK (source IN ('Complaint', 'Internal audit', 'Internal')),
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  raised_by   INTEGER NOT NULL REFERENCES users(id),
  raised_on   DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date    DATE NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('Open', 'Root cause found', 'Closed')),
  root_cause  TEXT,
  action      TEXT,
  closed_by   INTEGER REFERENCES users(id),
  closed_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    status <> 'Root cause found'
    OR (root_cause IS NOT NULL AND length(btrim(root_cause)) > 0)
  ),
  CHECK (
    status <> 'Closed'
    OR (
      root_cause IS NOT NULL AND length(btrim(root_cause)) > 0
      AND action IS NOT NULL AND length(btrim(action)) > 0
    )
  )
);

CREATE INDEX idx_capas_status ON capas (status);
