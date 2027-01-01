import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, pool } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);

// The app is a practice e-shop. It never trusts a proxy header and never sets x-powered-by,
// which keeps ZAP's passive fingerprinting alerts out of the report.
app.disable('x-powered-by');

// Security headers, applied to every response including static files.
// ZAP's passive baseline checks these; rule 10021 (X-Content-Type-Options) is set to FAIL in
// zap/baseline.conf, so removing this block is a seeded fault the pipeline catches.
// Two of the five headers ZAP checks are deliberately still missing (CSP and
// Permissions-Policy): they are recorded as open defects SHOP-102 and SHOP-103 in
// docs/pipeline-plan.md, so the baseline scan reports them as WARN and the triage file has real
// alerts to explain. nosniff is present and pinned to FAIL in zap/baseline.conf.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(here, 'public'), { index: 'index.html', extensions: ['html'] }));

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function currentUser(req) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer ([a-f0-9]{64})$/);
  if (!match) return null;
  const { rows } = await query(
    `SELECT u.id, u.email, u.display_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = $1`,
    [match[1]],
  );
  return rows[0] || null;
}

async function requireAuth(req, res, next) {
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: 'authentication required' });
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

app.get('/api/health', async (req, res, next) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
});

// Read-only catalogue endpoints. The k6 smoke script hits both of them, so they must stay
// side-effect free and cheap.
app.get('/api/products', async (req, res, next) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : null;
    const { rows } = category
      ? await query(
          `SELECT id, sku, name, category, price_cents, stock
             FROM products WHERE category = $1 ORDER BY id`,
          [category],
        )
      : await query('SELECT id, sku, name, category, price_cents, stock FROM products ORDER BY id');
    res.json({ products: rows, count: rows.length });
  } catch (error) {
    next(error);
  }
});

app.get('/api/products/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ error: 'invalid product id' });
    }
    const { rows } = await query(
      'SELECT id, sku, name, category, price_cents, stock, description FROM products WHERE id = $1',
      [id],
    );
    if (rows.length === 0) return res.status(404).json({ error: 'product not found' });
    res.json({ product: rows[0] });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'email and password are required' });
    }
    const { rows } = await query(
      'SELECT id, email, display_name, password_salt, password_hash FROM users WHERE lower(email) = lower($1)',
      [email],
    );
    const user = rows[0];
    const expected = user ? Buffer.from(user.password_hash, 'hex') : Buffer.alloc(32);
    const actual = Buffer.from(hashPassword(password, user ? user.password_salt : 'nosalt'), 'hex');
    const ok = crypto.timingSafeEqual(expected, actual) && Boolean(user);
    if (!ok) return res.status(401).json({ error: 'invalid credentials' });

    const token = crypto.randomBytes(32).toString('hex');
    await query('INSERT INTO sessions (token, user_id) VALUES ($1, $2)', [token, user.id]);
    res.json({ token, user: { id: user.id, email: user.email, name: user.display_name } });
  } catch (error) {
    next(error);
  }
});

app.get('/api/orders', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT o.id, o.status, o.total_cents, o.created_at,
              COALESCE(json_agg(json_build_object('sku', p.sku, 'name', p.name, 'qty', i.quantity)
                                ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
         FROM orders o
         LEFT JOIN order_items i ON i.order_id = o.id
         LEFT JOIN products p ON p.id = i.product_id
        WHERE o.user_id = $1
        GROUP BY o.id
        ORDER BY o.id DESC`,
      [req.user.id],
    );
    res.json({ orders: rows, count: rows.length });
  } catch (error) {
    next(error);
  }
});

app.post('/api/orders', requireAuth, async (req, res, next) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (items.length === 0) return res.status(400).json({ error: 'items are required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let total = 0;
    const lines = [];
    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Number(item.qty);
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'each item needs a productId and a qty of at least 1' });
      }
      const { rows } = await client.query(
        'SELECT id, sku, name, price_cents, stock FROM products WHERE id = $1 FOR UPDATE',
        [productId],
      );
      const product = rows[0];
      if (!product) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: `product ${productId} not found` });
      }
      if (product.stock < quantity) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: `not enough stock for ${product.sku}` });
      }
      total += product.price_cents * quantity;
      lines.push({ product, quantity });
    }

    const { rows: orderRows } = await client.query(
      'INSERT INTO orders (user_id, status, total_cents) VALUES ($1, $2, $3) RETURNING id, created_at',
      [req.user.id, 'placed', total],
    );
    for (const line of lines) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents) VALUES ($1, $2, $3, $4)',
        [orderRows[0].id, line.product.id, line.quantity, line.product.price_cents],
      );
      await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [
        line.quantity,
        line.product.id,
      ]);
    }
    await client.query('COMMIT');
    res.status(201).json({ order: { id: orderRows[0].id, total_cents: total, status: 'placed' } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'not found' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('request failed:', error.message);
  res.status(500).json({ error: 'internal error' });
});

const server = app.listen(port, () => {
  console.log(`ShopGate listening on http://localhost:${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

export { app, server, requireEnv };
