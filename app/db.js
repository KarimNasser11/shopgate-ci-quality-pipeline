import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  // Fail fast with the variable name only, never a value.
  throw new Error('Missing required environment variable: DATABASE_URL');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10_000,
});

export async function query(text, params) {
  return pool.query(text, params);
}

export async function closePool() {
  await pool.end();
}
