// Creates one user per role. Safe to run more than once.
// All seed users share the password below — fine for local development only.
const bcrypt = require('bcryptjs');
const db = require('../src/db');

const PASSWORD = 'Password@123';

const USERS = [
  { name: 'Asha Admin', email: 'admin@eqms.local', role: 'admin' },
  // Assignment A
  { name: 'Ravi Author', email: 'author@eqms.local', role: 'author' },
  { name: 'Priya Approver', email: 'approver@eqms.local', role: 'approver' },
  { name: 'Meena Quality', email: 'qm@eqms.local', role: 'quality_manager' },
  // A second author, so self-approval rules can be tested with two people
  { name: 'Karthik Author', email: 'author2@eqms.local', role: 'author' },
  // Assignment B
  { name: 'Arjun Engineer', email: 'engineer@eqms.local', role: 'risk_engineer' },
  { name: 'Divya Reviewer', email: 'reviewer@eqms.local', role: 'reviewer' },
  { name: 'Vikram Viewer', email: 'viewer@eqms.local', role: 'viewer' },
];

async function seed() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const u of USERS) {
    await db.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING`,
      [u.name, u.email, hash, u.role]
    );
  }
  console.log(`seeded ${USERS.length} users (password: ${PASSWORD})`);
}

if (require.main === module) {
  seed()
    .then(() => db.pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { seed, USERS, PASSWORD };
