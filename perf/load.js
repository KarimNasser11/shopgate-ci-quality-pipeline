// ShopGate k6 load profile: the largest run this project allows (10 VUs for 60 s).
// It runs on push to main or by hand only, never on a pull request.
// Same thresholds as the smoke script, so a change that slows the catalogue is caught.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  vus: 10,
  duration: '60s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    'http_req_duration{endpoint:catalogue}': ['p(95)<500'],
    'http_req_duration{endpoint:product}': ['p(95)<500'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function load() {
  const catalogue = http.get(`${BASE_URL}/api/products`, { tags: { endpoint: 'catalogue' } });
  check(catalogue, {
    'catalogue: status is 200': (r) => r.status === 200,
    'catalogue: body lists products': (r) => {
      try {
        return Array.isArray(r.json().products);
      } catch (error) {
        return false;
      }
    },
  });

  const product = http.get(`${BASE_URL}/api/products/2`, { tags: { endpoint: 'product' } });
  check(product, {
    'product: status is 200': (r) => r.status === 200,
    'product: body has a price': (r) => {
      try {
        return typeof r.json().product.price_cents === 'number';
      } catch (error) {
        return false;
      }
    },
  });

  sleep(1);
}
