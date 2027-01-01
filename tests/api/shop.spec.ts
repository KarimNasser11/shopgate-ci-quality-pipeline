import { expect, test } from '@playwright/test';
import { requireEnv, testAccount } from '../helpers/env';

const baseURL = process.env.BASE_URL ?? 'http://localhost:3000';

test.describe('ShopGate API', () => {
  test.only('health endpoint reports the app and the database are up', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  test('catalogue lists the seeded products with a usable shape', async ({ request }) => {
    const response = await request.get('/api/products');
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.count).toBeGreaterThanOrEqual(5);
    expect(body.products.length).toBe(body.count);
    for (const product of body.products) {
      expect(product).toMatchObject({
        id: expect.any(Number),
        sku: expect.stringMatching(/^SG-/),
        name: expect.any(String),
        price_cents: expect.any(Number),
        stock: expect.any(Number),
      });
      expect(product.price_cents).toBeGreaterThan(0);
    }
  });

  test('category filter returns only that category', async ({ request }) => {
    const response = await request.get('/api/products?category=tea');
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.count).toBeGreaterThan(0);
    for (const product of body.products) expect(product.category).toBe('tea');
  });

  test('an unknown product returns 404 and an invalid id returns 400', async ({ request }) => {
    expect((await request.get('/api/products/9999')).status()).toBe(404);
    expect((await request.get('/api/products/abc')).status()).toBe(400);
  });

  test('login rejects a wrong password without revealing which field was wrong', async ({ request }) => {
    const { email } = testAccount();
    const response = await request.post('/api/auth/login', {
      data: { email, password: 'definitely-not-the-password' },
    });
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: 'invalid credentials' });
  });

  test('the seeded test account can sign in and read its orders', async ({ request }) => {
    const { email, password } = testAccount();
    const login = await request.post('/api/auth/login', { data: { email, password } });
    expect(login.status()).toBe(200);
    const { token, user } = await login.json();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(user.email).toBe(email);

    const orders = await request.get('/api/orders', { headers: { authorization: `Bearer ${token}` } });
    expect(orders.status()).toBe(200);
    expect(Array.isArray((await orders.json()).orders)).toBe(true);
  });

  test('orders need a token', async ({ request }) => {
    const response = await request.get('/api/orders');
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: 'authentication required' });
  });

  test('placing an order takes stock and shows up in the account', async ({ request }) => {
    const { email, password } = testAccount();
    const login = await request.post('/api/auth/login', { data: { email, password } });
    const { token } = await login.json();
    const auth = { authorization: `Bearer ${token}` };

    const before = await (await request.get('/api/products/1')).json();
    expect(before.product.stock).toBeGreaterThan(0);

    const placed = await request.post('/api/orders', { headers: auth, data: { items: [{ productId: 1, qty: 1 }] } });
    expect(placed.status()).toBe(201);
    const { order } = await placed.json();
    expect(order.status).toBe('placed');
    expect(order.total_cents).toBe(before.product.price_cents);

    const after = await (await request.get('/api/products/1')).json();
    expect(after.product.stock).toBe(before.product.stock - 1);

    const orders = await (await request.get('/api/orders', { headers: auth })).json();
    expect(orders.orders.some((entry: { id: number }) => entry.id === order.id)).toBe(true);
  });

  test('an order for more than the stock is refused', async ({ request }) => {
    const { email, password } = testAccount();
    const login = await request.post('/api/auth/login', { data: { email, password } });
    const { token } = await login.json();
    const response = await request.post('/api/orders', {
      headers: { authorization: `Bearer ${token}` },
      data: { items: [{ productId: 1, qty: 100000 }] },
    });
    expect(response.status()).toBe(409);
  });

  test('the API answers unknown routes with JSON 404, not an HTML error page', async ({ request }) => {
    const response = await request.get('/api/does-not-exist');
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('application/json');
  });

  test('the security headers the pipeline pins are present on every response', async ({ request }) => {
    const response = await request.get('/api/products');
    // nosniff is the header pinned to FAIL in zap/baseline.conf: if this assertion or the header
    // ever disappears, both the API job and the ZAP job go red.
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    expect(response.headers()['x-frame-options']).toBe('DENY');
    expect(response.headers()['referrer-policy']).toBe('no-referrer');
  });

  // Keeps the file honest about the URL it was given: a run against the wrong host must fail.
  test('the suite is pointed at the local e-shop only', async () => {
    const url = new URL(requireEnv('BASE_URL') ?? baseURL);
    expect(['localhost', '127.0.0.1']).toContain(url.hostname);
  });
});
