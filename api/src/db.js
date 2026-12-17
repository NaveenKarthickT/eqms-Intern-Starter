// One shared connection pool for the whole API.
// Use db.query(sql, params) everywhere. Always pass values as params ($1, $2 ...),
// never build SQL by joining strings — that is how SQL injection happens.
require('dotenv').config();
const { Pool } = require('pg');

const connectionString =
  process.env.DATABASE_URL || 'postgres://eqms:eqms@localhost:5432/eqms';

const pool = new Pool({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  // For changes that must succeed or fail together (e.g. a status change + its history row).
  // Usage: await db.transaction(async (client) => { await client.query(...); ... });
  transaction: async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },
  pool,
};
