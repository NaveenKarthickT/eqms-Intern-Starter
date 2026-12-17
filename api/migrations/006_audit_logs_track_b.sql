-- Extend audit_logs entity_type constraint to support Assignment B entities.

ALTER TABLE audit_logs
  DROP CONSTRAINT audit_logs_entity_type_check;

ALTER TABLE audit_logs
  ADD CONSTRAINT audit_logs_entity_type_check
  CHECK (entity_type IN ('document_revision', 'capa', 'hazard', 'risk_control'));
