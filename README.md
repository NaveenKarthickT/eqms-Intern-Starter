# eQMS Portal (Assignments A & B)

Full-stack Electronic Quality Management System implementing **Assignment A (Document Control & CAPA)** and **Assignment B (Risk Register)** with role-based access control, server-side workflow state machines, 21 CFR Part 11 password re-authentication for electronic signatures, and an immutable audit trail.

**Stack:** React (Vite) · Node.js + Express · PostgreSQL 16 · Docker Compose · Jest + Supertest

---

## Run it

You need Docker Desktop (or Docker + Compose).

```bash
docker compose up --build
```

- **App:** http://localhost:5173
- **API:** http://localhost:4000/api/health

On every start, the API container runs `npm run setup` (`migrate` + `seed` + `seed:sample`), which is idempotent and safe to repeat across restarts without duplicating records. Code changes reload automatically.

Run the full test suite (auth + Document Control + CAPA + Risk Register):

```bash
docker compose exec api npm test
```

<details>
<summary>Running without Docker</summary>

Start PostgreSQL 16 yourself and create a database `eqms` owned by user `eqms` (password `eqms`). Then:

```bash
cd api && cp .env.example .env && npm install && npm run setup && npm run dev
cd web && npm install && npm run dev
```
</details>

---

## Seed users

Every seed user's password is `Password@123`.

| Email | Role | Track / Assignment |
| --- | --- | --- |
| `admin@eqms.local` | `admin` | Both A and B |
| `author@eqms.local` | `author` | A (Document Control & CAPA) |
| `author2@eqms.local` | `author` | A (second author for testing ownership) |
| `approver@eqms.local` | `approver` | A (Document approval e-sign) |
| `qm@eqms.local` | `quality_manager` | A (CAPA investigation & closure e-sign) |
| `engineer@eqms.local` | `risk_engineer` | B (Risk Register) |
| `reviewer@eqms.local` | `reviewer` | B (Control verification & hazard closure e-sign) |
| `viewer@eqms.local` | `viewer` | B (Read-only) |

---

## Data Model & Relationships

Defined across migrations `001_users.sql` through `007_audit_logs_device.sql` (`001_users.sql` is untouched):

| Table | Migration | Purpose & Key Columns | Relationships & Constraints |
| --- | --- | --- | --- |
| `users` | `001_users.sql` | User accounts (`id`, `name`, `email`, `password_hash`, `role`) | Unique `email`; `role` checked against 7 roles |
| `documents` | `002_documents.sql` | Controlled document headers (`number`, `title`, `type`) | `created_by → users(id)`; `type IN ('SOP', 'Form')`; unique `number` |
| `document_revisions` | `002_documents.sql` | Versioned revisions (`revision`, `status`, `summary`, `reason_for_change`, `effective_date`, `approved_at`) | `document_id → documents(id)`, `owner_id → users(id)`, `approved_by → users(id)`; unique `(document_id, revision)`; partial unique index enforces at most one `Effective` revision per document |
| `capas` | `003_capas.sql` | Corrective & Preventive Actions (`number`, `source`, `title`, `description`, `due_date`, `status`, `root_cause`, `action`, `closed_at`) | `owner_id`, `raised_by`, `closed_by → users(id)`; `CHECK` enforces non-empty `root_cause` for `'Root cause found'` and both `root_cause` + `action` for `'Closed'` |
| `devices` | `005_risk_register.sql` | Medical device profiles (`code`, `name`, `intended_use`, `device_class`) | `created_by → users(id)`; unique `code` (`DEV-01`) |
| `risk_matrix_cells` | `005_risk_register.sql` | Fixed 5×5 risk matrix lookup (`severity`, `probability`, `level`) | Composite PK `(severity, probability)` (`1..5`); `level IN ('A', 'N')` |
| `hazards` | `005_risk_register.sql` | Device hazards (`code`, `category`, `hazard`, `sequence_of_events`, `hazardous_situation`, `harm`, initial & residual scores, `status`, `closed_at`) | `device_id → devices(id)`, `owner_id` & `closed_by → users(id)`; scores checked `1..5`; residual pair must both be set or both null |
| `risk_controls` | `005_risk_register.sql` | Mitigation controls & verification (`description`, `type`, `verification_test_id`, `result`, `verified_at`) | `hazard_id → hazards(id)`, `verified_by → users(id)`; unique `(hazard_id, verification_test_id)` |
| `audit_logs` | `004_audit_logs.sql`, `006_audit_logs_track_b.sql`, `007_audit_logs_device.sql` | Append-only audit trail (`entity_type`, `entity_id`, `action`, `from_status`, `to_status`, `e_signed`, `comment`) | `actor_id → users(id)`; `entity_type IN ('document_revision', 'capa', 'hazard', 'risk_control', 'device')` |

---

## API Endpoints

All endpoints (except `/api/health` and `/api/auth/login`) enforce `requireAuth`, `requireRole(...)`, parameterized PostgreSQL queries (`$1, $2`), and `db.transaction(...)` for multi-table/audit mutations.

### Core & Auth
| Method & Path | Allowed Roles | Behavior |
| --- | --- | --- |
| `GET /api/health` | Public | Database connectivity check (`{ ok: true }`) |
| `POST /api/auth/login` | Public | Issues 8h JWT after `bcrypt` password verification |
| `GET /api/auth/me` | Any authenticated | Returns current `{ user }` |
| `GET /api/users` | Any authenticated | Lists users (`id`, `name`, `email`, `role`) |
| `GET /api/audit-logs` | Any authenticated (track-scoped) | Recent immutable audit feed scoped to the caller's track |

### Track A — Document Control (`/api/documents`)
| Method & Path | Allowed Roles | Behavior & Guardrails |
| --- | --- | --- |
| `GET /api/documents` | `author`, `approver`, `quality_manager`, `admin` | Filter (`status`, `type`, `search`), allow-listed `sort`/`order`/`limit`/`offset` (`403` for Track B) |
| `GET /api/documents/:id` | `author`, `approver`, `quality_manager`, `admin` | Document header, all revisions, and `audit_logs` (`404` if missing) |
| `POST /api/documents` | `author`, `quality_manager`, `admin` | Creates document + Rev 1 in `Draft` |
| `POST /api/documents/:id/revisions` | `author`, `quality_manager`, `admin` | Creates next `Draft` revision; returns `409` if a `Draft` or `In review` revision exists |
| `PATCH /api/documents/revisions/:revId` | `author` (own draft), `quality_manager`, `admin` | Edits `Draft` fields; `409` if not `Draft`, `403` on another author's draft |
| `POST /api/documents/revisions/:revId/submit` | `author` (own draft), `quality_manager`, `admin` | Transitions `Draft` → `In review` |
| `POST /api/documents/revisions/:revId/reject` | `approver`, `admin` | Returns `In review` → `Draft` with required review `comment` |
| `POST /api/documents/revisions/:revId/approve` | `approver`, `admin` (`owner_id !== user.id`) | Requires `verifyPassword` e-signature; rejects self-approval (`403`, e.g. `SOP-004`); atomically marks prior `Effective` revision `Obsolete` |
| `POST /api/documents/revisions/:revId/obsolete` | `approver`, `quality_manager`, `admin` | Marks an `Effective` revision `Obsolete` |

### Track A — CAPA Management (`/api/capas`)
| Method & Path | Allowed Roles | Behavior & Guardrails |
| --- | --- | --- |
| `GET /api/capas` | `author`, `approver`, `quality_manager`, `admin` | Filter (`status`, `source`, `search`), allow-listed `sort`/`order`/`limit`/`offset` |
| `GET /api/capas/:id` | `author`, `approver`, `quality_manager`, `admin` | CAPA detail + `audit_logs` |
| `POST /api/capas` | `author`, `approver`, `quality_manager`, `admin` | Logs a new `Open` CAPA |
| `PATCH /api/capas/:id` | `quality_manager`, `admin` | Records `root_cause` (auto-advances `Open` → `Root cause found`) and `action`; `409` if `Closed` |
| `POST /api/capas/:id/close` | `quality_manager`, `admin` | Requires `verifyPassword` e-signature and non-empty `root_cause` + `action` (refuses `CAPA-002` with `400`) |

### Track B — Risk Register (`/api/risks`)
| Method & Path | Allowed Roles | Behavior & Guardrails |
| --- | --- | --- |
| `GET /api/risks/device` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Primary active device (`DEV-01`); `403` for Track A roles |
| `GET /api/risks/devices` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Lists all registered devices with hazard counts |
| `POST /api/risks/devices` | `admin` | Registers a new medical device (`409` on duplicate `code`, `403` for non-admin) |
| `GET /api/risks/matrix` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Fixed 5×5 severity/probability scales and matrix |
| `POST /api/risks/score` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Server-side matrix lookup; rejects inputs outside `1–5` with `400` |
| `GET /api/risks/hazards` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Filter (`device_id`, `status`, `category`, `risk_level`, `mitigation_state`, `search`), sort & paginate |
| `GET /api/risks/hazards/:id` | `risk_engineer`, `reviewer`, `viewer`, `admin` | Hazard detail, controls, computed `closure_eligibility`, and `audit_logs` |
| `POST /api/risks/hazards` | `risk_engineer`, `admin` | Creates hazard with server-computed initial risk (`403` for `viewer`/`reviewer`) |
| `PATCH /api/risks/hazards/:id` | `risk_engineer`, `admin` | Updates hazard details and residual `S × P`; `409` if `Closed` |
| `POST /api/risks/hazards/:id/controls` | `risk_engineer`, `admin` | Adds `design` / `protective` / `information` control |
| `PATCH /api/risks/controls/:controlId` | `risk_engineer`, `reviewer`, `admin` | Updates control verification (`Pass`/`Fail`/pending); `reviewer` restricted to `result` |
| `POST /api/risks/hazards/:id/submit` | `risk_engineer`, `admin` | Transitions `Open` → `In review` |
| `POST /api/risks/hazards/:id/close` | `reviewer`, `admin` | Requires `verifyPassword` e-signature; `409` if any control is not `Pass` (`RSK-02`, `RSK-03`) or residual risk is `Not acceptable` (`RSK-04`) |

---

## Known Gaps & Limitations

- **CAPA effectiveness check:** `SOP-002` text mentions an effectiveness check, while `sample-data/assignment-a/capas.json` has no `effectiveness_check` field (`CAPA-003` is `Closed` with `root_cause` and `action`). CAPA closure requires `root_cause`, `action`, and e-signature rather than a separate effectiveness column.
- **Cross-module record links:** There is no join table linking CAPAs to controlled documents or hazards, as none of the `sample-data/` JSON fixtures include cross-entity foreign keys.
- **File attachments:** Controlled documents and verification tests store summaries and test IDs (`TC-01`, etc.) rather than uploaded binary PDF/test files.
- **Fixed risk matrix & strict track isolation:** The 5×5 risk matrix is fixed from `risk-matrix.json` (read-only), and Track A / Track B endpoints reject cross-track roles (including `viewer` on Track A) with `403 Forbidden`; only `admin` accesses both tracks.

---

## Production deployment

1. Copy `.env.prod.example` to `.env.prod` and set strong values for `POSTGRES_PASSWORD` and `JWT_SECRET` (set `RUN_SEED=true` only for staging/demo deployments).
2. Build and start the production stack (PostgreSQL 16 + API + Nginx serving `web/dist` and proxying `/api`):

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

3. Verify `/api/health` returns `{"ok":true}` and `/` returns HTTP `200`. For managed PaaS deployments (e.g., Render), set `DATABASE_SSL=true`, `CORS_ORIGIN`, and `VITE_API_BASE` at web build time.
