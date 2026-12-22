---
name: search-engineer
description: Makes the search box inside an AI-built app find the right results fast and safely, in Arabic and English. ALWAYS use it, even for a quick question, when search doesn't find احمد because the data says أحمد, search is slow, results come in the wrong order, deleted items still show up, search shows another customer's data, or the user wants to add search, autocomplete, filters or a search engine. Covers Arabic normalization, Postgres ILIKE, pg_trgm and full-text search, Supabase RPC, MySQL, MongoDB, Meilisearch, Typesense, Algolia, ranking, facets, debounce, safe query building, search keys, what gets indexed, index sync and pgvector semantic search. Also use to review search before launch. Not needed for ranking on Google (seo-engineer), a chatbot answering from documents (ai-features-engineer) or slow pages unrelated to search (speed-engineer). Triggers include "search", "autocomplete", "filters", "Algolia", "Meilisearch", "full-text search", "البحث مش شغال", "البحث بطيء", "مش بيلاقي", "خانة البحث".
---

# Search Engineer: the search box finds what people mean, quickly, and only what they may see

AI usually builds search the fragile way: `ilike('name', '%' + q + '%')` on the raw column, so «احمد» never finds «أحمد» and «مدرسه» never finds «مدرسة»; no index, so every keystroke scans the whole table; a request per keystroke with an exact `count(*)` and no limit; the user's text pasted into a PostgREST `.or()` string or a SQL string; an Algolia admin key in a `NEXT_PUBLIC_` variable; customer emails and cost prices pushed into a public index; and deleted products that stay in the index forever. This skill makes you build search the way a careful engineer would, **sized to how much data there is and what users search for**.

Five principles drive every decision:

1. **Normalize once, the same way, on both sides.** Stored text and the user's query go through the same normalize function (Arabic letter forms, tashkeel, digits, case, spaces), so what the user types and what is stored meet in the middle.
2. **The simplest engine that fits.** A normalized column with a trigram index, then Postgres full-text search with ranking, covers most apps. A dedicated search engine is for typo tolerance at scale, heavy facets or very large catalogs, not for "professional".
3. **The query is data, never code.** It goes in as a parameter (RPC argument, bound value, engine query field), never concatenated into SQL, a PostgREST filter string or a regex.
4. **Search sees only what the user may see.** It reuses the same tenant, RLS and visibility rules as the rest of the app; public indexes hold only public fields; admin keys stay on the server.
5. **Measure, then tune.** Check the plan (`EXPLAIN`), log zero-result and top queries without personal data, and fix relevance from what users actually type. Never invent engine limits or prices: say "check current docs/pricing".

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "Which search should I use? / Do I need Algolia or Elasticsearch? / How should search work in my app?" | Ask, pick the search level and engine, write the decisions down |
| **Build** | "Add product search / customer lookup in the admin / autocomplete / filters and sort / semantic search" | Implement following the matching reference, then the self-check |
| **Review** | "Check our search before launch / راجع البحث" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Search doesn't find احمد/أحمد / search is slow / results in the wrong order / deleted products still show up / search shows other customers' data" | Find the cause, fix it, add the guard (index, test, check) that would have caught it |

For a small change (one more column in the results, a new filter on an existing RPC) keep it light: no questionnaire, no report, but keep the query parameterized, the tenant/visibility filter and the limit.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Database and engine:** `package.json` for `@supabase/supabase-js`, `prisma`, `drizzle-orm`, `pg`, `postgres`, `mysql2`, `mongoose`/`mongodb`, `algoliasearch`, `meilisearch`, `typesense`, `@elastic/elasticsearch`, `@opensearch-project/opensearch`, `react-instantsearch`; `pgvector`/`vector` in migrations.
- **Where search happens:** `.ilike(`, `.like(`, `.or(`, `.textSearch(`, `.rpc('search…`, `ILIKE`, `to_tsvector`, `@@`, `MATCH … AGAINST`, `$regex`, `$text`, `$search`, Prisma `contains`/`search`, engine `search`/`searchSingleIndex` calls.
- **Indexes:** migrations (`supabase/migrations/*.sql`, `prisma/schema.prisma`, Drizzle schema) for `pg_trgm`, `gin_trgm_ops`, `tsvector`, `USING gin`, `FULLTEXT`; generated/normalized columns.
- **How the query is built:** template literals inside `.or(`/`.filter(`, raw SQL strings, `new RegExp(userInput)`, `%`/`_` escaping.
- **Who can see what:** RLS policies, tenant columns (`store_id`, `org_id`), visibility columns (`is_published`, `deleted_at`, `status`), `security definer` functions.
- **External index:** which keys exist (`.env.example` names only, never values), public prefixes, which fields are sent to the index, whether create, update **and delete** reach it, a backfill/reindex script.
- **The search box:** `onChange` handlers, debounce, `AbortController`, minimum length, empty-state and error-state code, `count: 'exact'`, `limit`/`range`.
- **Data language:** Arabic text in seeds, fixtures or sample data (decides normalization and text-search config).
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Search profile` (and `## Performance profile`, `## Security profile`). If it exists, use it and skip Step 2.

Then run [`scripts/search-check.mjs`](scripts/search-check.mjs) (read-only, Node only). It gives candidates, not verdicts: read the code behind each one. Query plans and real data volumes can't be seen from the repo.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of a new search and Review: ask first. Fix: if the cause is visible (raw column, no index, no debounce), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; "Other" is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line.

Pick the most useful 4 from this pool:

1. **What people search** — "What do users search for?" Options: Products or services in a catalog · Customers/orders in an admin screen · Posts, articles or help pages · Several of these
2. **How many rows** — "Roughly how many items will be searched in a year?" Options: Under 10,000 · 10,000–500,000 · More than 500,000 · Not sure
3. **Languages** — "What language is the data and what do users type?" Options: Arabic only · Arabic and English mixed · English only · Arabic written in Latin letters too (Franco)
4. **Typos** — "How important is finding results despite spelling mistakes?" Options: Normal variants are enough (أحمد/احمد, ة/ه) · Small typos must still match (سامسونح → سامسونج) · Must handle heavy typos and suggestions ("did you mean")
5. **Filters** — "Besides the search text, what filters are needed?" Options: None · Category and price · Many filters with counts next to each (facets) · Location/distance
6. **Who sees what** — "Can every visitor see every item, or only some?" Options: Everything is public · Each store/company sees only its own data · Logged-in users see their own records only · Admins see more fields than customers
7. **Speed of updates** — "How fast must a new or changed item appear in search?" Options: Immediately · Within a minute · Daily is fine
8. **Budget** — "Is a paid search service OK?" Options: No, keep it in the database · A small monthly fee is OK · Whatever works best, estimate it for me

If the user can't be asked or doesn't know: state the assumed answers in one line and continue. Assume **Arabic and English mixed, under 100,000 rows, normal variants plus small typos via trigram similarity, category and price filters, the app's existing tenant and visibility rules, updates visible immediately, no paid service, Search level Basic (Relevant if filters or ranking were asked for)**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Search profile
- Search level: Basic | Relevant | Engine   (decided YYYY-MM-DD)
- Searched: products (title, description, brand); admin: customers (name, phone last 4)
- Size: ~20k products, growing ~1k/month
- Engine: Postgres (normalized column + pg_trgm GIN; FTS 'simple' on normalized text) via RPC search_products
- Normalization: normalize_search() in SQL for stored and query text; JS mirror lib/search/normalize.ts with tests
- Access: SECURITY INVOKER function, RLS on; filters store_id + is_published + deleted_at is null
- Box: min 2 chars, debounce 300 ms, AbortController, limit 20, "load more" (no exact count)
- Relevance: exact > prefix > contains, title over description, tie-break id; synonyms table
- Logging: search_queries (normalized text, result count, no user id) → weekly zero-result review
- Always use the `search-engineer` skill when adding or changing search, filters, indexes or the search box.
```

---

## Step 3 — Pick the search level

Sized by **how much data there is and what users need from the box**, not by how "serious" the app is. Write it as `Search level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Basic: search lives in your database; we store a cleaned-up copy of each name so أحمد and احمد match, add one index so it stays fast, and show 20 results at a time"); never the bare label.

| Search level | When | What it includes |
|---|---|---|
| **Basic** | One table, up to tens of thousands of rows, "find by name" | Normalized column (generated) + `pg_trgm` GIN index, query normalized with the same function, parameterized query, tenant/visibility filter, limit, min length, debounce + cancel |
| **Relevant** | Catalogs and content where order matters, filters, larger tables | Basic + Postgres full-text search (`tsvector` + GIN) combined with trigram similarity, ranking (exact > prefix > contains, title over description), filters/facets, sort with a stable tie-break, highlighting, synonyms, zero-result logging, all in one RPC function |
| **Engine** | Heavy typo tolerance, "did you mean", many facets with counts, millions of rows, or semantic search | Relevant + a dedicated engine (Meilisearch, Typesense, Algolia, OpenSearch) fed by a sync pipeline (create/update/delete, backfill, idempotent jobs) with scoped search keys, or hybrid semantic search with pgvector |

Never jump a level because it's "the future". Name the trigger that would move the project up (e.g. "when users complain that small typos find nothing even with trigram similarity, or the table passes a few million rows and the search RPC is still slow after indexing, it becomes Engine").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. Postgres, Supabase, MySQL and MongoDB recipes (normalize function, indexes, ranking RPC) in [references/postgres-search.md](references/postgres-search.md); dedicated engines, keys, what to index, sync and semantic search in [references/engines-and-sync.md](references/engines-and-sync.md); the search box, relevance, synonyms and logging in [references/search-box-and-relevance.md](references/search-box-and-relevance.md). **Read the matching reference before writing code for that area.**

### 1. Pick the engine

**Why:** AI reaches for Elasticsearch for 3,000 rows (three servers to run, sync bugs, a bill) or stays on raw `ILIKE` for 500,000 rows (full scans).

**Do:**
- **Small data:** normalized column + trigram index + `ILIKE '%q%'` / similarity. **Most apps:** Postgres full-text search + trigram in one RPC. **Dedicated engine** only for the Engine-level reasons above, and say what it costs to run (sync, keys, another bill: "check current pricing").
- MySQL: `FULLTEXT` with `MATCH … AGAINST` on a normalized generated column; check the minimum token size setting before trusting short words. MongoDB: `$text` has no Arabic language (use `default_language: 'none'` on normalized text) or Atlas Search with the `lucene.arabic` analyzer.
- If the app already runs an engine that works, keep it; fix what's broken.

**Verify:** the engine choice and the trigger to move up are written down in plain words.

### 2. Arabic and English normalization

**Why:** the same name is typed many ways: أحمد/احمد/إحمد, مدرسة/مدرسه, مستشفى/مستشفي, with or without tashkeel or tatweel (ـ), with ٠١٢ or 012.

**Do:** (function and tests in [references/postgres-search.md](references/postgres-search.md))
- **One normalize function, applied to stored text (a generated column or the engine's index) and to the query:** أ إ آ ٱ → ا; ى → ي; ة → ه; remove tashkeel and tatweel; Arabic-Indic and Persian digits → 0–9; lowercase Latin; trim and collapse spaces.
- In Postgres, do it **in SQL** (an `IMMUTABLE` function used by a generated column, and called on the parameter inside the RPC), so there is only one source of truth. When JS must normalize too (external engine, client highlighting), keep a mirrored function with the same test cases.
- **`unaccent` doesn't touch Arabic** (its default rules are for Latin accents, and the function isn't `IMMUTABLE`, so it can't go straight into a generated column); don't rely on it for Arabic.
- Stripping «ال» is optional: a contains-match already finds «الموبايل» for «موبايل»; stripping helps prefix and full-text matches but can damage words (after normalization «ألوان» becomes «الوان», and naive stripping turns it into «وان»). Default: don't strip; let full-text or trigram handle it.
- Persian-keyboard ی/ک (from pasted supplier sheets) look like ي/ك but don't match: map them too when the data has them (optional).
- Franco/transliteration («a7med» → «أحمد») and synonyms across languages are next steps (a synonyms table), not default.
- **Never turn a letter into a wildcard to "handle spelling".** Map only the known variants above; a pattern like `طب_ع` for «طباعه» also matches «طبيعي» and floods results. **Words of 1–2 letters** («بي» in «اتش بي», «hp») match whole words only, and only in names, codes, brands and categories, not descriptions. When only some of the query's words match, require them in the name.

**Verify:** a test or query shows «احمد» finds «أحمد», «مدرسه» finds «مدرسة», «مستشفي» finds «مستشفى», a word with tashkeel finds the bare word, «١٢» finds «12».

### 3. Indexes and speed

**Why:** `ILIKE '%q%'` can't use a normal B-tree index, so every keystroke reads the whole table; with 200,000 products that's seconds per request.

**Do:**
- **`pg_trgm` GIN index on the normalized column** (`gin_trgm_ops`) for `ILIKE`/similarity; **GIN on a stored `tsvector`** for full-text. On Supabase, enable `pg_trgm` in the `extensions` schema and qualify its functions or include `extensions` in the function's `search_path`.
- **Check that trigrams work on Arabic in this database:** `select show_trgm(normalize_search('أحمد'));` (on Supabase `extensions.show_trgm`) must return a non-empty list. A database whose character type locale is plain `C` (not `C.UTF-8`/`en_US.utf8`) returns `{}` for Arabic, so the trigram index can't help; full-text search on the normalized column still works there.
- **Always a limit** (20–50), keyset or "load more" pagination; **no exact `count(*)` per keystroke** (Supabase `count: 'estimated'`/`'planned'`, or fetch limit + 1 to know if there is more).
- Select only the columns the result list shows; filter by tenant/visibility in the same query (a composite index on `(store_id, is_published, …)` helps).
- Indexes for search belong here; general query speed, N+1 and non-search indexes belong to `speed-engineer`.

**Verify:** `EXPLAIN ANALYZE` shows a Bitmap Index Scan on the trigram or full-text index (on realistic data; tiny tables may still seq-scan, which is fine); a search request returns in well under 200 ms on the real size.

### 4. Safe query building

**Why:** a query pasted into a filter string or SQL lets normal text break the search and lets anyone add conditions you never meant to allow.

**Do:**
- **Never interpolate the user's text into `.or()`, `.filter()`, raw SQL or a regex.** In supabase-js `.or()` takes raw PostgREST syntax "as-is" and Supabase says to sanitize it: a comma or parentheses in «شنطة (جلد)» breaks it, and `x,cost_price.lt.100` adds a condition on a column the UI never exposes (probing private columns). The `.or()` group is ANDed with the other filters and RLS still applies, but visibility enforced only in the UI or inside the same OR group is bypassed.
- **Use an RPC function with the query as an argument**, or single-column filters (`.ilike('name_norm', pattern)`, `.textSearch('fts', q, { type: 'websearch', config: 'simple' })`), or bound parameters (`$1`, Prisma `$queryRaw` tagged template, `sql` tagged templates). Never `$queryRawUnsafe` or `sql.raw` with user text.
- **Escape `%`, `_` and `\` before putting the query inside a LIKE pattern**, and **escape regex special characters before `new RegExp(q)` or Mongo `$regex`** (or use `$text`/Atlas Search); an unescaped pattern from a user can also hang the server (ReDoS).
- Validate length (e.g. max 100 characters) and type on the server; trim.

**Verify:** searching `100%`, `a_b`, `(جلد)`, `x,id.gt.0` and `.*.*.*.*!` returns normal results or none, never an error or extra rows.

### 5. Access: tenants, visibility, keys and what gets indexed

**Why:** search is the easiest place to leak: a `security definer` function skips RLS, an index holds every store's products under one public key, or the index contains customer phones.

**Do:** (keys and index design in [references/engines-and-sync.md](references/engines-and-sync.md))
- **Same filters as the rest of the app:** tenant (`store_id`/`org_id`), visibility (`is_published`, `deleted_at is null`, `status = 'active'`), and role. Search functions are `SECURITY INVOKER` so RLS applies; if `security definer` is truly needed, filter by `auth.uid()`/tenant explicitly inside (and tell `security-engineer`).
- **RLS can switch the search index off.** When the table's select policy has a real condition (`using (is_published)`, `using (store_id = …)`), Postgres won't use trigram or full-text indexes for `ilike`, `%` or `@@` as `anon`/`authenticated`, because those operators aren't leakproof: every search becomes a full scan (tested on PostgreSQL 16; a `using (true)` policy doesn't cause it). Always check with `EXPLAIN` **as the app's role** (`set role anon;` / `authenticated`), not as the owner. Fine on small tables; on big ones the usual fix is a `SECURITY DEFINER` search function that repeats every visibility and tenant rule in its `where`, returns only public columns, sets `search_path`, and is executable only by `anon`/`authenticated`. That trades RLS for explicit filters, so say so and hand it to `security-engineer` for review.
- **External engines:** admin/master/write keys only on the server (no `NEXT_PUBLIC_`/`VITE_`/`EXPO_PUBLIC_`); the browser gets a search-only key, and for per-tenant or per-user data a **scoped key generated on the server** (Algolia secured API keys, Meilisearch tenant tokens, Typesense scoped search keys) with the tenant filter embedded and an expiry.
- **Index only what every holder of the browser key may see.** Never put emails, phone numbers, addresses, cost prices, supplier data, internal notes or tokens into a public index; admin search over private data goes through a server route that checks the role, or a separate index with server-only access. Encrypted fields (national ID, bank account) are never indexed in any form; search them by their HMAC lookup column (`security-engineer` exposure-and-platform.md §13).
- **Semantic search with pgvector:** the tenant filter runs after the HNSW index picks its nearest candidates, so a small store can get 0–3 results; turn on iterative scan (pgvector 0.8+) or raise `ef_search`, and test with the smallest tenant.
- Access control in general belongs to `security-engineer`; search reuses it.

**Verify:** a search as store A never returns store B's rows or unpublished/deleted rows; the browser bundle has no admin key; the index's fields are listed and none is private.

### 6. Relevance: ranking, filters, synonyms, zero results

**Why:** results that "contain the word somewhere" in random order feel broken even when they're correct.

**Do:** (details in [references/search-box-and-relevance.md](references/search-box-and-relevance.md))
- **Rank exact > starts-with > contains, title over description**, then popularity or recency if it matters, then **a stable tie-break (`id`)** so pages don't shuffle.
- Filters (category, price range, in stock) and sort options run in the same query, after the tenant/visibility filter. **Location/distance:** PostGIS `geography` with a GiST index, `ST_DWithin` + order by `<->` + limit in the same RPC (longitude first in `ST_MakePoint`); the user's location is rounded and not logged (`privacy-legal`). Facet counts only at Relevant level and up, computed once per search, not per keystroke.
- **Synonyms** as a small table you control (موبايل/جوال/mobile/phone, تيشيرت/تي شيرت/t-shirt, طابعة/طباعه/برنتر/printer, ماوس/فاره/mouse), applied to the query. It matters most when product names are in English only and customers type Arabic.
- **Product type beats brand, the main item beats its accessories:** for «hp printer», printers first; for «ماوس», mice before mouse pads, cables or a bag that comes "with a mouse" (unless the query names the accessory); a whole word beats the start of a model code («HP» above «HP563»).
- **Typo tolerance:** small typos need a matching branch in the `where` (`q <% search_text`, trigram `word_similarity`, served by the trigram index), not only `similarity()` in the ranking, or «سامسونح» finds nothing; heavy typos and "did you mean" are Engine level.
- **Highlight** the matched part in the result (by matching the normalized query against the normalized text, then marking the same span in the original text). **Never render engine or `ts_headline` highlights as HTML** (`dangerouslySetInnerHTML`, `v-html`): the stored text is user content, so a title with `<img onerror>` runs script for every searcher. Ask the engine for plain-text markers, split on them and wrap matches in `<mark>` elements in JSX ([references/search-box-and-relevance.md](references/search-box-and-relevance.md) §5).
- **Empty state with a next step:** "no results for «…»", suggestions (popular searches, remove a filter), never a blank page. Looks belong to `ux-designer`; the logic and data belong here.

**Verify:** «سامسونح» finds «سامسونج»; the exact title appears first; the same search twice gives the same order; an empty search shows suggestions; a product named `<img src=x onerror=alert(1)>` shows as text in highlighted results.

### 7. The search box: debounce, cancel, minimum length

**Why:** a request per keystroke multiplies load by 5–10 and stale responses arriving late overwrite newer ones.

**Do:** (React pattern in [references/search-box-and-relevance.md](references/search-box-and-relevance.md))
- **Debounce search-as-you-type ~250–300 ms** and **cancel the previous request** (`AbortController`), or ignore responses that don't match the latest query.
- **Minimum length** 2 characters (Arabic names can be short; trigram indexes work best from 3), Enter searches immediately.
- Keep the query in the URL (`?q=…&category=…`) so results are shareable and Back works.
- **A hosted engine bills per search request, and a public key lets scrapers page through the index:** cap results per page, set the provider's rate limits and usage alerts on the search-only key, and route heavy anonymous search through your own API with a rate limit (`security-engineer`).
- Loading and error states for the result list; never show the previous query's results under a new query.

**Verify:** typing «سامسونج» quickly sends one or two requests, not seven; an old response never replaces a newer one.

### 8. Sync to an external engine, and measuring

**Why:** a deleted or unpublished product that stays in Algolia keeps selling something you no longer have; without logs nobody knows what users fail to find.

**Do:** (pipeline in [references/engines-and-sync.md](references/engines-and-sync.md))
- **The database stays the source of truth.** Index on create **and** update **and** delete (and on unpublish/soft-delete: remove from the index), from a job or outbox with retries; jobs are idempotent (upsert by the row id, delete by id).
- **A backfill/reindex script** that rebuilds the index from the database (batched, safe to rerun), and a way to compare counts.
- **Log searches without personal data:** normalized query text, result count, filters used, timestamp; no user id, email or phone, and skip queries that look like an email or phone number. Review the zero-result and top queries weekly. Which events go to product analytics is `analytics-engineer`'s call.

**Verify:** deleting or unpublishing a row removes it from search within the expected time; rerunning the backfill twice gives the same index; zero-result queries can be listed.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3. If it's unclear what should be searchable at all, that's `product-manager`'s call.
2. Write the decision: what is searched, engine and why, normalization, indexes, ranking rules, filters, access rules and keys, sync (if external), logging, the trigger for the next level.
3. List the user's own steps (enable an extension in the dashboard, create engine keys, set spend alerts). Offer to save the profile.

### Build
1. Step 1, and the profile (ask if missing).
2. Read the matching reference; build in this order: normalize function → normalized/generated column and indexes (migration) → search function/RPC with parameters, tenant/visibility filters, ranking, limit → server route or direct RPC call → search box (debounce, cancel, min length, empty state) → logging. External engine: key setup → index mapping with only public fields → sync on create/update/delete → backfill script.
3. Run `scripts/search-check.mjs` again, then the self-check. Give `qa-engineer` the cases to test (أحمد/احمد, special characters, other tenant, unpublished item, deleted item).
4. Tell the user what to do outside the code (run the migration, enable `pg_trgm`, create keys in the engine dashboard).

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/search-check.mjs`](scripts/search-check.mjs), then read the real code behind each finding (the script can be wrong). Don't report what is already done right.
3. Report in the user's language:
   - **Profile** (2–4 lines: what is searched, engine, size, search level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = harm × how easy to trigger: admin/write engine keys in the browser and search returning other tenants' data are Critical; private fields in a public index, user text in SQL/filter strings/regex, deleted items left in the index and `security definer` without tenant filters are High; missing index on a large table, no debounce, no limit, exact counts and missing normalization for Arabic data are Medium; ranking and empty-state polish Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
- **Doesn't find احمد/أحمد, مدرسه/مدرسة:** search runs on the raw column → normalize function in SQL, a generated normalized column + trigram index, the same function on the query → test the variants.
- **Search is slow:** `EXPLAIN ANALYZE` the search query → trigram/FTS GIN index on the normalized column → limit and no exact count → debounce + cancel in the box → if the rest of the page is slow too, hand that part to `speed-engineer`.
- **Results in the wrong order:** add ranking (exact > prefix > contains, title weight) and a stable tie-break; check sort isn't overriding relevance by accident.
- **Deleted products still show up:** database query missing `deleted_at is null`/`is_published` → add it to the search function; external index → add delete/unpublish to the sync and run the backfill once.
- **Search shows other customers' data:** treat as a security incident (tell the user plainly, involve `security-engineer`): add the tenant filter / switch to `SECURITY INVOKER` / scoped engine keys, remove private fields from the index and reindex, rotate any exposed admin key.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the search box inside the app: picking the engine (Postgres, Meilisearch, Typesense, Algolia), Arabic and English normalization, search indexes (trigram, full-text), ranking, filters and facets, autocomplete, syncing external engines and which search keys and fields are exposed. General query speed stays with `speed-engineer`, Google ranking with `seo-engineer`, retrieval for chatbots with `ai-features-engineer`, and how the search box looks with `ux-designer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never put a search engine admin, master or write key in client code or a public env var**, and never ask the user to paste a key in chat; they put it in env files and the engine dashboard. A leaked admin key is rotated in the dashboard first (user's step).
- **Never concatenate the user's query into SQL, a PostgREST filter string or a regex.** No "quick fix" that does it, even temporarily.
- **Never let search widen access:** no `security definer` search without explicit tenant filters, no disabled RLS "so search works", no private fields in a public index.
- **Push back politely on oversized setups** (an Elasticsearch/OpenSearch cluster, Kafka or a paid engine for a few thousand rows): explain what the database already does, give the concrete trigger for moving up, and offer the simple version **as a plan, without writing it yet**: the user asked for something else, so ask which way to go before changing files.
- **Never invent engine features, limits or prices;** say "check current docs/pricing". **Ask before** signing up for a paid engine, enabling paid features, or running a full reindex against production.
- **Never weaken security or tests to make something pass:** no removed tenant filter, no skipped escaping, no deleted test because the new ranking changed the order (update the expectation and say why).
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without: a first search needs the normalize function on both sides (when the data has Arabic), an index that serves the query, a parameterized query with the tenant/visibility filter, a limit, and debounce + cancel in a search-as-you-type box; a first external engine also needs server-only admin keys, a search-only or scoped key in the browser, an index without private fields and sync on delete. Facets with counts, synonyms, "did you mean", Franco transliteration, semantic/hybrid search, search analytics dashboards and a dedicated engine are next steps unless the user asked or the project already has them. Other gaps go in a short "next steps" list, not into the files.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("a trigram index is like an index at the back of a book, but for every 3 letters, so the database jumps straight to the matches instead of reading every product"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Stored text and the query go through the same normalize function (alef forms, ى/ي, ة/ه, tashkeel, tatweel, digits, case, spaces) when the data has Arabic; variants tested
- [ ] The search query uses an index that serves it (trigram GIN on the normalized column, GIN on `tsvector`, or the engine); `show_trgm` checked for Arabic; `EXPLAIN` checked on realistic data
- [ ] The user's text is a parameter everywhere: no interpolation into `.or()`/`.filter()`, raw SQL or regex; `%`/`_` escaped in LIKE patterns
- [ ] Tenant, RLS and visibility filters (published, not deleted) apply to search; search functions are `SECURITY INVOKER` or filter explicitly
- [ ] Results are limited and paginated; no exact count per keystroke; only the needed columns
- [ ] Ranking: exact > prefix > contains, title over description, stable tie-break
- [ ] Search box: min length, debounce ~250–300 ms, stale requests cancelled, empty and error states
- [ ] External engine: admin key server-only, search-only or scoped key in the browser, no private fields indexed, create/update/delete synced, backfill script
- [ ] Zero-result and top queries logged without personal data (when at Relevant level or asked)
- [ ] Search level explained in plain words; profile saved or offered; user's own steps listed; next steps kept out of the files
