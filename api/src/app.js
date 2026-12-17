const express = require('express');
const cors = require('cors');
const db = require('./db');
const { router: authRouter, requireAuth, requireRole } = require('./auth');
const { ROLES } = require('./roles');

const app = express();
const corsOrigin = process.env.CORS_ORIGIN;
app.use(
  cors(
    corsOrigin
      ? { origin: corsOrigin.split(',').map((s) => s.trim()).filter(Boolean) }
      : undefined
  )
);
app.use(express.json());

app.get('/api/health', async (req, res) => {
  await db.query('SELECT 1');
  res.json({ ok: true });
});

app.use('/api/auth', authRouter);

// List of users — handy for "owner" / "assignee" dropdowns.
app.get('/api/users', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT id, name, email, role FROM users ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Example of a role-protected route. Copy this pattern, then delete it.
app.get(
  '/api/example/approver-only',
  requireAuth,
  requireRole(ROLES.APPROVER, ROLES.ADMIN),
  (req, res) => res.json({ message: `Hello ${req.user.name}, you can approve things.` })
);

// ---------------------------------------------------------------------------
// Module routers
// ---------------------------------------------------------------------------
app.use('/api/documents', require('./routes/documents'));
app.use('/api/capas', require('./routes/capas'));
app.use('/api/risks', require('./routes/risks'));
app.use('/api/audit-logs', require('./routes/audit'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// One place for unexpected errors: logs the detail, returns a safe message.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.expose ? err.message : 'Something went wrong' });
});

module.exports = app;
