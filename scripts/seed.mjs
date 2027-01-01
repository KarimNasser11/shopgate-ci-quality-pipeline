// Seeds synthetic catalogue data and one synthetic test account.
// The account email and password come from TEST_USER_EMAIL and TEST_USER_PASSWORD, so no
// credential is written in this file. Running it again replaces the orders and refreshes the rows.
import 'dotenv/config';
import crypto from 'node:crypto';
import pg from 'pg';

for (const name of ['DATABASE_URL', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD']) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

const products = [
  ['SG-TEA-001', 'Sencha Green Tea 100 g', 'tea', 890, 40, 'Loose-leaf sencha, synthetic sample data.'],
  ['SG-TEA-002', 'Earl Grey Tea 100 g', 'tea', 950, 25, 'Bergamot black tea, synthetic sample data.'],
  ['SG-MUG-001', 'Stoneware Mug 350 ml', 'kitchen', 1490, 18, 'Matte stoneware mug, synthetic sample data.'],
  ['SG-MUG-002', 'Double-wall Glass Mug', 'kitchen', 1890, 12, 'Borosilicate glass mug, synthetic sample data.'],
  ['SG-TEA-003', 'Hojicha Roasted Tea 80 g', 'tea', 1050, 30, 'Roasted green tea, synthetic sample data.'],
  ['SG-KIT-001', 'Tea Strainer', 'kitchen', 690, 60, 'Stainless steel strainer, synthetic sample data.'],
  ['SG-NOT-001', 'Tasting Notebook', 'stationery', 1250, 22, 'Grid notebook for tasting notes, synthetic sample data.'],
  ['SG-GFT-001', 'Gift Box: Three Teas', 'gifts', 2790, 8, 'Three 40 g tins, synthetic sample data.'],
];

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(process.env.TEST_USER_PASSWORD, salt, 32).toString('hex');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('DELETE FROM order_items');
  await client.query('DELETE FROM orders');
  await client.query('DELETE FROM sessions');
  for (const [sku, name, category, price, stock, description] of products) {
    await client.query(
      `INSERT INTO products (sku, name, category, price_cents, stock, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (sku) DO UPDATE
         SET name = EXCLUDED.name, category = EXCLUDED.category, price_cents = EXCLUDED.price_cents,
             stock = EXCLUDED.stock, description = EXCLUDED.description`,
      [sku, name, category, price, stock, description],
    );
  }
  await client.query(
    `INSERT INTO users (email, display_name, password_salt, password_hash)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE
       SET password_salt = EXCLUDED.password_salt, password_hash = EXCLUDED.password_hash`,
    [process.env.TEST_USER_EMAIL, 'QA Practice Account', salt, hash],
  );
  await client.query('COMMIT');
  console.log(`seed: ${products.length} products and 1 synthetic test account`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(`seed failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
