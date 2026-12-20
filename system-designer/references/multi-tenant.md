# Multi-tenant: several shops (clinics, schools…) on one app

Read this when one deployment serves several independent businesses (a SaaS where each merchant has a shop, a platform for many clinics or restaurants), or when reviewing one. "Shop" below means the tenant; use `org_id`, `tenant_id` or `shop_id`, whichever the project already has. Scoping every query and RLS policy by the tenant (SKILL.md Step 4, item 5) is the start, not the whole job: the leaks below happen even when every `select` has `where shop_id = …`.

## 1. Where the shop id comes from

- **Resolve the shop on the server**, from the host (`myshop.example.com` or a custom domain looked up in a `shop_domains` table), or from the signed-in user's membership. Never from a `shopId` in the body, query string or a header the browser sets.
- A staff member who belongs to two shops picks the active shop; the server checks the membership on every request, not just when the shop was picked.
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
- **Each shop's own provider keys** (payment, SMS, WhatsApp, courier): stored encrypted per shop, server-only, never returned to the browser after saving (show only the last 4 characters).

## 6. Admin, exports and support

- The platform owner's "all shops" view is a separate role and separate screens, not a missing filter on the shop screens.
- Exports, reports and KPIs filter by shop on the server.
- Support access to a shop's data follows `admin-dashboard`'s impersonation rules (read-only, reason, time limit, audited).

## Review checklist

- [ ] The shop comes from the host or membership on the server, never from the request
- [ ] Every business unique constraint includes the shop id
- [ ] Foreign keys between shop-owned tables include the shop id
- [ ] Cache keys, storage paths, search and vector filters include the shop id
- [ ] Jobs and webhooks take the shop from the stored record; per-shop webhook secrets when shops have their own provider accounts
- [ ] Per-shop rate limits or quotas on expensive features
