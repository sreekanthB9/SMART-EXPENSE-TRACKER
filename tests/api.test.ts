import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { initDatabase, setDbForTesting } from '../server/db.ts';
import { createApp } from '../server/app.ts';

process.env.NODE_ENV = 'test';

interface TestClient {
  cookie: string;
  request: <T = any>(
    path: string,
    options?: { method?: string; body?: unknown }
  ) => Promise<{ status: number; data: T; headers: http.IncomingHttpHeaders }>;
}

function createClient(baseUrl: string): TestClient {
  let cookie = '';
  return {
    get cookie() {
      return cookie;
    },
    async request<T = any>(path: string, options?: { method?: string; body?: unknown }) {
      const res = await fetch(`${baseUrl}${path}`, {
        method: options?.method ?? 'GET',
        headers: {
          ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });

      const setCookieHeader = res.headers.getSetCookie?.() ?? [];
      for (const raw of setCookieHeader) {
        const pair = raw.split(';')[0];
        if (pair.startsWith('smartspend_session=')) {
          const val = pair.slice('smartspend_session='.length);
          cookie = val ? pair : '';
        }
      }

      const data = (await res.json().catch(() => ({}))) as T;
      return {
        status: res.status,
        data,
        headers: Object.fromEntries(res.headers.entries()) as any,
      };
    },
  };
}

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  const db = initDatabase(':memory:');
  setDbForTesting(db);
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  setDbForTesting(null);
});

test('Authentication, onboarding currency, password reset, and session isolation', async () => {
  const alice = createClient(baseUrl);
  const bob = createClient(baseUrl);

  // Register Alice with INR and ₹10,000.00 opening balance
  const regRes = await alice.request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Alice Verma',
      email: 'alice@example.com',
      password: 'Password123!',
      preferredCurrency: 'INR',
      openingBalanceMinor: 1_000_000,
    },
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.user.email, 'alice@example.com');
  assert.equal(regRes.data.preferences.preferredCurrency, 'INR');

  // Duplicate email rejected
  const dupRes = await alice.request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Alice Two',
      email: 'alice@example.com',
      password: 'Password123!',
      preferredCurrency: 'USD',
      openingBalanceMinor: 0,
    },
  });
  assert.equal(dupRes.status, 409);

  // Register Bob with USD
  const bobReg = await bob.request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Bob Carter',
      email: 'bob@example.com',
      password: 'BobPassword123!',
      preferredCurrency: 'USD',
      openingBalanceMinor: 50_000,
    },
  });
  assert.equal(bobReg.status, 201);

  // Forgot & reset password flow for Bob
  const forgotRes = await bob.request('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'bob@example.com' },
  });
  assert.equal(forgotRes.status, 200);
  assert.ok(forgotRes.data.devResetToken);

  const resetRes = await bob.request('/api/auth/reset-password', {
    method: 'POST',
    body: { token: forgotRes.data.devResetToken, newPassword: 'NewBobPassword123!' },
  });
  assert.equal(resetRes.status, 200);

  // Old session should be invalidated after password reset
  const meAfterReset = await bob.request('/api/auth/me');
  assert.equal(meAfterReset.status, 401);

  // Login with new password succeeds
  const bobLogin = await bob.request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@example.com', password: 'NewBobPassword123!' },
  });
  assert.equal(bobLogin.status, 200);
});

test('Transactions, idempotency, strict per-user isolation, and exact financial formulas', async () => {
  const alice = createClient(baseUrl);
  const bob = createClient(baseUrl);

  await alice.request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'Password123!' },
  });
  await bob.request('/api/auth/login', {
    method: 'POST',
    body: { email: 'bob@example.com', password: 'NewBobPassword123!' },
  });

  const catsRes = await alice.request('/api/transactions/categories');
  assert.equal(catsRes.status, 200);
  const salaryCat = catsRes.data.categories.find((c: any) => c.name === 'Salary');
  const foodCat = catsRes.data.categories.find((c: any) => c.name === 'Food');
  const rentCat = catsRes.data.categories.find((c: any) => c.name === 'Rent');
  assert.ok(salaryCat && foodCat && rentCat);

  // Add ₹50,000.00 Salary in Dec 2026 with idempotency key
  const incRes = await alice.request('/api/transactions', {
    method: 'POST',
    body: {
      type: 'income',
      title: 'December Salary',
      categoryId: salaryCat.id,
      amountMinor: 5_000_000,
      currency: 'INR',
      transactionDate: '2026-12-01',
      paymentMethod: 'Bank Transfer',
      description: 'Monthly payroll',
      idempotencyKey: 'dec-sal-001',
    },
  });
  assert.equal(incRes.status, 201);

  // Duplicate submission with same idempotencyKey returns existing row cleanly
  const dupSubmit = await alice.request('/api/transactions', {
    method: 'POST',
    body: {
      type: 'income',
      title: 'December Salary',
      categoryId: salaryCat.id,
      amountMinor: 5_000_000,
      currency: 'INR',
      transactionDate: '2026-12-01',
      paymentMethod: 'Bank Transfer',
      description: 'Monthly payroll',
      idempotencyKey: 'dec-sal-001',
    },
  });
  assert.equal(dupSubmit.status, 200);
  assert.equal(dupSubmit.data.deduplicated, true);

  // Add ₹15,000.00 Rent & ₹3,500.00 Food in Dec 2026
  const rentTx = await alice.request('/api/transactions', {
    method: 'POST',
    body: {
      type: 'expense',
      title: 'Apartment Rent',
      categoryId: rentCat.id,
      amountMinor: 1_500_000,
      currency: 'INR',
      transactionDate: '2026-12-02',
      paymentMethod: 'Bank Transfer',
      description: '',
    },
  });
  assert.equal(rentTx.status, 201);

  const foodTx = await alice.request('/api/transactions', {
    method: 'POST',
    body: {
      type: 'expense',
      title: 'Supermarket Groceries',
      categoryId: foodCat.id,
      amountMinor: 350_000,
      currency: 'INR',
      transactionDate: '2026-12-05',
      paymentMethod: 'UPI',
      description: 'Weekly groceries',
    },
  });
  assert.equal(foodTx.status, 201);

  // Set Monthly Budget ₹20,000.00 -> 18,500 / 20,000 = 92.5% (triggers 90%+ alert!)
  const budgetRes = await alice.request('/api/budgets/overall', {
    method: 'PUT',
    body: { year: 2026, month: 12, limitMinor: 2_000_000, currency: 'INR' },
  });
  assert.equal(budgetRes.status, 200);
  assert.equal(budgetRes.data.overallBudget.usagePct, 92.5);
  assert.equal(budgetRes.data.overallBudget.remainingMinor, 150_000);
  assert.equal(budgetRes.data.overallBudget.status, 'warning_90');

  // Verify Dashboard financial calculation formulas
  const dash = await alice.request('/api/analytics/dashboard?year=2026&month=12');
  assert.equal(dash.status, 200);
  assert.equal(dash.data.totalIncomeMinor, 5_000_000);
  assert.equal(dash.data.totalExpensesMinor, 1_850_000);
  assert.equal(dash.data.totalSavingsMinor, 3_150_000); // 50,000 - 18,500 = 31,500
  assert.equal(dash.data.savingsPercentage, 63); // 31500 / 50000 = 63%
  assert.equal(dash.data.availableBalanceMinor, 4_150_000); // 10,000 opening + 31,500 = 41,500
  assert.equal(dash.data.monthlyBudgetMinor, 2_000_000);
  assert.equal(dash.data.remainingBudgetMinor, 150_000);

  // Bob cannot delete or read Alice's transaction
  const bobTryDelete = await bob.request(`/api/transactions/${foodTx.data.transaction.id}`, {
    method: 'DELETE',
  });
  assert.equal(bobTryDelete.status, 404);

  const bobList = await bob.request('/api/transactions');
  assert.equal(bobList.data.total, 0);

  // Verify Alice received the 90% budget warning notification
  const notifRes = await alice.request('/api/notifications');
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.data.notifications.some((n: any) => n.type === 'budget_warning'));
});

test('Multi-currency preservation, zero-income edge cases, and savings goals', async () => {
  const alice = createClient(baseUrl);
  await alice.request('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'Password123!' },
  });

  // Switch Alice preferred currency to USD
  const prefRes = await alice.request('/api/settings/preferences', {
    method: 'PUT',
    body: { preferredCurrency: 'USD' },
  });
  assert.equal(prefRes.status, 200);
  assert.equal(prefRes.data.preferences.preferredCurrency, 'USD');

  // Verify original INR amounts remain intact & flagged as converted
  const listRes = await alice.request('/api/transactions?year=2026&month=12');
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.displayCurrency, 'USD');
  const salaryTx = listRes.data.items.find((t: any) => t.title === 'December Salary');
  assert.equal(salaryTx.amountMinor, 5_000_000);
  assert.equal(salaryTx.currency, 'INR');
  assert.equal(salaryTx.isConverted, true);
  assert.ok(salaryTx.convertedAmountMinor < salaryTx.amountMinor);

  // Zero-income month (November 2026) handles 0% savings safely without NaN
  const novDash = await alice.request('/api/analytics/dashboard?year=2026&month=11');
  assert.equal(novDash.status, 200);
  assert.equal(novDash.data.totalIncomeMinor, 0);
  assert.equal(novDash.data.savingsPercentage, 0);

  // Switch back to INR and test Savings Goal creation + contribution completion
  await alice.request('/api/settings/preferences', {
    method: 'PUT',
    body: { preferredCurrency: 'INR' },
  });

  const goalRes = await alice.request('/api/goals', {
    method: 'POST',
    body: {
      title: 'Buy a Laptop',
      categoryTag: 'Electronics',
      targetAmountMinor: 8_000_000, // ₹80,000
      savedAmountMinor: 5_000_000, // ₹50,000
      currency: 'INR',
      targetDate: '2027-06-01',
    },
  });
  assert.equal(goalRes.status, 201);
  assert.equal(goalRes.data.goal.status, 'active');
  assert.equal(goalRes.data.goal.progressPct, 62.5);

  const contribRes = await alice.request(`/api/goals/${goalRes.data.goal.id}/contributions`, {
    method: 'POST',
    body: {
      amountMinor: 3_000_000, // +₹30,000 -> reaches ₹80,000
      currency: 'INR',
      contributionDate: '2026-12-06',
      note: 'Year-end bonus deposit',
    },
  });
  assert.equal(contribRes.status, 200);
  assert.equal(contribRes.data.goal.status, 'completed');
  assert.equal(contribRes.data.goal.progressPct, 100);
  assert.equal(contribRes.data.goal.remainingMinor, 0);
});
