# Multi-tenant: several shops (clinics, schools…) on one app

Read this when one deployment serves several independent businesses (a SaaS where each merchant has a shop, a platform for many clinics or restaurants), or when reviewing one, or when a shop leaves and wants its data exported or deleted. "Shop" below means the tenant; use `org_id`, `tenant_id` or `shop_id`, whichever the project already has. Scoping every query and RLS policy by the tenant (SKILL.md Step 4, item 5) is the start, not the whole job: the leaks below happen even when every `select` has `where shop_id = …`. With no RLS (Prisma/Express/MySQL, Mongoose), section 0 is how the scoping is enforced instead of remembered.

## 0. Enforcing the shop id without RLS (Prisma, other ORMs)

"Every query filters by `tenantId`" fails the first time someone forgets. Build all tenant data access from one scoped client, and close its known holes:

```js
// src/db/tenant.js — every route, job and script gets its client from here
import { PrismaClient } from '@prisma/client';
const base = new PrismaClient();
const TENANT_MODELS = new Set(['Employee', 'Payslip' /* every model with tenantId; the schema test checks this */]);
export function forTenant(tenantId) {
  if (!Number.isSafeInteger(tenantId) || tenantId <= 0) throw new Error('NO_TENANT'); // never falls back to unscoped
  return base.$extends({ query: { $allModels: { async $allOperations({ model, operation, args, query }) {
    if (!TENANT_MODELS.has(model)) return query(args);
    const a = { ...args };
    assertScopedConnects([a.data, a.create, a.update]);            // hole (c)
    if (/^update/.test(operation)) assertNoTenantChange(a.data);    // update data can't move a row
    if (operation === 'upsert') assertNoTenantChange(a.update);
    if (operation === 'create') a.data = { ...a.data, tenantId };
    else if (operation === 'createMany' || operation === 'createManyAndReturn') a.data = [].concat(a.data).map((d) => ({ ...d, tenantId }));
    else if (operation === 'upsert') { a.where = { ...a.where, tenantId }; a.create = { ...a.create, tenantId }; }
    else a.where = { ...a.where, tenantId };                        // find*, update*, delete*, count, aggregate, groupBy
    return query(a);
  } } } });
}
const isPlain = (o) => o !== null && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype;
function assertNoTenantChange(data) {
  for (const d of [].concat(data ?? [])) if (isPlain(d) && ('tenantId' in d || 'tenant' in d)) throw new Error('TENANT_IMMUTABLE');
}
function assertScopedConnects(node) {                              // nested connect/set must use the compound key
  if (Array.isArray(node)) return node.forEach(assertScopedConnects);
  if (!isPlain(node)) return;                                      // skips Dates, Decimals, scalar { set: 'x' } values
  for (const [k, v] of Object.entries(node)) {
    if (k === 'connect' || k === 'set' || k === 'connectOrCreate')
      for (const w of [].concat(v)) if (isPlain(w) && !(w.tenantId_id || w.where?.tenantId_id)) throw new Error(`UNSCOPED_${k.toUpperCase()}`);
    assertScopedConnects(v);
  }
}
```

- **The tenant comes from the verified session** (Express middleware resolves membership, section 1, and builds `req.db = forTenant(id)`; `AsyncLocalStorage` if deep code needs it) or is passed explicitly. No tenant means an error, never an unscoped query. Creates through `forTenant` use scalar foreign keys (`employeeId`), not relation-style `connect` with no scalar (Prisma then asks for `tenant` and fails).
- **Update data never changes the tenant.** Without the `TENANT_IMMUTABLE` check, `update({ where: { id }, data: req.body })` with `tenantId` in the body moved the employee into the other tenant, and the composite relation's default `onUpdate: Cascade` moved its payslips with it (tested). Pick fields from the body anyway (`security-engineer`).
- **The holes the extension doesn't see, each with its own rule:**
  - (a) **`$queryRaw` / `$executeRaw` skip it** (tested: a scoped client's `$queryRaw` returned both tenants' rows). Keep raw SQL in one reviewed folder (`src/db/raw/`), every statement takes `tenant_id` as a bound parameter, and a CI grep fails on raw SQL elsewhere and on `$queryRawUnsafe` anywhere (`code-quality`, conventions).
  - (b) **`findUnique({ where: { id } })`**: the extension adds `tenantId` to the unique `where`, which Prisma 5+ accepts (tested: another tenant's id returns `null`, `update` on it throws `P2025`). On an older Prisma, query by `@@unique([tenantId, id])` or use `findFirst`.
  - (c) **Nested `connect: { id }` is not filtered, and the composite foreign key doesn't stop it** (tested: tenant A's `employee.update({ data: { payslips: { connect: { id } } } })` with tenant B's payslip id *moved B's payslip into A*, rewriting its `tenantId`). The guard above refuses a bare id; connect with `{ tenantId_id: { tenantId, id } }`. Composite relations still matter for direct writes: `@relation(fields: [tenantId, employeeId], references: [tenantId, id])` plus `@@unique([tenantId, id])` on the target (tested: a payslip for another tenant's employee fails with `P2003`). Section 3 has the SQL form.
  - (d) **BullMQ workers and cron have no request:** load the stored record, then `forTenant(record.tenantId)` (section 5). An interactive `$transaction` on the scoped client stays scoped (tested).
  - (e) **One unscoped `platformDb`** for platform screens, migrations and cross-tenant jobs, importable only from `src/platform/**` (ESLint `no-restricted-imports`, `code-quality`).
  - (f) **S3 and other object storage have no policy engine here:** the server builds every key as `tenants/{tenantId}/…` itself, and before signing a GET it loads the file row by `(tenantId, fileId)`. It never signs a key the browser sent.
  - (g) **Report builders and exports** take column and filter names from an allowlist; the server adds the tenant filter outside the user's filter tree, never as one of its editable conditions.
- Test it with two look-alike tenants (`qa-engineer`) and a schema test that every model has `tenantId`, every `@@unique` includes it and every relation between tenant models is composite.

Tested with Prisma 6.19 on MySQL 8.4 (scoped reads, `count`/`aggregate`/`groupBy`, `findUnique`, `update`, `updateMany`, composite FK, raw-SQL hole, nested-connect hole and guard, `tenantId` in update data refused, scalar `{ set }` allowed, interactive transaction). `$queryRawTyped` (TypedSQL) and Prisma 7+ were not run. Prisma 7+ moved to driver adapters and a `prisma.config.ts`; the `$extends` query API is the same idea, but check the current docs for your version.

## 1. Where the shop id comes from

- **Resolve the shop on the server**, from the host (`myshop.example.com` or a custom domain looked up in a `shop_domains` table), or from the signed-in user's membership. Never from a `shopId` in the body, query string or a header the browser sets.
- A staff member who belongs to two shops picks the active shop; the server checks the membership on every request, not just when the shop was picked.
- **Two tabs, two shops:** keep the active shop in the URL (`/t/{slug}/…` or the subdomain), not in a cookie or session value that one tab can change under another. Otherwise a form opened for shop A in tab 1 is saved into shop B after tab 2 switched, and the membership check passes because the user belongs to both. Every mutation is checked against the shop in its own URL. Client cache keys (TanStack Query, SWR) start with the shop id and switching clears the client cache; a JWT that carries a shop claim is re-issued on switch, and the server still re-checks membership.
- Custom domains: store each domain once (`unique (domain)`), verified before it is used (the user adds a DNS record; `devops-engineer` handles DNS and TLS).

## 2. Unique constraints are per shop

A global unique constraint leaks that a value exists in another shop ("this coupon code is taken") and blocks the second shop from using it.

```sql
-- wrong: one shop's "SUMMER10" blocks every other shop
alter table coupons add constraint coupons_code_key unique (code);

-- right
alter table coupons add constraint coupons_shop_code_key unique (shop_id, code);
```

Same for product slugs, SKUs, invoice and order numbers (a per-shop counter, not a global sequence, if numbers are shown to customers), staff emails inside a shop, category names. Prisma: `@@unique([shopId, code])`. Truly global values stay global: user login emails, custom domains, provider account ids.

With soft delete, these per-shop unique constraints become partial (`… where deleted_at is null`), or re-adding an archived SKU fails: patterns.md, "Soft delete".

## 3. Foreign keys carry the shop id

With only `product_id` an order line can point to another shop's product when an id comes from the request. Make the shop part of the key so the database refuses it:

```sql
alter table products add constraint products_shop_id_id_key unique (shop_id, id);

alter table order_items
  add constraint order_items_product_fk
  foreign key (shop_id, product_id) references products (shop_id, id);
```

## 4. Caches, files and search indexes start with the shop id

- **Cache keys:** `shop:{shopId}:menu`, never `menu`. A cache key without the shop serves shop A's prices to shop B. Next.js `unstable_cache` / `revalidateTag`: put the shop id in the key parts and the tag.
- **Storage paths:** `shops/{shopId}/products/...`, and the storage policy checks that prefix against the user's membership.
- **Search indexes and embeddings:** filter by shop on the server (`search-engineer`, `ai-features-engineer` own the details).
- **Rate limits and quotas:** per shop as well as per user, so one shop's traffic or AI usage can't starve the others (noisy neighbor). Plan limits (projects, members, invoices a month) are checked on the server in the same transaction as the insert, never only by hiding a button; the entitlements function and the downgrade rule are `payments-engineer`'s.

## 5. Jobs, cron and webhooks

These usually run with the service role, which skips RLS, so the code must scope by hand.

- A job loads the record by its id and takes the shop from **the stored record**, never from the job or webhook payload.
- A cron job that loops over shops runs each shop separately (one failing shop doesn't stop the rest) and every query inside it filters by that shop.
- **Per-merchant payment webhooks:** when each shop has its own Paymob/Stripe account, give each shop its own webhook URL (`/api/webhooks/paymob/{shopId}`) and verify the signature with **that shop's** secret. Then check that the order in the payload belongs to that shop. One global secret for many merchants lets a payment in shop A mark an order paid in shop B. Payment details are `payments-engineer`'s.
- **Each shop's own provider keys** (payment, SMS, WhatsApp, courier): stored encrypted per shop (AES-256-GCM in the app with a key version: `security-engineer` exposure-and-platform.md section 13), server-only, never returned to the browser after saving (show only the last 4 characters).

## 6. Admin, exports and support

- The platform owner's "all shops" view is a separate role and separate screens, not a missing filter on the shop screens.
- Exports, reports and KPIs filter by shop on the server.
- Support access to a shop's data follows `admin-dashboard`'s rules (access-and-roles.md §7b: read-only, reason, time limit, audited). In B2B, where every user is the shop's own staff, platform staff are a separate identity (their own table and 2FA, never a membership in the shop); access to shop X is switched on or approved by X's owner, expires on its own, can't reveal encrypted fields or export, and shows in **the shop's own** audit log as "Platform support".
- **Restoring one shop** ("we deleted our March data") copies only that shop's rows and storage prefix back from a side restore; never roll the whole database back for one shop (`devops-engineer`, operations, restore).

## 7. A shop leaves: export, grace period, deletion

A clinic or shop cancels and asks for "all our data", then for deletion. Without a plan, someone hand-writes export queries on production (and can pull another shop's rows into the file) or deletes the shop row, which fails on foreign keys or cascades into a mess, while files, search entries and backups keep the data.

- **Export is an owner-only background job.** It takes `shop_id` from the job, and every query filters on that column directly (never through a join that could cross shops). It writes one CSV (Excel-friendly, UTF-8 with BOM for Arabic) or JSON file per table plus the shop's storage folder (`shops/{shopId}/…`) into one zip in private storage, sent as a short-lived signed link, and the export is written to the audit log. The same job serves "export everything" while the shop is still a customer.
- **Cancellation starts a grace period.** The shop goes `suspended`: staff can sign in read-only and export, nothing new is sold or sent. The period is stated in the terms (e.g. 30–90 days) and reminders go out before it ends. A trial or subscription that simply lapses follows the same path, so unpaid shops don't sit in the database forever.
- **Then a deletion job**, after the grace period and with a last export offered: delete the shop's rows table by table in dependency order (children first), its storage prefix, its search-index and vector entries, its cache keys, and its provider keys; record it in the deletion log so a restored backup re-applies it. Backups age out on their normal schedule.
- **What is kept:** records the law makes you keep (your own invoices to the shop for its subscription; check with the accountant) stay, detached from the deleted data. Records the shop must keep for its own customers (its sales invoices) are the shop's duty: that is why it gets the export first. Retention, the processor role and what the terms say are `privacy-legal`'s.
- Test it on a seeded staging shop next to another shop: after deletion, no row with that `shop_id`, no file under its prefix, and the other shop untouched.

## 8. Selling the same app to several businesses: shared, copy per client, or on-premise

"A client wants the ERP with his name and logo on his own server", "three companies each want different features". Decide the shape once, before the second client:

| Option | When | What it costs you |
|---|---|---|
| **One shared multi-tenant deployment** (sections 0-7), per-tenant branding (logo, colors, custom domain) and feature flags | Default for most SaaS; small clients | Tenant isolation must be right; one deploy updates everyone |
| **One codebase, deployed once per client** (own DB, env and domain) | A client needs data separation by contract, its own region, or a very different load | Every migration and release runs on every copy from **one** pipeline (a list of clients, same version everywhere); monitoring and backups per copy |
| **On-premise** (on the client's server) | The client insists, or the law or contract keeps data inside their network | Backups, updates, security patches and the server become **the client's duty**; you need remote update access and a support and update contract. Price it that way |

- **Never fork the code per client.** Client differences live in config, settings and feature flags (patterns.md, feature flags) in one codebase; a branch per client stops getting fixes within months. A feature one paying client asks for is built behind a flag for everyone, or priced as custom work (`product-manager`).
- **Stopping a client who doesn't pay is a contract question for a lawyer**, not a hidden kill switch. A licence that expires on a stated date with warnings first, or ending updates and support, is set by the contract; secretly disabling software that runs a client's business, or making their data unreadable, can expose you legally. Their data stays exportable either way.
- **Who owns what is written in the contract:** the client owns its data (and gets a full export on exit, section 7); who owns the code and any custom work, and whether the client gets the source, are stated there too (`privacy-legal` points to a contract lawyer).

## Review checklist

- [ ] With no RLS: one scoped client (`forTenant`) that throws with no tenant; raw SQL in one folder with a CI grep; `findUnique` and nested `connect` use the tenant; one lint-restricted platform client; storage keys built and checked on the server
- [ ] The active shop lives in the URL, client caches are keyed by it
- [ ] The shop comes from the host or membership on the server, never from the request
- [ ] Every business unique constraint includes the shop id
- [ ] Foreign keys between shop-owned tables include the shop id
- [ ] Cache keys, storage paths, search and vector filters include the shop id
- [ ] Jobs and webhooks take the shop from the stored record; per-shop webhook secrets when shops have their own provider accounts
- [ ] Per-shop rate limits or quotas on expensive features
- [ ] A leaving shop can export everything; suspended → grace period → deletion across tables, files and indexes, logged
