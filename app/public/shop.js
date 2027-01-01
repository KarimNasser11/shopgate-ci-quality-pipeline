// ShopGate page script. One file for the four pages; the body data-page attribute picks the work.
// Kept free of credentials: the test account is entered by the Playwright UI test through the form.

const money = (cents) => `${(cents / 100).toFixed(2)} EUR`;
const cartKey = 'shopgate.cart';
const tokenKey = 'shopgate.token';
const accountKey = 'shopgate.account';

function readCart() {
  try {
    return JSON.parse(localStorage.getItem(cartKey) || '[]');
  } catch {
    return [];
  }
}

function writeCart(items) {
  localStorage.setItem(cartKey, JSON.stringify(items));
}

async function loadCatalogue() {
  const grid = document.getElementById('products');
  const status = document.getElementById('status');
  const filter = document.getElementById('search');
  async function render() {
    const category = filter.value.trim().toLowerCase();
    const url = category ? `/api/products?category=${encodeURIComponent(category)}` : '/api/products';
    const response = await fetch(url);
    if (!response.ok) {
      status.textContent = `Could not load products (HTTP ${response.status})`;
      return;
    }
    const { products } = await response.json();
    grid.innerHTML = '';
    for (const product of products) {
      const card = document.createElement('article');
      card.className = 'card';
      card.dataset.testid = 'product-card';
      const title = document.createElement('h2');
      const link = document.createElement('a');
      link.href = `/product.html?id=${product.id}`;
      link.textContent = product.name;
      title.appendChild(link);
      const price = document.createElement('p');
      price.className = 'price';
      price.textContent = money(product.price_cents);
      card.append(title, price);
      grid.appendChild(card);
    }
    status.textContent = products.length === 0 ? 'No products in that category' : '';
  }
  filter.addEventListener('input', () => {
    render();
  });
  await render();
}

async function loadProduct() {
  const params = new URLSearchParams(location.search);
  const id = Number(params.get('id') || '1');
  const status = document.getElementById('status');
  const response = await fetch(`/api/products/${id}`);
  if (!response.ok) {
    status.textContent = `Product not found (HTTP ${response.status})`;
    return;
  }
  const { product } = await response.json();
  document.title = `ShopGate - ${product.name}`;
  document.getElementById('name').textContent = product.name;
  document.getElementById('price').textContent = money(product.price_cents);
  document.getElementById('description').textContent = product.description;
  document.getElementById('add').addEventListener('click', () => {
    const items = readCart();
    const line = items.find((item) => item.productId === product.id);
    if (line) line.qty += 1;
    else items.push({ productId: product.id, name: product.name, qty: 1 });
    writeCart(items);
    status.textContent = `${product.name} added to cart`;
  });
}

function loadLogin() {
  const form = document.getElementById('login');
  const status = document.getElementById('status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) {
      status.textContent = 'Sign in failed: check the test account';
      return;
    }
    const { token, user } = await response.json();
    localStorage.setItem(tokenKey, token);
    localStorage.setItem(accountKey, user.email);
    location.assign('/cart.html');
  });
}

function loadCart() {
  const list = document.getElementById('items');
  const account = document.getElementById('account');
  const status = document.getElementById('status');
  const email = localStorage.getItem(accountKey);
  account.textContent = email ? `Signed in as ${email}` : 'Not signed in';
  const items = readCart();
  list.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('li');
    row.textContent = `${item.name} x ${item.qty}`;
    list.appendChild(row);
  }
  document.getElementById('place').addEventListener('click', async () => {
    const token = localStorage.getItem(tokenKey);
    if (!token) {
      status.textContent = 'Sign in before placing an order';
      return;
    }
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ items: items.map(({ productId, qty }) => ({ productId, qty })) }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      status.textContent = `Order failed (HTTP ${response.status}): ${body.error || 'unknown error'}`;
      return;
    }
    writeCart([]);
    list.innerHTML = '';
    status.textContent = `Order ${body.order.id} placed for ${money(body.order.total_cents)}`;
  });
}

const page = document.body.dataset.page;
if (page === 'catalogue') loadCatalogue();
if (page === 'product') loadProduct();
if (page === 'login') loadLogin();
if (page === 'cart') loadCart();
