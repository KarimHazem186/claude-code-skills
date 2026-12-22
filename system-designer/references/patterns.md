# System design topics: what each is, and when it matters

Part of the system-designer skill. Covers the roadmap.sh System Design topics. Read only the sections the design touches. Tier = when the topic usually starts to matter (S small, M growing, L scale). "Default" is what to do before reaching for the pattern.

## Contents
1. Fundamentals (performance, latency, CAP, consistency, availability)
2. Background jobs
3. DNS, CDN, load balancing, horizontal scaling
4. Application layer (microservices, service discovery, where the backend lives, feature flags and kill switches)
5. Databases (SQL vs NoSQL, replication, sharding, federation, denormalization, soft delete)
6. Caching
7. Asynchronism (queues, back pressure, idempotency, outgoing webhooks to customers)
8. Communication (HTTP, TCP/UDP, REST, RPC/gRPC, GraphQL)
9. Performance anti-patterns
10. Monitoring
11. Cloud design patterns (messaging, data, design, reliability, security)

---

## 1. Fundamentals

| Topic | What it means | When it matters |
|---|---|---|
| Performance vs scalability | Performance = fast for one user; scalability = stays fast as load grows | Always. Fix performance (indexes, N+1) before scaling out |
| Latency vs throughput | Time per request vs requests per second | Set a latency target (e.g. p95 < 300 ms) for user paths; throughput for batch/background |
| CAP theorem | During a network partition, a distributed store picks consistency (CP) or availability (AP) | Only when data is replicated across nodes/regions. A single Postgres primary is effectively CP |
| Consistency: strong / eventual / weak | Readers see the latest write / see it eventually / may never | Strong for money, stock, permissions, uniqueness. Eventual for feeds, counts, search, analytics. Weak for live metrics, video/voice |
| Availability: fail-over (active-passive, active-active) | A standby takes over, or several nodes serve at once | Managed DBs give active-passive fail-over. Active-active (multi-write) is tier L and hard; avoid for money |
| Replication: primary-replica / multi-primary | Copies of data for reads or fail-over | Read replicas at M when reads dominate. Multi-primary only with conflict resolution you understand |
| Availability in numbers | 99.9% ≈ 8.8 h downtime/yr; 99.99% ≈ 53 min/yr. Components in sequence multiply (0.999 × 0.999 = 0.998); in parallel they improve | Ask what the business needs. Each extra 9 costs a lot. Fewer components in the critical path = higher availability |

## 2. Background jobs

| Topic | When |
|---|---|
| Event-driven jobs (run when something happens: upload → process) | S+: anything slow or unreliable that the user doesn't need to wait for |
| Schedule-driven jobs (cron) | S+: reports, cleanups, reminders. Make them idempotent; they can run twice |
| Returning results (polling, webhook back, push/realtime) | When a job's result is shown to the user. Polling a status row is simplest |

Default: the platform's cron + a Postgres-backed job table/queue. Dedicated queue service at M+.

**A homemade job table needs four things**, or two workers run the same job, a crashed worker leaves a job "processing" forever, and a job that always fails retries forever. Reuse the one `outbox` table and its claim query in `notifications-engineer` sending-pipeline.md §2 instead of defining a second table:
- **Claim** with `for update skip locked` and a lease (`locked_until = now() + interval '5 minutes'`), so a job whose worker died becomes claimable again.
- **Bounded retries:** `attempts < max` with exponential backoff in `next_try_at`.
- **A dead state:** jobs that reach the max stay undone, show on an admin "failed" list with a retry button, and raise an alert.
- **Idempotent handlers:** a lease can expire while the first worker is still running, so the same job can run twice; the effect must happen once (unique keys, `on conflict do nothing`, a status check in the update).

**Serverless: nothing runs reliably after the response.** A promise not awaited before the handler returns (`sendWelcomeEmail()` without `await`) is frozen or killed on Vercel, Netlify or Lambda, so it works on a VPS and silently fails for some users in production. `after()` (Next.js) or `waitUntil` is for best-effort work only (a log, a cache warm-up), with a record when it fails. Anything that must happen is a job or outbox row written in the same transaction as the change.

## 3. DNS, CDN, load balancing, scaling

| Topic | When |
|---|---|
| DNS | Always; keep TTLs low before migrations |
| CDN (push vs pull) | S+ for static assets and images (pull CDN is the default on most hosts). Push CDN for large, rarely changing files |
| Load balancer / reverse proxy | Built into PaaS/serverless. Layer 7 (HTTP routing) is the norm; layer 4 for raw TCP/very high throughput |
| LB algorithms (round robin, least connections, hashing) | Only when you run your own LB; sticky sessions only if state can't be moved out of the app |
| Horizontal scaling | M+: make the app stateless (sessions/files outside the process) so you can add instances. Vertical scaling first if simpler |

## 4. Application layer

| Topic | When |
|---|---|
| Monolith / modular monolith | Default for S and M. Enforce module boundaries in code |
| Microservices | L, or when separate teams/scaling/reliability needs are proven. Costs: network failures, distributed transactions, deployment and observability overhead |
| Service discovery | Only with many services you run yourself; platforms usually handle it |

### Where the backend lives: inside Next.js or a separate server

| Option | Good when | Costs / watch out |
|---|---|---|
| **Inside the web app** (Next.js server actions, route handlers; Nuxt/SvelteKit/Remix equivalents) | One web client, one small team, S/M tier, deploy on Vercel/Netlify or one container | Serverless limits (request time, no long-lived connections, cold starts, nothing reliable after the response: §2); server actions are public endpoints; harder to share with a mobile app unless you also expose route handlers |
| **Separate Node API: Express / Fastify / Hono** | A mobile app or partners need the same API; websockets or long jobs; you want the API to deploy and scale on its own | Two deploys, CORS, auth across domains (cookies need the same parent domain, or use tokens), sharing types (monorepo + zod/OpenAPI, or tRPC). Express is simplest and most known; Fastify is faster with schema validation built in; Hono is light and runs on edge/Bun/Node |
| **NestJS** | Bigger backend, several developers, you want enforced structure (modules, dependency injection, guards, pipes), OpenAPI generation, queues and websockets out of the box | More boilerplate and concepts; overkill for a small CRUD app |
| **Another language** (Go, Python FastAPI/Django, .NET, Laravel, Spring) | The team already knows it, CPU-heavy work, ML/data in Python, enterprise constraints | Two languages to maintain; types not shared with the frontend (generate a client from OpenAPI) |
| **Backend-as-a-service** (Supabase, Firebase, Appwrite) + thin server functions | Small team, mostly CRUD with auth and storage | Business rules end up in policies and functions; vendor features decide the shape |

Rules:
- **Default for a new S/M web app: keep it inside the framework**, but put business logic in plain modules (`lib/orders/…`) that don't import framework code, so moving it to a separate API later is a copy, not a rewrite.
- **Split when a trigger appears**, not "to be clean": a second client, long-running or realtime work, a separate team, or a language need. Write the trigger in the scale path.
- When split: one source of truth for validation (shared zod package or OpenAPI), auth verified by the API itself on every request, versioned endpoints for mobile apps (old app versions stay in use for months), and the deploy/infra choice handed to `devops-engineer` if installed.

### Feature flags and kill switches (S+)

Without a switch, the only way to turn off a broken courier, AI or SMS integration is a code change and a redeploy, while it keeps failing orders or burning money.

- **Kill switch per risky integration** (each online payment method, courier API, AI calls, bulk SMS/WhatsApp, a new import): a row in a `settings`/`feature_flags` table (`key`, `enabled`, `owner`, `remove_by`, `updated_by`, `updated_at`), read by the server with a short cache (e.g. 30–60 s) so turning it off takes effect without a deploy. An env var also works for things that can wait for a redeploy; on most hosts a changed env var only applies to the next deploy or restart (check yours).
- **Define "off" for each switch** before you need it: hide the payment method at checkout (COD still works), fall back to typing the courier tracking number by hand, show "the assistant is unavailable" instead of calling the AI, queue the SMS instead of sending. Never "off" = a 500 error.
- **Gate in the API, not only the UI.** A paid, beta or unreleased feature hidden with `{flag && <Button/>}` is still reachable through its route or server action; the same flag check runs on the server (per plan or role where it depends on the customer). A/B test assignment is `analytics-engineer`'s area.
- **Who flips it:** owner/admin only, from the admin panel, logged in the audit log (`admin-dashboard`). Flipping a switch is also the first step of an incident runbook ("payments failing → turn off card, keep COD").
- **Every flag has an owner and a removal date.** A flag that stays on for everyone is dead code with a second path nobody tests; removing stale flags is `code-quality`'s job. Long-lived kill switches for integrations are the exception and stay.
- Tier M+: a flag service (open source or hosted) only when many flags, per-segment rollouts or several services need them; until then, the table is enough.

## 5. Databases

| Topic | When |
|---|---|
| RDBMS (Postgres, MySQL) | Default for business data: transactions, constraints, joins |
| Key-value store | Caches, sessions, rate limits, feature flags |
| Document store | Truly nested, schema-varying documents with little cross-document querying. Postgres `jsonb` often covers it |
| Wide-column store | Very high write throughput time-series/event data (tier L) |
| Graph database | Queries are mostly multi-hop relationships (recommendations, fraud rings). Postgres recursive CTEs handle small cases |
| SQL tuning | Always before scaling: indexes, `explain analyze`, avoid N+1, select needed columns |
| Denormalization | M+ for read-heavy views (counters, summary tables, materialized views) with a clear way to keep them correct |
| Federation (split DB by function) | L, when one domain's load hurts others |
| Sharding | L, after replicas and partitioning, when a single primary is measured at its write/storage limit. Choose the shard key carefully (tenant id is common) |

### Soft delete (`deleted_at`) without the two classic bugs (S+)

Archiving instead of deleting is the usual choice for business records (history, undo, audit). Adding the column is the easy part; two things break later.

1. **Unique constraints still see archived rows.** The admin archives SKU `A-100`, then re-adds it or re-runs the import: "SKU already exists". Make every business unique constraint partial, so it covers only live rows:

```sql
create unique index products_shop_sku_active
  on products (shop_id, sku) where deleted_at is null;
-- an upsert must name the same predicate, or Postgres refuses it
-- ("no unique or exclusion constraint matching the ON CONFLICT specification"):
insert into products (shop_id, sku, name) values ($1, $2, $3)
on conflict (shop_id, sku) where deleted_at is null do nothing;
```

   Supabase-js `upsert({ onConflict })` can't send that predicate: do the upsert in a Postgres function called by RPC. Prisma: if your version can't express a partial index in `schema.prisma`, add it in a `--create-only` migration and check later generated migrations don't drop it. MySQL has no partial indexes: add a stored generated column that is NULL when deleted (`active_sku varchar(64) as (if(deleted_at is null, sku, null)) stored`) and put the unique key on `(shop_id, active_sku)` (several NULLs are allowed). Or decide that re-adding means restoring the archived row, and make the form and the import do that.
2. **Some queries forget the filter.** Archived products still show in the menu, in reports, in the stock-value total, or can be ordered by id. Put `deleted_at is null` in **one place** every list, report and lookup goes through: a view (`create view active_products with (security_invoker = true) as select * from products where deleted_at is null`; `security_invoker` needs Postgres 15+ and keeps RLS applying on Supabase) or one repository function / Prisma client extension. Not in the table's SELECT RLS policy: on Postgres 16 that makes the archiving `UPDATE … SET deleted_at = now()` itself fail with "new row violates row-level security policy" (with or without `RETURNING`); if you need it there, archive through a `security definer` function that checks the caller. Only screens that must show history (an old order's lines, the audit log, the admin's "archived" tab) read the table directly, on purpose. Search indexes drop archived rows too (`search-engineer`).

Tested on Postgres 16 (archive then re-add works, a second live copy is refused, the upsert without the predicate is refused, the `security_invoker` view still applies the table's RLS, the SELECT-policy filter blocks archiving) and MySQL 8.4 (the generated-column key).

### Lost updates: two people edit the same record (S+)

Two staff open the same product. One changes the price, the other fixes the description and saves two minutes later: the second save writes back the old price, and nobody notices. Records that more than one person edits carry a version:

```sql
alter table products add column version int not null default 1;
-- the form sends back the version it loaded
update products set name = $3, price = $4, version = version + 1
where id = $1 and version = $2;
-- 0 rows updated: someone else saved first -> 409 "changed by someone else, reload"
```

The API returns 409 and the form shows the newer values; it never retries the save silently. (Comparing `updated_at` works the same way if it is set by the database on every update. HTTP APIs can carry the version in `ETag` / `If-Match`.) Counters and stock never use read-modify-write (`qty = loaded.qty - 1` in the app): use `set qty = qty - 1 where id = $1 and qty >= 1` in one statement, and treat 0 rows as "not enough". Prisma: `updateMany({ where: { id, version }, data: { ..., version: { increment: 1 } } })` and check `count`.

### IDs: what the key is, what the user sees (S+, hard to change later)

- **Primary key:** `bigint generated always as identity`, or a time-ordered UUID (v7) when ids are made outside the database or merged across systems. Random UUIDv4 keys on very large tables scatter inserts across the index.
- **In URLs and APIs:** not a guessable sequence. `/orders/1043` tells a competitor the order volume and invites trying 1042; use a UUID or a separate random public id. Access is still checked on every request (`security-engineer`); an unguessable id is not permission.
- **Human-readable numbers** (order #, invoice #, receipt #): a separate counter per tenant (and per branch or year when needed), not the primary key. Gapless only where the law needs it (tax invoices: `erp-engineer`); otherwise gaps from cancelled transactions are fine.

Tested on Postgres 16 (a stale version updates 0 rows, the fresh one updates 1 and bumps it; the guarded decrement stops at 0).

## 6. Caching

| Topic | When |
|---|---|
| Client / CDN / web server / application / database caching | Cache as close to the user as correctness allows. Per-user data never in shared caches |
| Cache-aside | Default: read cache → miss → read DB → fill cache. Invalidate or set a TTL on write |
| Write-through | Writes go to cache and DB together; good when reads right after writes must be fresh |
| Write-behind | Writes hit the cache, DB later. Risk of data loss; avoid for important data |
| Refresh-ahead | Refresh hot keys before they expire; for predictable hot reads at scale |

Every cache needs an invalidation plan. Never cache money/stock/permission decisions.

## 7. Asynchronism

| Topic | When |
|---|---|
| Task queues (jobs for workers) | S/M: emails, image processing, exports, webhooks out |
| Message queues / pub-sub | M/L: several consumers for one event, decoupling modules/services |
| Back pressure | Whenever producers can outrun consumers: bounded queues, rate limits, reject with 429/503 early |
| Idempotent operations | **Always** for retried work, webhooks, payments, credits, sends. Unique event id + `on conflict do nothing`, or idempotency keys |

### Outgoing webhooks to customers' own systems (S+, SaaS/ERP selling to businesses)

"Notify our system when an order is created" is usually built as one `fetch` inside the request: no signature, and the event is lost if the receiver is down for a minute.
- **From a job, not the request:** write an `outbox` row in the same transaction as the change (the one shape `notifications-engineer` defines in sending-pipeline.md §2: `kind = 'webhook.order.created'`, `payload` with the event id and `org_id`), and let a worker deliver it. Don't add a second queue table per feature; the per-attempt delivery log below is a separate table (`webhook_deliveries`: event id, endpoint, attempt, status code, response excerpt, time). The target URL is checked against SSRF (`security-engineer`).
- **Signed:** a secret per subscriber (shown once, rotatable). Send the event id, a timestamp and `HMAC-SHA256(secret, timestamp + "." + body)` in headers, so the receiver can verify it and reject old timestamps (replays) and repeated event ids (duplicates). Document how to verify, with a sample.
- **Retries with backoff:** on a timeout or a non-2xx answer, retry with growing gaps (e.g. 1 min, 5 min, 30 min, 2 h, 6 h…) for about a day; a short timeout per attempt (e.g. 10 s). The same event id on every retry.
- **A delivery log the customer can see:** each attempt with time, status code and a short response excerpt, plus a "resend" button.
- **Auto-disable:** after N consecutive failed events (or a day of failures), disable the endpoint and email the customer's admin; they re-enable it after fixing, and can resend what was missed.

```js
// Signing (Node)
import { createHmac } from 'node:crypto';
const body = JSON.stringify(event);
const ts = Math.floor(Date.now() / 1000).toString();
const signature = createHmac('sha256', subscriber.secret).update(`${ts}.${body}`).digest('hex');
// headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': event.id, 'X-Webhook-Timestamp': ts, 'X-Webhook-Signature': `sha256=${signature}` }
```

The receiving side recomputes the HMAC over the raw body and compares with `crypto.timingSafeEqual`; header names are your choice, document them.

## 8. Communication

| Topic | When |
|---|---|
| HTTP / REST | Default for public and most internal APIs |
| RPC / server actions | Same-app calls from the UI (framework server actions, tRPC) |
| gRPC | Internal high-throughput service-to-service calls (L) |
| GraphQL | Many clients needing very different shapes of the same data. Adds caching and authorization complexity |
| TCP vs UDP | UDP only for realtime media/games where loss is acceptable; use WebSockets/SSE for app realtime |
| Live updates (order status, dashboards, chat) | Polling every few seconds at S; SSE for one-way server-to-browser updates; on serverless hosts a managed realtime service (Supabase Realtime, Pusher, Ably) since functions can't hold connections; your own WebSockets (Socket.IO) only on a long-running host, with sticky sessions or a shared adapter once there are several instances |

## 9. Performance anti-patterns (check for these in reviews)

| Anti-pattern | Symptom | Fix |
|---|---|---|
| Busy database | DB CPU high from logic in queries/procs or unindexed scans | Indexes, move heavy computation out, summary tables |
| Busy frontend | One process does request handling and heavy work | Move heavy work to background jobs |
| Chatty I/O | Many small calls (N+1, per-row fetches) | Batch, join, nested selects |
| Extraneous fetching | `select *`, loading whole tables, no pagination | Select needed columns, limit, paginate |
| Improper instantiation | New DB/HTTP client per request | Reuse clients, pooling |
| Monolithic persistence | One store for very different workloads (OLTP + analytics + logs) | Separate analytics/logging store at M+ |
| No caching | Same expensive read repeated | Cache-aside with invalidation |
| Noisy neighbor | One tenant/job starves others | Per-tenant limits, separate queues/workers |
| Retry storm | Everyone retries a failing dependency at once | Timeouts, exponential backoff + jitter, retry caps, circuit breaker |
| Synchronous I/O | Request thread waits on slow external work | Async/background job, timeouts |

## 10. Monitoring

| Kind | Minimum at tier S | Add at M+ |
|---|---|---|
| Health / availability | Health endpoint + uptime check | Synthetic checks of key user flows |
| Performance | Request latency + error rate | p95/p99 per endpoint, slow query log, queue depth |
| Security | Auth failures, admin actions | Anomaly alerts |
| Usage | Basic product analytics | Per-tenant usage, cost per feature |
| Instrumentation, visualization & alerts | Structured logs with request ids; alerts on what users feel | Tracing across services, dashboards, on-call |

## 11. Cloud design patterns (overview; most are tier M/L)

**Messaging**
- Queue-based load leveling — buffer spikes through a queue (M).
- Competing consumers — several workers on one queue (M).
- Publisher/subscriber — one event, many consumers (M/L).
- Priority queue — urgent jobs first (M).
- Pipes and filters — a chain of processing steps (M).
- Async request-reply — accept now (202), the client polls or is notified (S/M).
- Claim check — put big payloads in storage, pass a reference (M).
- Choreography — services react to events, no central coordinator (L, hard to debug).
- Sequential convoy — ordered processing per key, e.g. per customer (M/L).
- Scheduler agent supervisor — coordinate multi-step work with recovery (L).

**Data management**
- Cache-aside — see Caching.
- Materialized view — precomputed read models (M).
- Index table — secondary lookup tables (M).
- Static content hosting — serve static files from storage/CDN (S).
- Valet key — signed URLs for direct upload/download (S, e.g. storage signed URLs).
- Event sourcing — the event log is the source of truth (L, only when audit/replay is a core requirement).
- CQRS — separate read and write models (L; light version = summary tables).

**Design and implementation**
- Strangler fig — replace a system piece by piece (any tier, for migrations).
- Anti-corruption layer — adapter around a messy external/legacy system (S+).
- Backends for frontends — an API per client type (M/L).
- Gateway routing / offloading / aggregation — one entry point for many services (L).
- External config store — config outside the code (S+ via env/secret store).
- Sidecar, ambassador — helpers next to a service (L, platform level).
- Leader election — one instance does a singleton job (M, or use the platform's cron).
- Compute resource consolidation — combine small workloads to cut cost (M).
- Pipes & filters — see Messaging.

**Reliability**
- Retry — with backoff, jitter and a cap (S+).
- Circuit breaker — stop calling a failing dependency for a while (M).
- Bulkhead — isolate resources so one failure doesn't sink everything (M).
- Throttling / rate limiting — protect the system and costs (S+ on expensive endpoints).
- Health endpoint monitoring (S+).
- Compensating transaction — undo steps of a multi-step process that can't be one DB transaction (M/L, e.g. sagas).
- Deployment stamps, geodes — copies of the whole stack per region/customer group (L).
- High availability — redundancy for the critical path (M+).

**Security**
- Federated identity — use an identity provider (Supabase Auth, Auth0, Clerk) instead of custom auth (S+).
- Gatekeeper — a dedicated layer that validates requests before they reach services (L).
