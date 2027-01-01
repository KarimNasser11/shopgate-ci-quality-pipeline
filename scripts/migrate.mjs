// Creates the ShopGate schema. Safe to run more than once: every statement is IF NOT EXISTS.
// Reads DATABASE_URL only; the value is never printed.
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Missing required environment variable: DATABASE_URL');
  process.exit(1);
}

const sql = await readFile(path.join(here, '..', 'db', 'schema.sql'), 'utf8');
const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  await client.query(sql);
  console.log('migrate: schema applied');
} catch (error) {
  console.error(`migrate failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
