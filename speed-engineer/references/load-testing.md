# Load testing: "will it handle 1,000 users at once?"

Read this when the user asks how many users the app can take, wants a load or stress test, expects a launch, campaign or Ramadan peak, or says the site slowed down or fell over when many people came at once.

## 1. Turn "1,000 users" into a number you can test

"1,000 users online" is not 1,000 requests per second. A person reads a page for 10–30 seconds before the next click.

- **Requests per second ≈ online users × clicks per minute ÷ 60 × API calls per page.** 1,000 people browsing, one page every 20 s, 3 API calls per page: 1,000 × 3 ÷ 60 × 3 ≈ **150 requests/s**, mostly reads.
- Ask (or assume and say so): how many at the peak, what they do (browse, search, add to cart, check out, book), and how fast it must stay (a good default: 95% of requests under 800 ms, under 1% errors).
- Use the real mix: most traffic is reads (home, list, product, search); checkout is a few percent. A test that hammers only checkout tests something that never happens.

## 2. Where to run it (safety first)

- **Never against production without the user's yes**, a quiet hour and a way to stop at once. A load test can take the site down, fill the database with fake orders, and send real SMS, emails and payment calls.
- Default: a **staging copy** with production-like size (same server type, a copy or seed of realistic data volume), or the production server before launch.
- **Stub every paid or third-party call**: payment providers in test mode or mocked, SMS/WhatsApp/email to a fake sender, no analytics events. Never load-test someone else's API.
- Don't run the load generator on the same server you are testing; use your laptop for small tests or a separate machine.
- Test accounts and test data only; clean them up after.

## 3. Tool

- **k6** (a separate free program, not an npm package): good for a whole user journey. Ask before installing it. Check the current k6 docs for install and options.
- **autocannon** (`npx autocannon`): quick test of one endpoint.
- Hosted runners exist (k6 Cloud and others); they cost money, ask first.

Example k6 script (a browsing user, ramping to 1,000):

```js
// load/browse.js  run: k6 run -e BASE_URL=https://staging.example.com load/browse.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 200 },   // warm up
    { duration: '5m', target: 1000 },  // ramp to the target
    { duration: '5m', target: 1000 },  // hold
    { duration: '2m', target: 0 },     // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],      // under 1% errors
    http_req_duration: ['p(95)<800'],    // 95% under 800 ms
  },
};

const BASE = __ENV.BASE_URL;

export default function () {
  let r = http.get(`${BASE}/`);
  check(r, { 'home 200': (x) => x.status === 200 });
  sleep(5 + Math.random() * 15);

  r = http.get(`${BASE}/api/products?page=1`);
  check(r, { 'list 200': (x) => x.status === 200 });
  sleep(5 + Math.random() * 15);

  r = http.get(`${BASE}/api/products/${1 + Math.floor(Math.random() * 50)}`);
  check(r, { 'product 200': (x) => x.status === 200 || x.status === 404 });
  sleep(5 + Math.random() * 15);
}
```

Add a second scenario for the few users who log in and check out (test accounts, payment in test mode) only if that flow matters for the peak.

## 4. Read the result, find what broke first

While it runs, watch the server (CPU, memory: `htop`, `docker stats`, `pm2 monit`; the host's dashboard on Vercel/Railway) and the database (CPU, active connections, slow query log; Supabase reports).

| What you see | Usual cause | Fix (in this order) |
|---|---|---|
| p95 climbs with users, database CPU high | missing index, N+1, no pagination | Areas 1–2 of this skill |
| Same data read on every request | no caching | Area 4 |
| Errors "too many connections" / timeouts on DB connect | connection pool too small or too many app processes each opening connections | set the pool size (`connection_limit` in Prisma's URL, pg `max`), use the provider's pooler (Supabase pooler, PgBouncer) |
| One CPU core at 100%, others idle (Node on a VPS) | one Node process | run one process per core (PM2 `-i max` / cluster) |
| Images and JS slow, server busy sending files | static files from the app server | CDN / host's image optimization |
| Server CPU or memory maxed after all the above | the server is too small | a bigger server first (cheapest step) |
| Still maxed on the biggest sensible server | one server is not enough | several app servers behind a load balancer (`devops-engineer`) |

Fix one thing, run the same test again, compare. Write down the result (users, req/s, p95, errors) so the next test has a baseline.

## 5. Load balancing: only after the above

Several app servers behind a load balancer help only when the app servers are the bottleneck, not the database. Before adding one, the app must be **stateless**:

- sessions in a cookie/JWT or a shared store, not in process memory;
- uploads in object storage (Supabase Storage, S3, R2), not on the server's disk;
- cron jobs and queues run once (one worker or a lock), not once per server;
- in-memory caches and rate limits move to a shared store or accept per-server limits;
- websockets need sticky sessions or a shared pub/sub.

Setting up the load balancer (nginx `upstream`, the cloud's load balancer, health checks, zero-downtime deploys) belongs to `devops-engineer`. On Vercel, Railway and similar hosts, scaling out is a setting; the database is then usually the limit.

## 6. Tell the user in plain words

"The site handled X people at once with pages under Y seconds; it started failing at Z because of [cause]; after [fix] it handled W." Never claim a number you didn't measure, and say where it was measured (staging vs production).
