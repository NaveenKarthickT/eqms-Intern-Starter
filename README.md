# eQMS Intern Starter

Starter project for the one-week full-stack intern assignments
(A: Document Control and CAPA, B: Risk Register). Login, roles, the database and
Docker already work, so your week goes into building the module itself.

**Stack:** React (Vite) · Node.js + Express · PostgreSQL 16 · Docker Compose · Jest + Supertest

## Run it

You need Docker Desktop (or Docker + Compose).

```bash
docker compose up --build
```

- App: http://localhost:5173
- API: http://localhost:4000/api/health

The API container runs migrations and creates the seed users on every start (safe to repeat).
Code changes reload automatically.

Run the tests:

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

## Seed users

Every user's password is `Password@123`.

| Email | Role | Assignment |
| --- | --- | --- |
| admin@eqms.local | admin | both |
| author@eqms.local | author | A |
| author2@eqms.local | author | A (a second author for testing) |
| approver@eqms.local | approver | A |
| qm@eqms.local | quality_manager | A |
| engineer@eqms.local | risk_engineer | B |
| reviewer@eqms.local | reviewer | B |
| viewer@eqms.local | viewer | B |

## What's already built

| Where | What it gives you |
| --- | --- |
| `api/src/auth.js` | `POST /api/auth/login`, `GET /api/auth/me`, and three helpers: `requireAuth`, `requireRole(...roles)`, `verifyPassword(userId, password)` (use this for e-signatures) |
| `api/src/db.js` | `db.query(sql, params)` and `db.transaction(fn)` for changes that must succeed or fail together |
| `api/src/app.js` | Where you mount your routers; an example role-protected route; one error handler |
| `api/migrations/` | `001_users.sql`. Add `002_...sql`, `003_...sql` for your tables; `npm run migrate` runs new ones |
| `api/tests/auth.test.js` | 5 example tests showing how to log in and call the API in a test |
| `web/src/api.js` | `api.get/post/put/patch/del` with the login token added for you |
| `web/src/auth.jsx` | `useAuth()` (current user, login, logout) and `<RequireAuth roles={[...]}>` for pages |
| `sample-data/` | Realistic data for both assignments; see its README |

## Where to start

1. Read the assignment brief and the domain primer.
2. Design your tables and list your API endpoints (Checkpoint 1, Monday).
3. Add a migration, a router in `api/src/routes/`, and a page in `web/src/pages/`.
4. Write a seed script that loads `sample-data/` into your tables.

## Rules worth remembering

- **Check permissions and status rules in the API.** Hiding a button in React is not security:
  anyone can call the API directly.
- **Always pass values as query parameters** (`$1`, `$2`), never by joining strings into SQL.
- **Never edit a migration that has already run.** Add a new one.
- Commit at least once a day with a message that says what changed.

## Production deployment

1. Copy `.env.prod.example` to `.env.prod` and set strong values for `POSTGRES_PASSWORD` and `JWT_SECRET` (set `RUN_SEED=true` only for staging/demo deployments).
2. Build and start the production stack (PostgreSQL 16 + API + Nginx serving `web/dist` and proxying `/api`):

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

3. Verify `/api/health` returns `{"ok":true}` and `/` returns HTTP `200`. For managed PaaS deployments, set `DATABASE_SSL=true`, `CORS_ORIGIN`, and optionally `VITE_API_BASE` at web build time.
