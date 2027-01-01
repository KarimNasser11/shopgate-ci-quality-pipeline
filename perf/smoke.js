// ShopGate k6 smoke test: 2 virtual users for 30 seconds against two read-only endpoints.
// Read-only on purpose: the smoke profile must never write to the practice database.
// Authorization and scope: this script may only be pointed at the ShopGate app on your own
// machine or your own CI runner (BASE_URL). Never at any other site.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  // Smoke profile from the brief: 2 VUs, 30 s, sleep(1) as think time.
  vus: 2,
  duration: '30s',
  thresholds: {
    // Requirements written in docs/pipeline-plan.md, not tuned to make a run pass.
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    // A per-endpoint budget, so a slow catalogue endpoint cannot hide behind a fast one.
    'http_req_duration{endpoint:catalogue}': ['p(95)<500'],
    'http_req_duration{endpoint:product}': ['p(95)<500'],
  },
  // The exported summary is uploaded as an artifact; without this it only prints to the log.
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function smoke() {
  const catalogue = http.get(`${BASE_URL}/api/products`, {
    tags: { endpoint: 'catalogue' },
  });
  check(catalogue, {
    'catalogue: status is 200': (r) => r.status === 200,
    'catalogue: body lists products': (r) => {
      try {
        const body = r.json();
        return Array.isArray(body.products) && body.products.length > 0;
      } catch (error) {
        return false;
      }
    },
  });

  const product = http.get(`${BASE_URL}/api/products/1`, {
    tags: { endpoint: 'product' },
  });
  check(product, {
    'product: status is 200': (r) => r.status === 200,
    'product: body has a price': (r) => {
      try {
        const body = r.json();
        return Boolean(body.product) && typeof body.product.price_cents === 'number';
      } catch (error) {
        return false;
      }
    },
  });

  sleep(1);
}
