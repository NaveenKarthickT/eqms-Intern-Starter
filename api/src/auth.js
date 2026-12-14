const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const TOKEN_TTL = '8h';

function signToken(user) {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

// Middleware: rejects the request with 401 unless it carries a valid token.
// On success, req.user = { id, name, email, role }.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
}

// Middleware: rejects with 403 unless the logged-in user has one of the given roles.
// Use AFTER requireAuth.  Example: router.post('/x', requireAuth, requireRole('approver'), handler)
function requireRole(...allowed) {
  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res
        .status(403)
        .json({ error: `This action needs one of these roles: ${allowed.join(', ')}` });
    }
    return next();
  };
}

// Checks a user's password again — use this for e-signatures, where the
// approver must re-enter their password at the moment of signing.
async function verifyPassword(userId, password) {
  const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!rows[0] || !password) return false;
  return bcrypt.compare(password, rows[0].password_hash);
}

const router = express.Router();

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const { rows } = await db.query(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [String(email).toLowerCase().trim()]
    );
    const user = rows[0];
    const ok = user && (await bcrypt.compare(password, user.password_hash));
    if (!ok) return res.status(401).json({ error: 'Wrong email or password' });
    const { password_hash, ...safeUser } = user;
    return res.json({ token: signToken(safeUser), user: safeUser });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = { router, requireAuth, requireRole, verifyPassword, signToken };
