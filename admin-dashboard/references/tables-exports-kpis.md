# Admin tables, exports, dashboard numbers, privacy of the admin, phone and RTL

Read this before building or reviewing an admin list or data table, an admin search box, a CSV/Excel export or download, dashboard KPIs ("today's orders", revenue, average order), a live orders screen (kitchen, cashier, dispatch), or when the admin is slow, indexed by Google, or broken on a phone or in Arabic. Index and query tuning belong to `speed-engineer`, search matching to `search-engineer`, looks to `ux-designer`. Library APIs change: check current docs.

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
- **Role-aware columns:** a cashier's orders list doesn't include customer emails or profit; build the `select` from the role. The same hidden fields are removed from detail APIs, search, audit diffs, prints and exports (access-and-roles.md §2a).
- **Loading:** skeleton rows, keep the old page visible while the next loads; empty state ("No orders today"), error state with retry.

## 2. Exports

- **Owner-only for personal data** (`customers.export`); orders-only exports may be manager. Logged as an audit row (`customers.export`, filter, row count) without the data itself.
- **Explicit column list** in the export query; never `select *`, never password hashes, reset tokens, OTPs, internal notes about other staff.
- **Size:** stream the CSV from a route handler (`ReadableStream`, batches of 1,000 by cursor) for up to a set limit (e.g. 50,000 rows); larger → a background job that writes a file to private storage and sends a short-lived signed link. Never build the file in the browser from data fetched for the table.
- **Cells an accountant can sum, and no formula injection.** Each column declares its type (`money`, `int`, `date`, `text`); never guess from `typeof`, because node-pg returns `numeric`, `bigint` and `SUM()` as strings and Prisma returns `Decimal`/`BigInt`. **Only text cells** that start with `=`, `+`, `-`, `@`, tab or CR get a `'` prefix (spreadsheet formula injection); a valid number never does, or every refund and credit note (`-500.00`) becomes text and the accountant's sums are wrong. **Amounts are plain numbers with Latin digits and a dot** (`-1234.50`: integer piasters formatted once, no thousands separators, no `toLocaleString('ar-EG')`, no "ج.م"), with the currency in the header (`Amount (EGP)`). **Dates are `YYYY-MM-DD` in Africa/Cairo.** A totals row, when present, is the same integer sum the report shows. UTF-8 with BOM so Excel shows Arabic. Helper below (tested with node).
- **Arabic file names:** a raw Arabic name in `Content-Disposition` crashes the download (web `Response`: "Cannot convert argument to a ByteString"; Node `res.setHeader`: `ERR_INVALID_CHAR`). Send an ASCII fallback built from the date or number, plus the UTF-8 name: ``attachment; filename="sales-2026-12.xlsx"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`` (tested in both). Details in `ux-designer`.
- Exports aren't cached publicly (`Cache-Control: private, no-store`).

```ts
// lib/admin/export-csv.ts — columns: { key, header, type: 'money' | 'int' | 'date' | 'text' }
const DANGEROUS = /^[=+\-@\t\r]/
function moneyCell(v: number | bigint | string) {            // integer piasters → "-1234.50"
  const s = String(v)
  if (!/^-?\d+$/.test(s)) throw new Error(`BAD_MONEY ${s}`)  // "1,234" or "12.5" is a bug upstream
  const neg = s.startsWith('-')
  const d = (neg ? s.slice(1) : s).padStart(3, '0')
  return `${neg ? '-' : ''}${d.slice(0, -2).replace(/^0+(?=\d)/, '')}.${d.slice(-2)}`   // -50 → "-0.50" (Math.trunc would lose the sign)
}
function intCell(v: number | bigint | string) { const s = String(v); if (!/^-?\d+$/.test(s)) throw new Error(`BAD_INT ${s}`); return s }
function dateCell(v: Date | string) {                         // YYYY-MM-DD, Cairo day
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(v)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
function textCell(v: unknown) { const s = v == null ? '' : String(v); return DANGEROUS.test(s) ? `'${s}` : s }
const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
const FMT = { money: moneyCell, int: intCell, date: dateCell, text: textCell }

export function toCsv(columns: { key: string; header: string; type: keyof typeof FMT }[], rows: Record<string, any>[], totals?: Record<string, any>) {
  const line = (r: Record<string, any>) => columns.map((c) => quote(r[c.key] == null && c.type !== 'text' ? '' : FMT[c.type](r[c.key]))).join(',')
  const out = [columns.map((c) => quote(textCell(c.header))).join(','), ...rows.map(line)]
  if (totals) out.push(line(totals))                           // totals = the report's own integer sums
  return '\uFEFF' + out.join('\r\n') + '\r\n'
}
// Tested: money -50000 → -500.00, "-500" (string from pg) → -5.00, 123450n → 1234.50, -50 → -0.50, -5 → -0.05, 0 → 0.00;
// text '=HYPERLINK("http://x","y")' → '=HYPERLINK(…) and '-2+3' → '-2+3; dates 2026-12-19T22:30Z → 2026-12-20, 2026-07-01T21:30Z → 2026-07-02.
```
For `.xlsx` (exceljs, SheetJS): write amounts as numeric cells (piasters / 100) with a `0.00` number format, dates as `YYYY-MM-DD` text or real date cells, and apply the `'` rule only to string cells; check the library's current docs for cell types.

## 3. Dashboard KPIs that match the database

- **From the DB, not from analytics events.** Orders count, revenue, average order value, top products: SQL aggregates on orders/order items. Funnels, visitors and conversion → `analytics-engineer`.
- **Business time zone for days:** compute day bounds in the business zone, compare in UTC.
  ```sql
  -- today's net revenue, Cairo day, per currency: money in on the day it came in, refunds on the day they went out
  with day as (select (date_trunc('day', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo') as s,
                      ((date_trunc('day', now() at time zone 'Africa/Cairo') + interval '1 day') at time zone 'Africa/Cairo') as e)
  select currency, sum(amount)::bigint as net_revenue_piasters, count(*) filter (where amount > 0) as orders
  from (
    select o.currency, o.total_piasters as amount, o.paid_at as at   -- paid_at: set once when money came in (COD: cash collected at delivery)
      from orders o where o.paid_at is not null                      -- no status list (store-engineer pricing-stock-orders.md §5)
    union all
    select o.currency, -r.amount_piasters, r.created_at                                      -- the refund's own day
      from refunds r join payments p on p.id = r.payment_id join orders o on o.id = p.order_id
     where r.status = 'succeeded'
  ) x, day
  where x.at >= day.s and x.at < day.e
  group by currency;
  ```
  Tested on Postgres 16 (2026-12): today's two card orders (one at 23:30 Cairo, one after Cairo midnight that belongs to tomorrow), a COD order delivered today (`paid_at` set) and a 50.00 refund today → only the first and the COD counted, minus the refund; a shipped, not yet delivered COD order → not counted; USD on its own row.
  A report range from the filter (`?from=2026-12-01&to=2026-12-20`, both `YYYY-MM-DD`) works the same way and includes the whole end day: `created_at >= ($1::date::timestamp at time zone 'Africa/Cairo') and created_at < (($2::date + 1)::timestamp at time zone 'Africa/Cairo')`. `created_at <= to` drops the last day; validate `from <= to` and a maximum length. The picker side is in `ux-designer` (forms-inputs.md 3d).
  Group by day with `date_trunc('day', created_at at time zone 'Africa/Cairo')`. Mongo: `$dateTrunc` with `timezone: 'Africa/Cairo'`. In JS, don't use `new Date().setHours(0)` on a UTC server.
- **One definition of revenue** in one function/view, used by the dashboard, the daily report, the export **and `analytics-engineer`'s revenue sample**, stated on the screen: an order counts **on the Cairo day it was paid** (`paid_at`, set once by the store's order states: cash on delivery when the cash is collected at delivery), whatever its status later, with **no status list** (a list like `('paid','delivered')` silently drops partly refunded orders); the same query as `analytics-engineer`'s tracking reference; **a refund is subtracted on the refund's own date**, so a closed day never changes; amounts are **grouped by currency** (or converted with the rate stored on the order, never today's rate); delivery fees and tax in or out, said once. Gross sales by order date is a different number: label it if you show both.
- **Money as integers** (piasters/cents); format only for display.
- **Verify:** a hand-written SQL sum for one Cairo day equals the dashboard number; when it doesn't, check time zone, statuses, refunds counted twice, float rounding, test orders. Tested on Postgres 16: an order paid yesterday at 23:30 Cairo counts yesterday; an EGP order paid today (1,000.00) and a 300.00 refund today of yesterday's order → today 700.00, yesterday unchanged; a requested (unconfirmed) refund and a cancelled unpaid order → not counted; a delivered COD order in USD today is its own row.
- **When the owner suspects a cashier:** the exception report per cashier (short shifts, cash refunds, discounts asked, voids, no-sale drawer opens) is `erp-engineer`'s; this skill makes sure the POS writes those actions to the audit log ([audit-and-dangerous-actions.md](audit-and-dangerous-actions.md) §1) and that only the owner sees the report.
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
- Numbers and dates on screen (never in exports, see §2): `Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP' })`, dates in the business time zone; keep order numbers and phone numbers left-to-right inside RTL text (`dir="ltr"` span / `<bdi>`).
- Big touch targets for cashier/kitchen screens; confirmation dialogs readable on a phone.
- Looks, spacing and components → `ux-designer`.

## 6. Live order screens (kitchen, cashier, dispatch)

A kitchen or cashier tablet loses Wi-Fi or sleeps for a minute. Supabase Realtime (and a plain socket) doesn't replay what was sent while it was away, so those orders never appear and the customer waits. **Treat realtime as a "something changed" signal; the list always comes from the database.**

- **Refetch the open orders** (server-side, the same guarded query as the table) on every `SUBSCRIBED` status (first join and every rejoin), on the window `online` event, on `visibilitychange` back to `visible`, and on a 15–30 s poll as a backup. Merge rows into a map **by id**, so a refetch and an event for the same order never show it twice.
- **One channel per screen, removed in the effect cleanup** (`supabase.removeChannel(ch)`; sockets: `socket.off(...)` / `close()`). A `useEffect` that subscribes without cleanup opens a new channel per render: each order "dings" three times and the connection quota fills up. React StrictMode mounts twice in development, which shows this bug early. Channels are private with RLS and filtered to the staff member's branch from the session (`security-engineer`).
- **Sound:** browsers block `audio.play()` until the user has interacted with the page (the promise rejects with `NotAllowedError`). Put a "Start shift / ابدأ الوردية" button that plays a short sound once; catch the rejection and show "tap to enable sound". A page reload needs the tap again. Never ding on the first load; on a refetch, ding only for ids not seen before.
- **Screen on:** `navigator.wakeLock.request('screen')` where `'wakeLock' in navigator` (HTTPS only; check current browser support). The lock is released when the tab is hidden, so request it again on `visibilitychange`. Without it, the owner sets the tablet to never sleep (their step).
- **Show the state:** "last updated 14:32" and a red banner while disconnected or when the last successful fetch is older than the poll interval.

```tsx
'use client'
// One hook per live screen. fetchOpenOrders() calls a guarded server route/action (branch from the session).
export function useLiveOrders(supabase, branchId: string, fetchOpenOrders: () => Promise<Order[]>) {
  const [orders, setOrders] = useState<Map<string, Order>>(new Map())
  const [online, setOnline] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const seen = useRef<Set<string> | null>(null)       // null until the first load: no ding for orders already there
  const fetcher = useRef(fetchOpenOrders)             // latest fetcher in a ref: an inline arrow from the page
  fetcher.current = fetchOpenOrders                   // doesn't change `refetch`, so the channel isn't re-subscribed every render

  const refetch = useCallback(async () => {
    try {
      const rows = await fetcher.current()
      const isNew = seen.current ? rows.some((o) => !seen.current!.has(o.id)) : false
      seen.current = new Set([...(seen.current ?? []), ...rows.map((o) => o.id)])
      setOrders(new Map(rows.map((o) => [o.id, o])))   // the DB list replaces the screen: closed orders drop off
      setUpdatedAt(new Date()); setOnline(true)
      if (isNew) playDing()                             // playDing catches NotAllowedError and shows "tap to enable sound"
    } catch { setOnline(false) }
  }, [])                                                // stable: reads the fetcher through the ref

  useEffect(() => {
    const ch = supabase.channel(`orders:${branchId}`, { config: { private: true } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `branch_id=eq.${branchId}` }, () => refetch())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refetch()          // first join AND every rejoin: catch up on what was missed
        else setOnline(false)                           // CHANNEL_ERROR, TIMED_OUT, CLOSED
      })
    const onVisible = () => { if (document.visibilityState === 'visible') refetch() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refetch)
    const poll = setInterval(refetch, 20_000)
    return () => {                                      // cleanup: exactly one channel per screen
      supabase.removeChannel(ch)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refetch)
      clearInterval(poll)
    }
  }, [supabase, branchId, refetch])

  return { orders: [...orders.values()], online, updatedAt }
}
```
Supabase Realtime API names, private channels and filters: check the current docs for your `supabase-js` version (`postgres_changes` also needs the table in the `supabase_realtime` publication and a select policy for the staff role). Test: open the screen, turn Wi-Fi off, place two orders, turn it on → both appear within one poll, each dings once; navigate away and back 5 times → still one channel.
