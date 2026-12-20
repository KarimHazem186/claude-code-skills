# Admin tables, exports, dashboard numbers, privacy of the admin, phone and RTL

Read this before building or reviewing an admin list or data table, an admin search box, a CSV/Excel export, dashboard KPIs ("today's orders", revenue, average order), or when the admin is slow, indexed by Google, or broken on a phone or in Arabic. Index and query tuning belong to `speed-engineer`, search matching to `search-engineer`, looks to `ux-designer`. Library APIs change: check current docs.

---

## 1. Server-side tables

**Rule:** the browser receives one page of rows plus a total, never the whole table.

- **Query:** `findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize, skip: page * pageSize, select: {…shown columns…} })` + `count({ where })` (Prisma); `.select('id,status,total,created_at', { count: 'exact' }).range(from, to)` (Supabase; `count: 'estimated'` for big tables); `.find(filter).sort({ createdAt: -1, _id: -1 }).skip().limit().select()` + `countDocuments` (Mongoose). Cursor pagination on both sort keys (`where (created_at, id) < ($lastCreatedAt, $lastId)` in SQL; Prisma `cursor: { id }, skip: 1` with the same orderBy) for very large or infinite lists.
- **Stable sort:** always add the id as a tie-breaker, or rows jump between pages.
- **Cap the page size on the server** (e.g. max 100) whatever the client sends.
- **Filters, sort, search and page in the URL** (`?status=paid&from=2026-12-01&page=3`): shareable links, back button works; parse and validate them on the server (allowed sort columns only).
- **TanStack Table** in manual mode: `manualPagination: true`, `rowCount` (or `pageCount`), `state.pagination` + `onPaginationChange`, and `manualSorting` / `manualFiltering` when the server sorts and filters. MUI DataGrid: `paginationMode="server"`, `rowCount`. Check current docs for your version.
- **Indexes** for the admin's common filters (`orders(status, created_at desc)`, `orders(customer_id, created_at desc)`, branch first at Operations level) → `speed-engineer`.
- **Search box:** debounced, server-side, Arabic normalization and trigram/full-text matching → `search-engineer`. Admin search never returns columns the role can't see.
- **Role-aware columns:** a cashier's orders list doesn't include customer emails or profit; build the `select` from the role.
- **Loading:** skeleton rows, keep the old page visible while the next loads; empty state ("No orders today"), error state with retry.

## 2. Exports

- **Owner-only for personal data** (`customers.export`); orders-only exports may be manager. Logged as an audit row (`customers.export`, filter, row count) without the data itself.
- **Explicit column list** in the export query; never `select *`, never password hashes, reset tokens, OTPs, internal notes about other staff.
- **Size:** stream the CSV from a route handler (`ReadableStream`, batches of 1,000 by cursor) for up to a set limit (e.g. 50,000 rows); larger → a background job that writes a file to private storage and sends a short-lived signed link. Never build the file in the browser from data fetched for the table.
- CSV safety: prefix cells starting with `=`, `+`, `-`, `@` with `'` (spreadsheet formula injection); UTF-8 with BOM so Excel shows Arabic correctly.
- Exports aren't cached publicly (`Cache-Control: private, no-store`).

## 3. Dashboard KPIs that match the database

- **From the DB, not from analytics events.** Orders count, revenue, average order value, top products: SQL aggregates on orders/order items. Funnels, visitors and conversion → `analytics-engineer`.
- **Business time zone for days:** compute day bounds in the business zone, compare in UTC.
  ```sql
  -- today's paid revenue, Cairo day
  select coalesce(sum(total_piasters), 0) as revenue, count(*) as orders
  from orders
  where status in ('paid', 'delivered')                       -- ONE shared definition of "counts as revenue"
    and created_at >= (date_trunc('day', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo')
    and created_at <  ((date_trunc('day', now() at time zone 'Africa/Cairo') + interval '1 day') at time zone 'Africa/Cairo');
  ```
  A report range from the filter (`?from=2026-12-01&to=2026-12-20`, both `YYYY-MM-DD`) works the same way and includes the whole end day: `created_at >= ($1::date::timestamp at time zone 'Africa/Cairo') and created_at < (($2::date + 1)::timestamp at time zone 'Africa/Cairo')`. `created_at <= to` drops the last day; validate `from <= to` and a maximum length. The picker side is in `ux-designer` (forms-inputs.md 3d).
  Group by day with `date_trunc('day', created_at at time zone 'Africa/Cairo')`. Mongo: `$dateTrunc` with `timezone: 'Africa/Cairo'`. In JS, don't use `new Date().setHours(0)` on a UTC server.
- **One definition of revenue** in one function/view, used by the dashboard, the daily report and the export: which statuses count, refunds subtracted once (net) or shown separately, delivery fees and tax in or out, stated on the screen.
- **Money as integers** (piasters/cents); format only for display.
- **Verify:** a hand-written SQL sum for one Cairo day equals the dashboard number; when it doesn't, check time zone, statuses, refunds counted twice, float rounding, test orders.
- Heavy queries: cache for a short time (30–300 s) per role on the server, or a materialized view / daily summary table refreshed by a job; never in a public CDN cache.

## 4. The admin is private

- `export const metadata = { robots: { index: false, follow: false } }` in the admin layout (or `X-Robots-Tag: noindex` header), not in `sitemap.xml`, optionally `Disallow: /admin` in robots.txt (it doesn't hide the URL; it only asks crawlers not to fetch it, so it's not protection).
- Non-staff get 404 (or the staff login), not a page shell with a spinner.
- Admin responses and API data: `Cache-Control: private, no-store`; no ISR/static generation of admin pages with data; no CDN caching rules covering `/admin` or `/api/admin`.
- Rate limit on the staff login and on export routes (`security-engineer` for the mechanism).

## 5. Phone, Arabic and RTL

- `dir="rtl"` and `lang="ar"` on the admin root when Arabic; logical CSS (`ms-`/`me-`, `start`/`end`, Tailwind `rtl:` variants); the drawer opens from the right in RTL.
- **A visible menu button on small screens** (the sidebar hidden with `hidden md:block` and no toggle is the classic bug); the button has an accessible label in both languages.
- Wide tables: horizontal scroll inside a container, or cards per row on phones with the 3–4 key fields and an actions menu.
- Numbers and dates: `Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP' })`, dates in the business time zone; keep order numbers and phone numbers left-to-right inside RTL text (`dir="ltr"` span / `<bdi>`).
- Big touch targets for cashier/kitchen screens; confirmation dialogs readable on a phone.
- Looks, spacing and components → `ux-designer`.
