// Storage for accounts and issued sessions. Every SQL line lives here.
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env first.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            serial PRIMARY KEY,
      email         text UNIQUE NOT NULL,
      password_hash text NOT NULL,
      created_at    timestamptz NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      jti        uuid PRIMARY KEY,
      user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      revoked    boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function createUser(email, passwordHash) {
  const { rows } = await pool.query(
    'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
    [email, passwordHash],
  );
  return rows[0];
}

async function findUserByEmail(email) {
  const { rows } = await pool.query(
    'SELECT id, email, password_hash, created_at FROM users WHERE email = $1',
    [email],
  );
  return rows[0] || null;
}

async function findUserById(id) {
  const { rows } = await pool.query(
    'SELECT id, email, created_at FROM users WHERE id = $1',
    [id],
  );
  return rows[0] || null;
}

async function recordSession(jti, userId) {
  await pool.query('INSERT INTO sessions (jti, user_id) VALUES ($1, $2)', [jti, userId]);
}

async function isSessionLive(jti) {
  const { rows } = await pool.query('SELECT revoked FROM sessions WHERE jti = $1', [jti]);
  return rows.length > 0 && rows[0].revoked === false;
}

async function revokeSession(jti) {
  const { rowCount } = await pool.query('UPDATE sessions SET revoked = true WHERE jti = $1', [jti]);
  return rowCount > 0;
}

async function ping() {
  await pool.query('SELECT 1');
}

module.exports = { init, createUser, findUserByEmail, findUserById, recordSession, isSessionLive, revokeSession, ping, pool };
