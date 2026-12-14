// Every role used by either assignment. Assignment A uses the first three,
// Assignment B the next three. "admin" exists for both.
const ROLES = {
  ADMIN: 'admin',
  // Assignment A: Document Control and CAPA
  AUTHOR: 'author',
  APPROVER: 'approver',
  QUALITY_MANAGER: 'quality_manager',
  // Assignment B: Risk Register
  RISK_ENGINEER: 'risk_engineer',
  REVIEWER: 'reviewer',
  VIEWER: 'viewer',
};

module.exports = { ROLES, ALL_ROLES: Object.values(ROLES) };
