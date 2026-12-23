---
name: speed-engineer
description: Keeps apps built with AI fast under real users. Covers the 5 things AI usually forgets — database indexes and N+1 queries, pagination, image optimization, caching, and skeleton loading — sized to how big the project really is. Use whenever you create or change anything that touches the database (tables, migrations, queries, Supabase, Postgres, MySQL, SQL Server, MongoDB, Mongoose, Prisma, Drizzle), a list/feed/table of records, data fetching or API routes, image upload or display, or loading states. Also use when the user says the app or a page is slow, laggy, hangs, or "takes time to load", asks to optimize performance, or asks to review/audit the project before launch, or asks how many users it can handle or wants a load test. Triggers include "speed", "performance", "slow", "load test", "1000 users", "بطيء", "تقيل", "بيهنج", "سرّع", "يستحمل كام يوزر".
---

# Speed Engineer: build apps that stay fast with real users

An app feels fast when one developer tests it with 10 rows. It slows down when 100+ real users and thousands of rows arrive. This skill makes you build — and review — for the real load, **without over-engineering a small project**.

Two principles drive every decision here:

1. **Right-size.** Every recommendation depends on the project's size tier (S / M / L). A 50-user MVP does not need Redis. A 50k-user app cannot live without indexes and caching. Never apply L-tier solutions to an S-tier project.
2. **Evidence, not guesses.** Read the code before claiming something is slow or fine. Measure before and after a fix when you can.

---

## Step 0 — Pick the mode

Decide from the user's request:

| Mode | When | What you do |
|---|---|---|
| **Build** | Writing or changing a feature that touches DB, lists, images, data fetching or loading UI | Apply the rules while writing, then run the self-check (end of this file) |
| **Audit** | "Review / audit / check performance / before launch / راجع المشروع" | **Read-only.** Produce the report, then ask which fix to start with |
| **Fix-slow** | "This page is slow / the app hangs" | Find the biggest bottleneck first, fix it, verify, then move to the next |
| **Load test** | "Will it handle 1,000 users at once? / load test / يستحمل كام يوزر" | Turn the number into requests per second, test a safe copy, fix what breaks first; see [references/load-testing.md](references/load-testing.md) |

If unclear, ask in one short line. When in Build mode for a small change, keep it light: do not run the full profile questions for a one-line edit (see Step 2).

---

## Step 1 — Map the project (read-only, quick)

Before deciding anything, look. Spend a few tool calls, not many.

- **Stack:** read `package.json` (and lockfile if needed). Note framework + **exact version** (Next.js / React / Vite / Remix / Nuxt / Express…), ORM or client (supabase-js, Prisma, Drizzle, raw `pg`), data-fetching library (TanStack Query, SWR, none), image handling (`next/image`, Supabase Storage, Cloudinary, plain `<img>`), hosting hints (`vercel.json`, `netlify.toml`, Dockerfile).
- **Database shape:** find the schema (`supabase/migrations/`, `prisma/schema.prisma`, Drizzle schema, SQL files). Count tables; note which ones will grow without limit (posts, messages, orders, logs, events, notifications…).
- **Existing profile:** check `CLAUDE.md` / `AGENTS.md` for a `## Performance profile` section (older profiles say just `Tier:`; that is the speed tier). If it exists, **use it and skip Step 2** unless the user says things changed.
- **Size signals:** number of tables and routes, presence of auth/multi-tenant, payments, uploads, realtime, admin dashboards, existing indexes, any analytics or row counts you can see. If a database MCP/CLI is available and the user allows it, row counts of the biggest tables are the strongest signal.

Write down (for yourself) a one-paragraph map: stack, versions, growing tables, current state of each of the 5 areas.

**Not plain Postgres/Supabase?** The examples in this file use Supabase. If the project uses **Prisma, Drizzle, MySQL/MariaDB, SQL Server or MongoDB (driver or Mongoose)**, read the matching sections of [references/stacks.md](references/stacks.md) before writing or reviewing code: same rules, the right syntax, and the audit script for that database.

---

## Step 2 — Ask the user about expected scale

The code shows what exists. Only the user knows how big it will get. Ask **once per project**, in **one round**, and only what the code could not answer.

**When to ask:** Audit and Fix-slow modes always (unless a saved profile exists). Build mode only when the change creates a new table, a new list/feed, image upload, or a new data-heavy page — not for small edits.

**Fix-slow is the exception to "ask first":** the user is in pain now, and the biggest bottleneck (no limit, N+1, missing index) is the same at every tier. So in Fix-slow, don't wait for answers: open your reply with the tier you're assuming and why (one line, from the size signals and Step 3's growth rule), fix the biggest bottleneck, and put the profile questions at the end so the *next* fixes are sized right.

**How to ask:** if an `AskUserQuestion` tool (or similar multiple-choice question tool) is available, use it — max 4 questions, each with 2–4 clear options (an "Other" free-text option is added automatically). If no such tool exists (e.g. Cursor), ask the same questions as a short numbered list in chat and wait for the answer.

Write the questions in **the user's language** (Arabic → Egyptian Arabic, keep technical words in English). Pick the most useful 3–4 of these, skipping any the code already answered:

1. **Users** — "How many users do you expect in the first 6 months?"
   Options: Under 100 (testing / MVP) · 100–1,000 · 1,000–10,000 · More than 10,000
2. **Biggest data** — "What's the biggest thing in your app that will keep growing?" (offer the actual growing tables you found, e.g. "posts", "orders", "messages") and/or "Roughly how many rows will it reach in a year?" Options: Under 10k · 10k–100k · 100k–1M · Over 1M
3. **Freshness** — "When data changes, how fast must other users see it?"
   Options: Instantly (chat, live prices, stock) · Within a minute is fine · Within an hour is fine · Mostly static content
4. **Images** — "How central are images?" Options: Barely any · Some (avatars, logos) · Many (products, posts, galleries) · The app is about images/media
5. **Budget / infra** — "Can we add paid or extra services (Redis, image CDN, Supabase Pro image transforms) if needed?"
   Options: Free tier only · A small monthly cost is OK · Whatever it needs
6. **Pain right now** (Fix-slow only) — "Which page or action feels slow?"
7. **Image quality** — ask this **whenever the work adds or changes image upload or image processing**, even in Build mode and even if you skip the other questions, unless the profile already has an answer. Don't pick for the user. "How should uploaded photos be saved?"
   Options:
   - **Best quality** — keep the original file at full quality, plus sharp WebP versions at quality 85–90 for display. Photos look exactly as taken; uses more storage.
   - **Balanced** — don't keep the original; save one resized WebP (long side 1600–2000px, quality 75–80) plus a small version for lists. Much less storage and slightly faster uploads; a careful eye may notice a small quality loss when zooming.

   If you can't wait for the answer (or the user doesn't choose), use **Best quality** and say so in one line.

If the user skips or says "I don't know": pick the tier from the size signals, **state your assumption in one line** ("I'll assume tier S: under 1,000 users"), and continue. Never block on this.

**Save the answers.** Offer to add (or update) this block in `CLAUDE.md` (or `AGENTS.md` if that's what the project uses) so nobody asks again:

```markdown
## Performance profile
- Speed tier: S | M | L  (decided YYYY-MM-DD)
- Expected users (6 months): …
- Biggest growing tables: … (~rows/year)
- Freshness needs: …
- Images: …
- Image quality: Best quality | Balanced
- Infra budget: …
- Always use the `speed-engineer` skill when touching DB queries/schema, lists, data fetching, images or loading states.
```

That last line matters: it keeps this skill active in future sessions, even when a request doesn't look like a "performance" task. In Audit mode, ask before writing it.

---

## Step 3 — Choose the tier

| Tier | Typical signals |
|---|---|
| **S** — MVP / small | < 1,000 users, biggest table < 100k rows, single region, free tier |
| **M** — growing product | 1,000–50,000 users, tables 100k–5M rows, real traffic daily |
| **L** — scale | 50,000+ users, tables in the millions, spikes, multiple services |

When signals disagree, choose by the **biggest growing table** and the **freshness needs**, not by today's user count.

**Size a growing table by where it will be in 12 months, not today.** Feeds, messages, orders, events and logs grow with usage, and pagination or index choices made now are painful to change later. If the user gives a growth rate, use it. If they only give today's count for a table that's already in real use, assume it grows about 5× in a year: 20k posts today → plan for ~100k → tier M for that table's pagination and indexes. Say this assumption in one line so the user can correct it. Tables that don't grow with usage (categories, plans, settings) never push the tier up.

If still in doubt between two tiers, choose the smaller one and note what to revisit when the app grows.

### What each tier needs

| Area | S | M | L |
|---|---|---|---|
| **1. Database** | Index every FK and every column used in WHERE / ORDER BY / JOIN of real queries. Zero N+1. Select only needed columns. | + composite indexes matching common filter+sort, check slow queries with `EXPLAIN ANALYZE`, `pg_stat_statements`/Supabase advisors | + partial/covering indexes, connection pooling, materialized views or summary tables for heavy aggregates, read replicas if needed |
| **2. Pagination** | Every list query has a `limit`. Offset pagination is fine. | Keyset (cursor) pagination for feeds / infinite scroll / big tables. Avoid exact `count(*)` on large tables. | Keyset everywhere that grows. Search via proper indexes (trigram / full-text) or a search service. |
| **3. Images** | Ask Best quality vs Balanced; resize to display versions on upload (WebP, 2× display width), lazy-load, width/height set | + generated thumbnails per size, responsive `srcset`/`sizes`, image CDN or storage transforms | + dedicated image CDN with long-lived cache, async processing queue for uploads |
| **4. Caching** | Framework/HTTP caching for public static data, client cache (`staleTime`) for repeated fetches. **No Redis for caching** (a rate limiter may use a database table or the platform's KV, see `security-engineer`). | + CDN/ISR for public pages, tagged revalidation on writes, cache expensive aggregates | + shared cache (Redis/KV) for hot data, cache stampede protection, precomputed results |
| **5. Loading UX** | Skeleton for every async view, empty + error states, no request waterfalls | + streaming / Suspense per section, optimistic updates for common actions | + prefetch on hover/viewport, performance budgets in CI |

The **S column is the baseline for every project**. M and L add to it.

---

## The 5 areas — rules, how to apply them, and how to verify

For every rule: apply it in Build mode; check it in Audit mode. Adapt code to the project's actual stack and version — **check the installed version's docs instead of assuming APIs**, especially for framework caching, which changes between major versions.

### 1. Database: indexes and N+1

**Why:** without an index, every lookup scans the whole table — invisible at 100 rows, painful at 100k. N+1 turns one page view into 100 round trips.

**Indexes — do:**
- Postgres and SQL Server do **not** index foreign keys automatically. Add an index on every FK column (`user_id`, `post_id`, `org_id`…). (MySQL's InnoDB does it for you; MongoDB has no foreign keys, so index the reference fields you query by. See references/stacks.md.)
- Index columns used in `WHERE`, `ORDER BY`, `JOIN`, and in **RLS policies** (e.g. `user_id = (select auth.uid())` → index `user_id`; the `(select …)` wrapper makes it run once per query, not once per row). An unindexed RLS column slows every query on that table.
- **Membership policies** (`org_id in (select org_id from members where user_id = auth.uid())`) get slow on big tables. Put the lookup in a `stable security definer` function that returns the user's org ids and call it once: `org_id in (select private.my_org_ids())`, with an index on `members(user_id, org_id)` (tested on Postgres 16, 200k rows: about 18 ms, or 3 ms with the explicit filter below, against 2.1 s for a per-row `(select is_member(org_id))`). Queries also filter explicitly (`.eq('org_id', orgId)`) so the planner can use the index. Measure with `explain analyze` run as the real role (`set local role authenticated` plus the JWT claims), not as the owner who bypasses RLS. Function rules (search path, who may execute it) are `security-engineer`'s.
- A lookup on `lower(email)` (or Prisma `mode: 'insensitive'`, which becomes `ILIKE`) can't use a plain index: add `create index … on users (lower(email))` and query `lower(email) = lower($1)` (an `ILIKE` can't use it either), use a `citext` column, or store the value already normalized (tested on Postgres 16: index scan).
- For a common "filter + sort" pattern, use one composite index in that order: `(user_id, created_at desc)` serves `where user_id = ? order by created_at desc`.
- **Multi-tenant apps:** every list or sort index leads with the tenant column: `(tenant_id, status, created_at desc, id desc)`, Prisma `@@index([tenantId, createdAt, id])`. The automatic FK index on `tenant_id` alone still sorts the tenant's whole table for each page (references/stacks.md §3).
- Add indexes through a **migration file**, never by hand only in a dashboard.
- **Soft-deleted tables (`deleted_at`):** unique indexes become partial (`… where deleted_at is null`) and the filter lives in one view or data function (not the SELECT RLS policy) (`system-designer`, references/patterns.md §5). **Mongoose:** a new default or `required` field doesn't change stored documents; backfill them ([references/stacks.md](references/stacks.md) §5).
- On a large table that is already in production, prefer `create index concurrently` (it must run outside a transaction — check how the project's migration tool handles that). On small tables a normal `create index` is fine.

```sql
-- FK + sort pattern used by the posts feed
create index if not exists posts_user_id_created_at_idx
  on public.posts (user_id, created_at desc);
```

**Indexes — don't:** index every column "just in case" (each index slows writes and uses space), or index low-variety columns alone (e.g. a boolean) unless it's a partial index for a rare value.

**N+1 — do:**
- Fetch related data in **one query**: a JOIN, Supabase nested select, Prisma `include`/`select`, Drizzle `with`, or a single `where id in (...)` batch.
- Watch for N+1 in the UI too: a list component where **each row** calls its own fetch.
- Select only the columns the page shows. No `select *` on wide tables or tables with large text/JSON columns.
- **N+1 writes too:** never insert or update rows one by one in a loop (an Excel import of 5,000 products with `await create()` per row takes minutes and times out on serverless). Write in batches of 500–1,000 rows (`supabase.from('products').insert(rows)`, Prisma `createMany`, Mongo `insertMany`/`bulkWrite`, multi-row `insert … values`), one transaction per batch. Long imports run as a background job with progress. Syntax per stack in [references/stacks.md](references/stacks.md).

```ts
// ❌ N+1: one query for posts, then one per post for the author
const { data: posts } = await supabase.from('posts').select('*').limit(20)
for (const p of posts) { await supabase.from('profiles').select('*').eq('id', p.user_id) }

// ✅ One query, only needed columns
const { data: posts } = await supabase
  .from('posts')
  .select('id, title, created_at, author:profiles(id, name, avatar_url)')
  .order('created_at', { ascending: false })
  .limit(20)
```

**High-frequency writes (driver live location, heartbeats, "last seen"):** never one row per ping forever (2 s × 50 drivers is millions of rows a week). Keep **one latest row per driver, upserted**, and ignore late pings: `insert … on conflict (driver_id) do update set lat = excluded.lat, lng = excluded.lng, is_mock = excluded.is_mock, recorded_at = excluded.recorded_at where driver_positions.recorded_at < excluded.recorded_at` (`recorded_at` is the phone's fix time, `is_mock` its mock-location flag). Don't index the columns that change (Postgres can then update in place, "HOT"). If a trail is needed, write a sampled history (e.g. one point per 30 s or per delivery) to a separate table with a retention delete job (e.g. 30 days, `privacy-legal` decides). The phone side (how often it sends, stopping off shift) is `mobile-engineer`'s; who may see positions is `security-engineer`'s.

**Verify:** run [`scripts/find-missing-indexes.sql`](scripts/find-missing-indexes.sql) (read-only) — it lists every FK without an index, biggest tables first, with a suggested `create index` for each, plus big tables read mostly by full scans (Postgres; for MySQL, SQL Server and MongoDB use their scripts from references/stacks.md). Copy only the indexes you need into a migration; never run them straight on production. Then run `explain analyze` on the main queries (look for `Seq Scan` on big tables → missing index). Count the queries a page makes (server logs / Network tab): it should not grow with the number of rows shown. On Supabase, check the Performance / Index advisors.

### 2. Pagination: never load everything

**Why:** `select *` with no limit sends thousands of rows to the browser — slow query, huge payload, frozen UI. It gets worse every day the table grows.

**Do:**
- **Every query that returns a list has a limit.** Default page size 20 (range 10–50), hard max 100 enforced on the server, not only in the UI.
- Always order by a **stable, unique** key (add `id` as a tie-breaker): `order by created_at desc, id desc`. Without it, rows repeat or go missing between pages.
- **Offset** pagination (page 1, 2, 3…) is fine for admin tables and small/medium data where users jump to page numbers.
- **Keyset (cursor)** pagination for feeds, infinite scroll, and big tables (tier M+): "give me 20 rows older than the last one I saw". It stays fast at page 1,000; offset does not.
- Filter and search **on the server**. Never download the whole table to filter it in JavaScript.
- Avoid exact `count(*)` on large tables for every page view; use an estimate (Supabase: `{ count: 'estimated' }`) or "Load more" without a total.

```ts
// ✅ Keyset: next 20 posts after the cursor (created_at + id of the last row shown)
let q = supabase
  .from('posts')
  .select('id, title, created_at')
  .order('created_at', { ascending: false })
  .order('id', { ascending: false })
  .limit(20)
if (cursor) {
  // The cursor comes from the browser: validate it before it goes into the filter string,
  // or a crafted value can add its own filters. Keep the timestamp string as-is
  // (re-formatting with toISOString() drops microseconds and skips rows).
  const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})?$/   // zone optional: plain `timestamp` columns come back without one (prefer `timestamptz`)
  const id = Number(cursor.id)
  if (!ISO_TS.test(cursor.created_at) || !Number.isSafeInteger(id)) throw new Error('Invalid cursor')
  // values are quoted because timestamps contain ':' and '+'
  q = q.or(`created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt.${id})`)
}
```

Make sure an index matches the order (`(created_at desc, id desc)`, or with the filter column first if there is one).

**Don't:** paginate tiny fixed lists (countries, 8 categories) — that's over-engineering.

**Verify:** open the page with the Network tab — the response should contain one page of rows, not the whole table. Seed or imagine 100k rows: would this query still return 20?

### 3. Images: keep the quality, serve the right size

**Why:** a 5–10 MB phone photo shown as a 300px card wastes bandwidth, kills mobile performance, and usually becomes the slowest thing on the page. Speed comes mainly from serving the right *size*. How much quality to trade for storage is **the user's choice** (Step 2, question 7): never decide it silently.

**Both options (always):** never serve the original in lists or feeds; never upscale; generate each version from the best copy you have, never from another compressed copy; keep colors right (convert to sRGB, don't strip the color profile); remove GPS location for privacy.

**Balanced** (if the user chose it): don't keep the original. Save one WebP (or AVIF) with the long side capped at 1600–2000px, quality 75–80, plus a small version for lists (~2× the displayed width). Everything below about serving sizes, `srcset`, lazy loading and validation still applies.

**Best quality** (if the user chose it, or didn't choose) — **Do:**
- **Keep the original.** Store the uploaded file at full quality. Remove GPS location for privacy; if that or fixing orientation means re-encoding, use a lossless method or quality 95+. Every smaller version is generated **from the original**, never from another compressed copy, so quality never degrades and better versions can be regenerated later.
- **Generate high-quality display versions** at upload time (or right before upload in the browser): convert to **WebP** (or AVIF) at **quality 85–90** (visually lossless). Never go below 85 to save bytes. Never upscale a small image.
  - **Full view:** long side ~2048–2560px (sharp on large and high-DPI screens).
  - **Cards/lists:** **2× the displayed width** for sharp retina screens (a 400px card → an 800px version).
  - Keep the color profile correct (convert to sRGB, don't strip it so colors look washed out).
  - Server: `sharp`. Browser before upload: canvas or a compression library. Or the storage provider's transforms (Supabase Storage image transformations require a paid plan — check before relying on them), Cloudinary, etc. Pick what fits the stack and the budget answer from Step 2; **ask before adding a dependency or a paid service**.
- **Serve the size that is displayed** with `srcset` so each screen gets a sharp version that isn't bigger than needed. The original is only for download or zoom, never for lists. Storing originals costs more storage: mention it to the user if they're on a free tier.
- Use the framework's image component when available (Next.js `next/image` with a correct `sizes` prop), otherwise `srcset` + `sizes`.
- Next.js 16+: `next/image` only serves the qualities listed in `images.qualities` (default `[75]`) and silently rounds any other `quality` to the closest one. For quality 85–90, add them (e.g. `qualities: [75, 85, 90]`) in `next.config` and pass `quality={85}`.
- Always set `width` and `height` (or aspect-ratio) so the layout doesn't jump.
- `loading="lazy"` for images below the fold. **Do not lazy-load the main above-the-fold image** (the LCP image) — mark it high priority instead (Next.js 15 and older: `priority`; Next.js 16+: `preload` or `loading="eager"`, since `priority` is deprecated there; plain HTML: `fetchpriority="high"`).
- Validate uploads: allowed types (jpg/png/webp/…), max upload size (e.g. 10 MB).
- **Images in S3 / R2 / other object storage:** serve them through a CDN in front of a private bucket (CloudFront with Origin Access Control on AWS), not from the bucket's own URL: closer to the user, cheaper egress, HTTPS. Write each version under a key that changes when the image changes (`<id>/<hash>-800.webp`) and upload it with `Cache-Control: public, max-age=31536000, immutable`; private files use short-lived signed URLs and `Cache-Control: private`. Access rules are `security-engineer`'s, bucket setup and cost `devops-engineer`'s.

**Don't:** generate five sizes for an app with three avatars (tier S with "barely any images"), or add an image CDN when the framework's built-in optimizer is enough.

**Verify:** Network tab → filter Img → check sizes and formats. Lighthouse → "Properly size images", "Serve images in modern formats", LCP.

### 4. Caching: don't ask the database the same question 1,000 times

**Why:** data that rarely changes (categories, settings, plans, public pages, counts) gets re-queried on every visit. Caching removes that load — but wrong caching shows stale or, worse, **another user's** data.

**First classify each piece of data:**

| Type | Examples | Strategy |
|---|---|---|
| Static / rarely changes | categories, plans, site settings, blog posts | Cache long (hours/days), revalidate on edit |
| Public, changes sometimes | product listings, public profiles, leaderboards | Cache short (seconds–minutes) or revalidate on write |
| Per-user | dashboard, cart, notifications | Client cache only (`staleTime`), never in a shared/CDN cache |
| Must be exact / real-time | balances, stock, payments, chat | **Do not cache** — use realtime subscriptions if needed. Many viewers of the same change (a live order board on 2,000 screens): Supabase `postgres_changes` checks RLS once per subscriber per event, so use Broadcast (or one server-side listener that fans out) and check the plan's realtime limits |

**Do (in this order — cheapest first):**
1. **Client cache:** with TanStack Query/SWR set a sensible `staleTime` so navigating back doesn't refetch everything. Deduplicate identical requests.
2. **Framework / HTTP cache** for public data: the framework's data cache / ISR / `revalidate`, or `Cache-Control` headers (`public, s-maxage=…, stale-while-revalidate=…`). **Check the installed framework version's caching docs** — defaults differ between versions (e.g. Next.js changed fetch caching defaults between 14 and 15).
3. **Shared cache (Redis / KV)** only for tier L, or tier M with a measured hot spot — and only after asking the user (it's a new service).

**Every cache needs an invalidation plan:** when the data is edited, revalidate the tag/path or update the client cache. A cache without invalidation is a bug waiting to happen. **Every write names what it refreshes** (otherwise "I saved it but the list didn't change", and users click Save again and create duplicates):
- Next.js server action: `revalidatePath('/[locale]/orders', 'page')` or the tag the list uses (`revalidateTag`; recent versions want a second profile argument and add `updateTag` for read-your-own-write in server actions; check the docs for the installed version). A write from a client component through an API route instead of a server action: `router.refresh()` afterwards so the server components re-render.
- TanStack Query: `onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.orders.all })`, with list and detail keys from one `queryKeys` file so the prefix matches. SWR: `mutate(key)`.
- Check it in a production build (`next build && next start`): dev mode often hides missing revalidation. Edit a row; the list updates without a reload.

**Never:** put user-specific or auth-dependent responses in a public/CDN cache (use `Cache-Control: private` or no-store), or cache money/stock values.

**Verify:** load the page twice — the second load should not hit the database for static data (check logs/Network). Edit the data — the change should appear within the intended time.

### 5. Loading UX: never show a blank screen

**Why:** a white screen for 2 seconds feels broken — users think the app hung. A skeleton in the final layout feels fast even when the data takes the same time.

**Do:**
- Every async view has **three states**: loading (skeleton), empty ("No orders yet" + next action), error (friendly message + retry). Never leave a blank area.
- Skeletons **match the final layout** (same sizes and positions) so nothing jumps when data arrives. Use the project's existing UI kit skeleton component if it has one.
- Show the page shell immediately and load sections independently: Next.js `loading.tsx` / `<Suspense>` boundaries per section, or per-component loading states. Don't make the whole page wait for the slowest query.
- **Kill waterfalls:** independent requests run in parallel (`Promise.all`), not one after another. Start fetching as early as possible (on the server, or in the route loader), not in a chain of nested `useEffect`s.
- Buttons that trigger a request show a pending state and are disabled to prevent double submits. For common, safe actions (like, toggle, add to list) consider optimistic updates with rollback on error (tier M+).

- **Core Web Vitals are more than LCP:** check **INP** (≤ 200 ms, taps react) and **CLS** (≤ 0.1, nothing jumps) in PageSpeed Insights field data; Lighthouse shows TBT instead of INP. On public pages, load pixels, tag managers and chat widgets with `next/script` `lazyOnload` or on first use (`afterInteractive`, the default, barely defers), keep `'use client'` small and lazy-load heavy components (charts, maps, editors), give media width/height, and load Arabic fonts with `next/font` and only the needed subsets. Details in [references/web-vitals.md](references/web-vitals.md).

**Don't:** use a full-screen spinner for the whole app, or add a skeleton to something that loads instantly from cache.

**Verify:** throttle the network (DevTools → Slow 4G) and reload: you should see the layout with skeletons immediately, then content, with no layout jump. For public pages, run PageSpeed Insights mobile and tap the main buttons right after load on a budget Android phone.

---

## Mode workflows

### Build mode
1. If the change creates a table, list, upload, or data-heavy page and there's no saved profile → Step 2 (quick).
2. Write the feature applying the rules of the current tier.
3. Include the migration for any new index in the same change. **Also check the existing tables your new code joins or filters on** (the parent table of a new FK, the table a new list reads from): if one of their foreign keys or filtered columns has no index, add it in the same migration or flag it. A new feature is often the first thing to hit an old missing index.
4. Run the **self-check** below before saying you're done. In your summary, mention in one or two lines which speed rules you applied (e.g. "added index on `orders(user_id, created_at)`, list is paginated by 20, images converted to WebP").

### Audit mode (read-only)
1. Step 1 → Step 2 → Step 3.
2. Check all 5 areas against the tier. Read the actual code; cite `file:line` for every finding. If you can reach the database (and the user allows it), run the audit script for its engine for area 1 (`scripts/find-missing-indexes.sql` for Postgres; the MySQL, SQL Server and MongoDB scripts are listed in references/stacks.md); otherwise check indexes by reading the migrations / schema / model definitions.
3. Report (in the user's language, technical terms in English):
   - **Project profile** (2–4 lines): stack, tier, and the user's answers.
   - **Results table:** `# | Area | Status (✅ Good / ⚠️ Needs improvement / ❌ Problem / ➖ N/A) | Impact (High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top problems first**, each with: what's wrong, what users will feel, where it is, the smallest safe fix.
   - **Fix order** (short list). Impact = how much it hurts at the expected scale — a missing index on a table that will have 1M rows is High; on a 50-row table it's Low.
4. **Stop and ask which fix to start with.** Do not change code until the user confirms.
5. Fix **one item at a time**, verify it, then move on. Never rewrite everything at once.

### Fix-slow mode
1. Reproduce: which page/action, how slow, with how much data.
2. Find the bottleneck **with evidence** (Network tab payload/timings, server logs, `explain analyze`, counting queries) — don't guess.
3. Fix the biggest one, re-measure, report before → after (e.g. "45 queries → 2", "3.2 MB → 180 KB", "1.8 s → 0.3 s").
4. Then check the other 4 areas on that same page quickly.

**"canceling statement due to statement timeout"** means the query is too slow, not that the limit is too low (Supabase's API roles have short default timeouts, check the current docs; an admin report or CSV export over a big table fails only in production). Fix the query first: an index, a summary table, or a background job that emails a download link. Raise the limit only where that slow work runs (the background job's own connection with `set statement_timeout = '60s'`, or a dedicated role), never for `anon`/`authenticated` or globally. A `set statement_timeout` clause on a function does not extend the call already running (tested on Postgres 16). On a self-hosted database, keep a sane global timeout so one bad query can't hold the pool.

### Load test mode
1. Turn "N users online" into requests per second and a target (default: 95% under 800 ms, under 1% errors), with the real mix of pages; say your assumptions.
2. **Never run it against production without the user's yes**: test a staging copy with realistic data size, with payments, SMS, email and analytics stubbed or in test mode. Ask before installing a tool (k6) or using a paid runner.
3. Ramp up, hold, ramp down; watch app and database CPU, memory and connections while it runs.
4. Fix what broke first, in this order: queries and indexes, caching, the database connection pool, one process per CPU core, CDN for static files, a bigger server. Re-run the same test after each fix and report the numbers before → after.
5. Several servers behind a load balancer only when one server is the limit after all that, and only once the app is stateless (sessions, uploads, cron, caches); setting it up goes to `devops-engineer`.
6. Report what was measured and where; never claim a capacity you didn't measure.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns query speed, indexes, pagination, images, caching and loading UX (skeletons, the loading state, waterfalls, double-submit), the fixes for slow Core Web Vitals, and load tests (how many users the app can take and what breaks first). Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Don't change behavior** while optimizing: same data, same order, same permissions. Pagination and caching must not hide or leak rows.
- **Ask before:** adding a dependency, adding a paid/external service (Redis, image CDN), changing the database schema beyond adding indexes, or running anything against a production database.
- Never weaken security for speed (e.g. disabling RLS, using the service-role key in the browser, caching private data publicly).
- Prefer the project's existing tools and patterns over introducing new ones.
- Keep fixes small and reviewable. Explain each change in one line a non-expert understands.
- Talk to the user in their language. Keep code, file paths, and technical terms in English.

---

## Self-check before you say "done"

Run through this for the code you touched (Build) or the whole app (Audit):

- [ ] Every FK and every filtered/sorted/RLS column used by the new queries has an index (via a migration), including FKs on the existing tables the new code touches
- [ ] No query runs inside a loop or per list row (no N+1 reads or row-by-row writes, server or client)
- [ ] Queries select only needed columns
- [ ] Every list query has a server-enforced limit and a stable order; big/infinite lists use keyset pagination (tier M+)
- [ ] No whole-table downloads for client-side filtering/search
- [ ] The user chose the image quality option (or Best quality was used and said); uploads follow it (WebP, 2× display width, never upscaled), served at the shown size, lazy-loaded below the fold, with width/height set
- [ ] Rarely-changing public data is cached with an invalidation path; private data is never in a shared cache; real-time/money data isn't cached
- [ ] Every async view has skeleton, empty and error states; no blank screen; independent requests run in parallel
- [ ] Public pages: third-party scripts deferred (`lazyOnload` or on use), heavy client components lazy-loaded, media and banners have reserved space, INP/CLS checked (not only LCP)
- [ ] Nothing added is bigger than the tier needs (no Redis cache, CDN or queues for tier S; a rate-limit store is fine)
- [ ] Behavior and permissions unchanged
