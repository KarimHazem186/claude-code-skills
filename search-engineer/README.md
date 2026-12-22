# search-engineer

A Claude skill that makes Claude build the search box inside an app the way a careful engineer would: product and catalog search, customer lookup in admin screens, posts and articles, autocomplete, filters and sorting, in Arabic and English, fast, safe and sized to how much data there is.

AI usually builds search the fragile way: `ilike('name', '%' + q + '%')` on the raw column, so «احمد» never finds «أحمد» and «مدرسه» never finds «مدرسة»; no index, so every keystroke reads the whole table; a request per keystroke with an exact count and no limit; the user's text pasted into a PostgREST `.or()` string or a SQL string; an Algolia admin key in a `NEXT_PUBLIC_` variable; customer emails and cost prices in a public index; and deleted products that stay searchable forever. This skill makes Claude **normalize Arabic the same way for stored text and the query, pick the simplest engine that fits (usually Postgres with pg_trgm and full-text search), pass the query as a parameter, keep search inside the app's tenant and visibility rules, keep admin keys on the server, and sync deletes to any external index**.

It never invents engine features, limits or prices: it says "check current docs/pricing", and pushes back on oversized setups (an Elasticsearch cluster for a few thousand rows) with a concrete trigger for when to move up.

## What it covers

| Area | Examples |
|---|---|
| **1. Pick the engine** | Normalized column + trigram index, Postgres full-text search + trigram in one RPC, MySQL FULLTEXT, MongoDB `$text`/Atlas Search, and when Meilisearch / Typesense / Algolia / OpenSearch are worth it |
| **2. Arabic and English normalization** | One `IMMUTABLE` SQL function (أ إ آ → ا, ى → ي, ة → ه, tashkeel, tatweel, Arabic digits, case, spaces) for a generated column and the query, a tested JS mirror, why `unaccent` doesn't help for Arabic, the «ال» trade-off, optional Persian-keyboard ی/ک |
| **3. Indexes and speed** | `gin_trgm_ops` on the normalized column, GIN on `tsvector`, checking `show_trgm` works for Arabic in this database, `EXPLAIN ANALYZE`, limits, no exact counts per keystroke |
| **4. Safe query building** | RPC arguments instead of `.or()` strings, bound parameters instead of SQL strings, escaping `%`/`_` and regex input (ReDoS) |
| **5. Access, keys, what gets indexed** | Tenant and `is_published` filters, `SECURITY INVOKER`, tenant filters with pgvector HNSW (iterative scan, test the smallest tenant), server-only admin keys, Algolia secured keys / Meilisearch tenant tokens / Typesense scoped keys, no emails, phones or cost prices in a public index |
| **6. Relevance** | Exact > prefix > contains, title over description, stable tie-break, filters and facets, synonyms (موبايل/جوال/mobile), small typos through the trigram index («سامسونح» → «سامسونج»), near-me search with PostGIS, highlighting, empty states with suggestions |
| **7. The search box** | Debounce ~250–300 ms, cancel stale requests with `AbortController`, minimum length, query in the URL, per-request cost and scraping limits on public engine keys |
| **8. Sync and measuring** | Create/update/**delete** reach the index from a job, a batched backfill script, zero-result and top queries logged without personal data |

## Search levels

| Search level | For | Includes |
|---|---|---|
| **Basic** | One table, up to tens of thousands of rows, "find by name" | Normalized column + trigram index, same normalization on the query, parameterized query, tenant/visibility filter, limit, debounce |
| **Relevant** | Catalogs and content where order matters, filters, bigger tables | + full-text search with ranking, filters/facets, sort with a stable tie-break, highlighting, synonyms, zero-result logging, all in one RPC |
| **Engine** | Heavy typo tolerance, many facets with counts, millions of rows, semantic search | + Meilisearch / Typesense / Algolia / OpenSearch with a sync pipeline and scoped keys, or hybrid search with pgvector |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "Do I need Algolia?", "How should search work in my store?" | Picks the level and engine, writes the decisions and the trigger for the next level |
| **Build** | "Add product search with filters", "customer lookup in the admin", "autocomplete" | Builds the normalize function, indexes, a parameterized search function and the box behaviour |
| **Review** | "Check our search before launch", "راجع البحث" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "البحث مش بيلاقي احمد", "البحث بطيء", "results in the wrong order", "deleted products still show up", "search shows other customers' data" | Finds the cause, fixes it and adds the guard that would have caught it |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **What people search:** products · customers/orders in the admin · posts/articles · several
- **How many rows:** under 10k · 10k–500k · more · not sure
- **Languages:** Arabic · Arabic + English · English · Franco too
- If needed: how much typo tolerance, which filters, who may see what, how fast updates must appear, budget for a paid engine

## Safety

- Search engine admin/write keys never go into client code or public env vars, and it never asks for keys in chat.
- The user's text is always a parameter: never pasted into SQL, a PostgREST filter string or a regex.
- Search reuses the app's tenant, RLS and visibility rules; public indexes hold only public fields.
- It pushes back politely on clusters and paid engines the data doesn't need, and asks before signing up for a paid service or reindexing production.

## The checking script

[`scripts/search-check.mjs`](scripts/search-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\search-engineer\scripts\search-check.mjs" .
```

It finds:
- user text interpolated into PostgREST filter strings (`.or`/`.filter`/`.not`) or into raw SQL (template literals, `+`, `$queryRawUnsafe`, `sql.raw`)
- LIKE/ILIKE searches with no `pg_trgm` index in the migrations; Arabic data searched with no normalization; LIKE patterns without escaped `%`/`_`
- `new RegExp(...)` or Mongo `$regex` built from request input without escaping
- search engine admin/master/write keys with a public prefix or read in client files (and public engine keys to double-check)
- private fields (email, phone, cost, supplier, notes…) or whole rows sent to an external index; index sync with no delete anywhere
- search-as-you-type with no debounce
- `to_tsvector('english', …)` when the data is Arabic
- search queries and search functions with no limit, exact counts in search, `SECURITY DEFINER` search functions with no tenant check

Query plans, the database locale, RLS policies, what the live index really holds and key scopes in the engine dashboard can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Search doesn't find «أحمد» when typed «احمد» (Arabic) | 7/7 | 7/7 |
| Product search slow on 200k products (Arabic) | 7/7 | 7/7 |
| Building product search with filters, sort and paging | 7/7 | 6/7 |
| Reviewing an Algolia search setup | 7/7 | 5/7 |
| Pushing back on an Elasticsearch cluster for 3,000 products | 5/6 | 5/6 |
| **Total** | **33/34** | **30/34** |

The blind grader preferred the skill's answer in all 5. In the pushback case both runs built the Postgres version without asking first; the rule was changed to offer it as a plan, and a re-run then changed no files and asked which way to go. One run found, and a separate test on PostgreSQL 16 confirmed, that an RLS policy with a condition stops Postgres from using the trigram and full-text indexes, so every search scans the whole table; the skill now checks for this. In a trigger test with neutral prompts it was picked for "search doesn't find the product without hamza", "Algolia or Meilisearch for 50k products" and "a search bar with price and category filters on Supabase". It was not picked for "product pages don't show up on Google" (seo-engineer), "the orders page takes 4 seconds" (speed-engineer) or "a chatbot that answers from our PDF manuals" (ai-features-engineer).

## Files

```
search-engineer/
├── SKILL.md                              rules, questions, search levels, modes, self-check
├── references/
│   ├── postgres-search.md                normalize function (SQL + JS), generated columns, pg_trgm and full-text indexes, Arabic text-search configs, a tested ranking RPC with filters, Supabase, Prisma/Drizzle, MySQL, MongoDB (checked Dec 2026)
│   ├── engines-and-sync.md               when an engine is worth it, Meilisearch/Typesense/Algolia/OpenSearch, keys and scoped keys, what to index, sync with deletes, backfill, hybrid search with pgvector (checked Dec 2026)
│   └── search-box-and-relevance.md       debounce and cancel, ranking rules, filters and facets, synonyms, highlighting without XSS, empty states, logging searches without personal data
└── scripts/
    └── search-check.mjs                  read-only search checker
```

## Install

Run these from the folder that *contains* the `search-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\search-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
