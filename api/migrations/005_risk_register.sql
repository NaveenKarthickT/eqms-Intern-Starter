-- Risk Register tables for Assignment B.
-- Derived from sample-data/assignment-b/device.json, risk-matrix.json, and hazards.json.

CREATE TABLE devices (
  id           SERIAL PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  intended_use TEXT NOT NULL,
  device_class TEXT NOT NULL,
  created_by   INTEGER REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE risk_matrix_cells (
  severity    INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  probability INTEGER NOT NULL CHECK (probability BETWEEN 1 AND 5),
  level       TEXT NOT NULL CHECK (level IN ('A', 'N')),
  PRIMARY KEY (severity, probability)
);

CREATE TABLE hazards (
  id                   SERIAL PRIMARY KEY,
  code                 TEXT NOT NULL UNIQUE,
  device_id            INTEGER NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  category             TEXT NOT NULL,
  hazard               TEXT NOT NULL,
  sequence_of_events   TEXT NOT NULL,
  hazardous_situation  TEXT NOT NULL,
  harm                 TEXT NOT NULL,
  initial_severity     INTEGER NOT NULL CHECK (initial_severity BETWEEN 1 AND 5),
  initial_probability  INTEGER NOT NULL CHECK (initial_probability BETWEEN 1 AND 5),
  residual_severity    INTEGER CHECK (residual_severity BETWEEN 1 AND 5),
  residual_probability INTEGER CHECK (residual_probability BETWEEN 1 AND 5),
  status               TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In review', 'Closed')),
  owner_id             INTEGER REFERENCES users(id),
  closed_by            INTEGER REFERENCES users(id),
  closed_at            TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (residual_severity IS NULL AND residual_probability IS NULL)
    OR (residual_severity IS NOT NULL AND residual_probability IS NOT NULL)
  )
);

CREATE INDEX idx_hazards_device_status ON hazards (device_id, status);

CREATE TABLE risk_controls (
  id                   SERIAL PRIMARY KEY,
  hazard_id            INTEGER NOT NULL REFERENCES hazards(id) ON DELETE RESTRICT,
  description          TEXT NOT NULL,
  type                 TEXT NOT NULL CHECK (type IN ('design', 'protective', 'information')),
  verification_test_id TEXT NOT NULL,
  result               TEXT CHECK (result IN ('Pass', 'Fail')),
  verified_by          INTEGER REFERENCES users(id),
  verified_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hazard_id, verification_test_id)
);

CREATE INDEX idx_risk_controls_hazard_result ON risk_controls (hazard_id, result);
