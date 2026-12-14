-- Users and roles. Shared by both assignments.
-- Add your own tables in new files: 002_documents.sql, 003_capas.sql, ...
-- Files run once each, in name order. Never edit a file that has already run;
-- add a new one instead.

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN (
                  'admin',
                  'author', 'approver', 'quality_manager',
                  'risk_engineer', 'reviewer', 'viewer')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
