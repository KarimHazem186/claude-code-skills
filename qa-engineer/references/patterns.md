# Test patterns: unit, integration, E2E, test data

Read this before writing tests in Write or Fix mode. Adapt to the project's real runner, versions, paths and package manager. APIs change between major versions: check the current docs of Vitest, Jest, Playwright and MSW before copying config.

---

## 1. Picking the tools

| Need | JS/TS default | Alternatives | Python |
|---|---|---|---|
| Unit + component | **Vitest** (Vite, Next.js) + Testing Library | Jest (if already used) | pytest |
| API / route handlers | Supertest (Express/NestJS), call the Next.js handler or server action directly | NestJS `Test.createTestingModule` | FastAPI `TestClient`, Django test client |
| Real database | **Supabase local** (`supabase start`), Docker Postgres in compose | Testcontainers | pytest fixtures + Docker DB |
| External APIs (Stripe, Paymob, email, SMS) | **MSW** (network edge) or the provider's test mode | nock | `responses`, `respx` |
| E2E | **Playwright** | Cypress (if already used) | Playwright for Python |
| Test data | Factory functions, `@faker-js/faker` with a fixed seed | fishery | factory_boy |

Reuse what is installed. Ask before adding a new dependency.

**Async Server Components** (`export default async function Page()`) can't be rendered by Testing Library. Test their data function as a unit or integration test, and the rendered page with Playwright; Testing Library is for client components. Don't mock everything around the page to make `render()` work.

---

## 2. Unit tests: table-driven edge cases

```ts
// lib/pricing.test.ts
import { describe, it, expect } from 'vitest';
import { orderTotal } from './pricing';

describe('orderTotal (amounts in piastres)', () => {
  it.each([
    // items, coupon, expected total
    [[{ price: 10000, qty: 1 }], null, 11400],               // 14% VAT
    [[{ price: 10000, qty: 1 }], { amount: 1000 }, 10260],    // fixed coupon BEFORE VAT (after VAT would be 10400)
    [[{ price: 10000, qty: 1 }], { percent: 150 }, 0],       // coupon can't go below 0
    [[{ price: 333, qty: 3 }], null, 1139],                   // rounding: 999 * 1.14 = 1138.86
    [[], null, 0],
  ])('items=%j coupon=%j → %i', (items, coupon, expected) => {
    expect(orderTotal(items, coupon)).toBe(expected);
  });

  it('rejects quantity 0 or negative', () => {
    expect(() => orderTotal([{ price: 100, qty: 0 }], null)).toThrow();
  });
});
```

- Money in integers (piastres/cents) or a decimal library. `toBe` on integers; never `toBeCloseTo` to hide a rounding bug in money.
- Expected values are **computed by hand in the test**, never copied from the function's current output.

### Dates and time

```ts
import { vi, beforeEach, afterEach } from 'vitest';
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2025-03-31T22:30:00Z')); }); // 00:30 next day in Cairo
afterEach(() => vi.useRealTimers());
```
Run the suite with a fixed `TZ` (e.g. `TZ=UTC` in the test script) and test the Cairo case explicitly. Jest: `jest.useFakeTimers().setSystemTime(...)`.

### Arabic input edge cases (rule owned by ux-designer)

```ts
// phones are stored in E.164 (shared convention), so the expected value is +20..., never the local 010...
it.each([
  ['٠١٠٢٣٤٥٦٧٨٩', '+201023456789'],     // Arabic-Indic
  ['۰۱۰۲۳۴۵۶۷۸۹', '+201023456789'],     // Persian (Eastern Arabic) digits
  ['010 2345-6789', '+201023456789'],   // spaces and dashes
  ['01٠٢٣٤٥٦٧٨٩', '+201023456789'],     // mixed
  [' ٠١٠٢٣٤٥٦٧٨٩ ', '+201023456789'],   // pasted with spaces
  ['+20 10 2345 6789', '+201023456789'], // already international
  ['0020 102 345 6789', '+201023456789'], // 00 prefix
])('normalizes %s', (input, out) => expect(normalizePhone(input)).toBe(out));
it.each(['01323456789', '0102345678', '+966501234567'])('rejects %s', (input) => expect(normalizePhone(input)).toBeNull()); // Egypt-only profile
```
`normalizePhone` is the app's own: digits normalized, spaces and dashes removed, `+20`/`0020` prefixes accepted, result in E.164 (`ux-designer`'s zod schema in forms-inputs.md §1 turns a local `010…` into the same `+20…`; drop the two international rows if the app accepts local input only). Tested with node against a 6-line implementation of that shape: all seven inputs give `+201023456789` and the three bad numbers give `null`; a test that expects `01023456789` is testing the wrong contract.

Also: Arabic decimal `٫` and comma `،` in prices, tatweel `ـ` and diacritics in search, `أ/إ/آ → ا` if search normalizes them, Arabic + English mixed text.

### Validation schemas

Test the same schema the server uses: valid, each field invalid, min/max boundaries (exactly at the limit and one over), spaces only, emoji, 5,000-character string.

---

## 3. Integration tests: real handler, real database

### Express / NestJS with Supertest

```ts
import request from 'supertest';
import { app } from '../src/app';
import { resetDb, makeUser, makeOrder, makeProduct, getProduct, tokenFor } from './helpers';

beforeEach(resetDb);

it('user B cannot read user A\'s order', async () => {
  const a = await makeUser(); const b = await makeUser();
  const order = await makeOrder({ userId: a.id });
  const res = await request(app).get(`/orders/${order.id}`).set('Authorization', `Bearer ${tokenFor(b)}`);
  expect([403, 404]).toContain(res.status);
  expect(res.body).not.toHaveProperty('total');
});

it('creating an order lowers stock once, even on double submit', async () => {
  const u = await makeUser(); const p = await makeProduct({ stock: 5 });
  const body = { productId: p.id, qty: 1, idempotencyKey: 'k1' };
  await Promise.all([1, 2].map(() => request(app).post('/orders').set('Authorization', `Bearer ${tokenFor(u)}`).send(body)));
  expect((await getProduct(p.id)).stock).toBe(4);
});
```

### Next.js route handlers and server actions

Import the handler and call it with a real `Request`; run against the test DB. Mock only the auth/session lookup if there is no way to create a real session in tests, and mock it to return a **real user created in the test DB**, never a fake that skips the check being tested.

```ts
import { POST } from '@/app/api/checkout/route';
const res = await POST(new Request('http://localhost/api/checkout', { method: 'POST', body: JSON.stringify({ cartId }) }));
expect(res.status).toBe(200);
expect(await db.order.count({ where: { cartId } })).toBe(1);
```

**Request context:** outside a Next.js request, `cookies()` and `headers()` throw "was called outside a request scope" and `revalidatePath`/`revalidateTag` throw an invariant error (checked on Next.js 16.5); `redirect()` always throws an error with the message `NEXT_REDIRECT`. Don't answer that by mocking the whole auth module: the permission check then stops being tested. In order of preference:

1. **Keep the action thin** and test the inner function, which takes what it needs: `cancelOrder(db, user, input)` with real users from the test DB; the action only reads the session and calls it.
2. Mock **only** `next/headers` (return a real test user's session cookie) and `next/cache` (no-op), and assert a redirect with `await expect(action(form)).rejects.toThrow('NEXT_REDIRECT')`.
3. Test over HTTP against `next build && next start` with a real login.

```ts
let sessionCookie = '';                                  // set per test from a real user: sessionCookie = await loginAs(b)
vi.mock('next/headers', () => ({
  cookies: async () => {
    const all = () => (sessionCookie ? [{ name: 'session', value: sessionCookie }] : []);
    return { get: (n: string) => all().find((c) => c.name === n), getAll: all, has: (n: string) => all().some((c) => c.name === n), set: vi.fn(), delete: vi.fn() };
  },
  headers: async () => new Headers(),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
```

Name the cookie(s) the project's auth library really uses (`@supabase/ssr` reads `getAll()` and writes `set()`, with `sb-<project-ref>-auth-token` cookies, possibly split into `.0`, `.1`); copy them from a real test login rather than guessing.

### Supabase

- `supabase start` runs Postgres, Auth and the API locally; `supabase db reset` re-applies migrations and `seed.sql` (local only).
- Create test users with the local admin API in setup, then **run the test with a client signed in as that user** (anon key + session). A test using the service-role key bypasses RLS and proves nothing about permissions.
- RLS checks: user A inserts a row; user B `select` returns 0 rows; B `update`/`delete` affects 0 rows; anonymous gets nothing.

### Two tenants (B2B SaaS, especially with no RLS)

In a multi-tenant app the leaks hide in lists, counts, exports, reports, search, dashboards, workers and raw SQL, not in "open record by id". Seed **two tenants with look-alike data** (same employee names, same codes, same invoice numbers) so a leak can't hide behind "that row looks like mine".

```ts
// same names and codes in both; every B row also carries a marker no A row has (emails @b.example.com, notes "B-only")
const A = await seedTenant('A', { emailDomain: 'a.example.com' }), B = await seedTenant('B', { emailDomain: 'b.example.com' });
it.each(['/employees', '/payslips?period=2026-03', '/reports/payroll', '/search?q=Mona', '/dashboard/kpis', '/exports/employees.csv'])
  ('%s as tenant A shows nothing of tenant B', async (path) => {
    const res = await request(app).get(`/t/${A.slug}${path}`).set('Authorization', `Bearer ${A.adminToken}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('b.example.com');                // integer ids can't be searched for in JSON reliably
    expect(res.text).not.toContain('B-only');
  });
it('the payroll worker for tenant A leaves tenant B unchanged', async () => {
  const before = await snapshotRows(B.id);
  await runProcessor('payroll', { tenantId: A.id, period: '2026-03' });
  expect(await snapshotRows(B.id)).toEqual(before);
});
```

- **Schema test** (Prisma): read `Prisma.dmmf.datamodel.models`; every model has `tenantId` except an explicit allowlist of global tables; every unique key includes `tenantId`; every relation between tenant models has `tenantId` in its `fields`. Tested on Prisma 6.19: a `@@unique([code])` and a relation on `[employeeId]` alone were both reported. Code: `system-designer` multi-tenant.md section 0 describes the rules it checks.
- **Raw SQL grep in CI:** `$queryRawUnsafe` anywhere, or `$queryRaw`/`$executeRaw` outside the raw-SQL folder, fails the build (`code-quality`, conventions).
- **The guard itself:** the scoped client throws with no tenant; a write by tenant A with tenant B's id (update, nested `connect`) fails and B's row is unchanged; an update whose body carries `tenantId` is refused.

### Races between different users (stock, seats, slots, single-use coupons, balances)

The double-submit test above is one user with an idempotency key. The oversell is **different users at the same moment**: stock 1, two customers order, both succeed. For each limited resource, fire N parallel requests from different users and assert exactly the allowed number succeeded and the counter is right. These need **separate connections and committed data**: a test wrapped in one rollback transaction can't reproduce a race (the second connection can't see the uncommitted rows), so they run on a DB reset between tests (truncate or `supabase db reset`), not rollback isolation.

```ts
it('stock 1, five customers at once: exactly one order succeeds', async () => {
  const p = await makeProduct({ stock: 1 });
  const users = await Promise.all([1, 2, 3, 4, 5].map(() => makeUser()));
  const res = await Promise.all(users.map((u) =>
    request(app).post('/orders').set('Authorization', `Bearer ${tokenFor(u)}`).send({ productId: p.id, qty: 1 })));
  expect(res.filter((r) => r.status === 201)).toHaveLength(1);
  expect((await getProduct(p.id)).stock).toBe(0);
  expect(await countOrders({ productId: p.id })).toBe(1);
});
```

Same shape for a single-use coupon (N users redeem it, one succeeds), the last seat or slot, and a balance (N withdrawals that together exceed it). The rule that makes it pass (a conditional `update … where stock >= 1`, a unique constraint, a row lock) is `store-engineer`'s or `booking-engineer`'s; this test proves it.

### Background jobs, cron and queue consumers

A reminder cron that runs twice after a deploy, or is retried after crashing halfway, sends customers the SMS twice. Call the job's handler directly (the function the cron or worker calls) against the test DB, with frozen time, and check that it is safe to run again:

```ts
afterEach(() => vi.useRealTimers());                     // runs even when an assertion fails

it('the reminder job sends one message per booking, even when run twice or retried after a crash', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });                // only Date: real timers keep the DB driver working
  vi.setSystemTime(new Date('2026-03-10T08:00:00Z'));
  await Promise.all([2, 3, 4].map((h) => makeBooking({ startsAt: new Date(Date.UTC(2026, 2, 10, 8 + h)) })));
  failSmsOnCall(2);                                      // MSW: the SMS provider times out on the 2nd request
  await expect(runReminders()).rejects.toThrow();
  await runReminders();                                  // the retry
  await runReminders();                                  // a second run (overlapping cron, redeploy)
  const msgs = await listMessages({ kind: 'reminder' });
  expect(msgs).toHaveLength(3);
  expect(msgs.every((m) => m.status === 'sent')).toBe(true);
});
```

Also: a job for tenant or user A leaves B's rows unchanged (see "Two tenants"); a job that finds nothing to do writes nothing. How the job claims rows and dedupes sends is `notifications-engineer`'s and `system-designer`'s; this test proves the result.

Tested on Postgres 16 with Vitest 5 and `pg`: a conditional `update … where stock >= 1` let exactly one of five parallel orders through on separate connections, while a read-then-write version oversold and the same test caught it; a reminder handler that writes a unique `(booking_id, kind)` row before sending gave one sent message per booking after a crash on the 2nd send, a retry and a third run.

### Mocking: only external services, at the network edge (MSW v2)

```ts
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
const server = setupServer(
  http.post('https://api.stripe.com/v1/payment_intents', () => HttpResponse.json({ id: 'pi_test', status: 'succeeded' })),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```
Also test the **failure response** (card declined, timeout): nothing is written, the user sees an error.

Bad sign: `vi.mock('../lib/pricing')` inside `pricing.test.ts`, or `vi.mock('@/lib/db')` in the test of the route that writes to the DB, then asserting `expect(db.insert).toHaveBeenCalled()`. That test passes while the real query is broken.

---

## 4. Playwright

### Config essentials

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,          // to collect a trace, not to hide flakiness
  use: { baseURL: 'http://localhost:3000', trace: 'on-first-retry', screenshot: 'only-on-failure' },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/user.json' }, dependencies: ['setup'] },
    { name: 'mobile', use: { ...devices['Pixel 7'], storageState: 'e2e/.auth/user.json' }, dependencies: ['setup'] },
  ],
  webServer: { command: 'npm run build && npm run start', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI },
});
```
Add `e2e/.auth/` to `.gitignore`.

### Auth setup once

```ts
// e2e/auth.setup.ts
import { test as setup, expect } from '@playwright/test';
setup('log in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_USER_EMAIL!);
  await page.getByLabel('Password').fill(process.env.E2E_USER_PASSWORD!);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.context().storageState({ path: 'e2e/.auth/user.json' });
});
```
The E2E user is a **seeded test user** in the test environment; its credentials live in `.env.test` / CI secrets.

### A flow test

```ts
test('checkout shows the right total and creates one order', async ({ page }) => {
  await page.goto('/products/blue-mug');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'Cart' }).click();
  await page.getByLabel('Coupon').fill('SAVE10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByTestId('order-total')).toHaveText('102.60 EGP');
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByRole('heading', { name: 'Order confirmed' })).toBeVisible();
});
```

### Arabic / RTL page

```ts
test('Arabic checkout is RTL and readable', async ({ page }) => {
  await page.goto('/ar/cart');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'ادفع' })).toBeVisible();
});
```

### Selectors, best to worst

`getByRole(name)` → `getByLabel` → `getByPlaceholder`/`getByText` → `getByTestId` → CSS. Never `nth-child`, `:nth-of-type`, long `div > div > span` chains, or XPath. Bilingual apps: role + name in the locale under test, or `data-testid` for elements whose text changes per language.

### Waiting

Never `page.waitForTimeout(…)`. Use `await expect(locator).toBeVisible()/toHaveText()/toHaveURL()` (they retry), or wait for the specific response: `await page.waitForResponse((r) => r.url().includes('/api/orders') && r.ok())`.

---

## 5. Test data and environments

```ts
// tests/factories.ts
let n = 0;
export const makeUser = (o: Partial<User> = {}) => db.user.create({ data: { email: `u${++n}-${Date.now()}@test.local`, name: 'Test', ...o } });
```
- Each test creates what it needs; unique emails/ids so parallel tests don't collide.
- **Production guard** in global setup:
```ts
const u = new URL(process.env.DATABASE_URL ?? '');   // throws if unset: also a refusal
const okHost = ['localhost', '127.0.0.1', 'db', 'postgres'].includes(u.hostname);
const okName = /(^|_)test($|_)/.test(u.pathname.slice(1));
if (!okHost && !okName) throw new Error('Refusing to run tests: DATABASE_URL is not a test database');
```
  A tunnel to production on localhost still counts as production: never point tests at one.
- Reset options: `supabase db reset` (local), `prisma migrate reset --force` (test DB only), a transaction per test rolled back in `afterEach`, or truncate tables in `beforeEach`.
- `.env.test` holds only test values (Stripe `sk_test_`, Supabase local keys) and is committed only if it has no real secrets; otherwise `.env.test.example`.

**Seed data, not a production copy.** A `pg_dump` of production restored on a laptop or into the dev project puts real names, phones and addresses in places with weaker protection (a laptop, seed files in git, the chat), and a dev app with real numbers can message real customers. Instead, a seed script committed to the repo (`supabase/seed.sql`, `prisma/seed.ts`) that runs after every reset:

The seed holds only fake demo data. Reference data production also needs (roles and permissions, governorates and fees, statuses, the `settings` row) goes in migrations as idempotent inserts, so production has it without ever running the seed; the first owner account comes from a one-off script or invite, never a seeded password (`devops-engineer`, push-to-deploy.md section 6). A test that checks checkout or permissions on a freshly migrated, unseeded database catches a lookup that lives only in the seed.

```ts
// prisma/seed.ts: fake but realistic; run only against local/test databases (guard above)
import { PrismaClient } from '@prisma/client';
import { faker } from '@faker-js/faker';

const db = new PrismaClient();
faker.seed(42); // same data on every run

async function main() {
  const names = ['عمر عبد الرحمن', 'مريم السيد', 'محمود إبراهيم', 'فاطمة الزهراء علي', 'يوسف'];
  for (let i = 0; i < 50; i++) {
    await db.customer.create({ data: {
      name: names[i % names.length],
      email: `customer${i}@example.com`,
      phone: null, // or numbers from the SMS provider's test-number list; see below
      address: `${faker.number.int({ min: 1, max: 200 })} شارع التحرير، الدقي، الجيزة`,
    } });
  }
  // plus the shapes production really has: a very long name, an empty optional field,
  // tashkeel (مُحَمَّد), Arabic-Indic digits (٠١٢), an order from before the last migration
}

main().finally(() => db.$disconnect());
```

- **Messages stay inside the test environment.** A made-up `+2010…` number may belong to a real person. Dev and test use the provider's test mode or test numbers, or a sink (a log line, a local mail catcher such as Mailpit or Supabase local's mail viewer; check the current docs), never the live sender (`notifications-engineer`).
- Need production-shaped data for one bug? Copy only the rows involved, masked (`production-debugger`), not a dump.
- Check the faker API against the installed version's docs before copying.

---

## 6. pytest quick notes

- `conftest.py` fixtures for the DB (transaction rollback per test), `TestClient(app)`, factories.
- `pytest.mark.parametrize` for edge cases; `freezegun` or `time-machine` for time; `responses`/`respx` for external HTTP.
- `pytest -x -q` locally; `pytest --cov=app --cov-report=term-missing` to see what's uncovered in risky modules.
