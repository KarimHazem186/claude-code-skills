# Dedicated search engines, keys, what to index, sync and semantic search

Read this before adding or reviewing Meilisearch, Typesense, Algolia, Elasticsearch/OpenSearch or semantic search with pgvector, when deciding whether the project needs an engine at all, and in Fix mode for "deleted products still show up", "search shows other customers' data" or "our search key leaked". SDK method names change between major versions (Algolia v4 → v5, for example): **check current docs** before relying on one. Prices and plan limits: **check current pricing**, never quote from memory. Checked December 2026.

---

## 1. Do you need an engine? (the honest answer is usually no)

Stay in Postgres (normalized column + trigram + full-text, one RPC) while all of these hold:

- the searched table is up to a few million rows and the search RPC answers in well under 200 ms with its indexes (`EXPLAIN ANALYZE` on real data);
- normal variants (أحمد/احمد, ة/ه) and small typos (trigram similarity) are enough;
- filters are a handful (category, price, in stock), and counts per filter value aren't needed on every keystroke.

Move to an engine when one of these is true **and measured**, not guessed:

- users need strong typo tolerance and "did you mean" across the catalog, and trigram similarity isn't enough;
- many facets with live counts (brand, size, color, rating…) on a large catalog;
- the search RPC is still slow after indexing and query tuning, at your real size;
- instant search-as-you-type across hundreds of thousands to millions of items with ranking rules you want to tune without migrations.

What an engine costs besides the bill: a second copy of the data to keep in sync (create/update/delete, backfill, monitoring), keys to manage, another service to host or pay for, and a place where private data can leak. A cluster of several servers plus a message queue (Kafka) for a few thousand rows is not "professional", it's three new ways to fail.

## 2. Engines at a glance (check current docs for each)

| Engine | Hosting | Arabic | Browser keys for tenants |
|---|---|---|---|
| **Meilisearch** | Self-host (one binary/container) or Meilisearch Cloud | Its tokenizer (Charabia) lists Arabic with "article (ال) segmentation" and normalization by "decomposition, digit conversion, nonspacing-marks removal" | **Tenant tokens**: generated on your server from a search key with `searchRules` (e.g. `store_id = 42`) and an `expiresAt` |
| **Typesense** | Self-host or Typesense Cloud | Set `locale: 'ar'` on Arabic string fields in the schema | **Scoped search keys**: generated on your server from a search-only key with an embedded `filter_by` and `expires_at`, which users can't override |
| **Algolia** | Hosted only | Set the index/query languages to Arabic in the index settings (check current setting names) | **Secured API keys**: `generateSecuredApiKey({ parentApiKey, restrictions: { filters, validUntil } })` on your server, from a search-only key |
| **Elasticsearch / OpenSearch** | Self-host or a managed service | Built-in `arabic` analyzer and `arabic_normalization` token filter | No browser keys: put search behind your own API route that adds the tenant filter |

Whatever the engine says it handles, **normalize Arabic yourself before indexing and before searching** with the same function as the database (see the Postgres reference): engines differ on ة/ه and ى/ي, and your app's other searches should behave the same.

Self-hosting an engine (a server, a volume, backups of its config, monitoring, upgrades) is `devops-engineer`'s area; this skill owns the index design, keys and sync.

## 3. Keys: who holds what

| Key | Where it lives | What it can do |
|---|---|---|
| Admin / master / write key | Server env only (no `NEXT_PUBLIC_`, `VITE_`, `EXPO_PUBLIC_`), used by sync jobs and the backfill script | Everything: change settings, add, delete, read every index |
| Search-only key | Server env, or the browser **only if every document in the indexes it can read is public** | Search |
| Scoped / secured key / tenant token | Generated per user or tenant by a server route, sent to the browser, short expiry | Search, with a filter the user can't remove |

```ts
// app/api/search-key/route.ts — Algolia v5 shape (check current SDK docs)
import { algoliasearch } from 'algoliasearch';
const client = algoliasearch(process.env.ALGOLIA_APP_ID!, process.env.ALGOLIA_ADMIN_KEY!); // server only

export async function GET() {
  const user = await requireUser();              // your auth
  const storeId = await storeIdFor(user);        // from the DB, never from the request
  const key = await client.generateSecuredApiKey({
    parentApiKey: process.env.ALGOLIA_SEARCH_KEY!, // a search-only key
    restrictions: {
      filters: `store_id:${storeId}`,
      validUntil: Math.floor(Date.now() / 1000) + 3600,
    },
  });
  return Response.json({ key });
}
```

- The tenant id in the filter comes from the server's own lookup, never from a query parameter.
- **A public search key is also a bill and a scraper's door.** Hosted engines bill per search request or operation (check current pricing units), and search-as-you-type multiplies requests; anyone with the browser key can page through the whole public index. Count requests per typed query (debounce and minimum length already cut them), cap `hitsPerPage`/`limit`, set the provider's per-key rate limits (or per-IP limits where offered) and usage alerts on the search-only key, and when anonymous traffic is high, send search through your own API route with a rate limit (`security-engineer`) instead of a browser key.
- A leaked admin key: the user rotates it in the engine dashboard first, then you move it out of public env vars and client code, redeploy, and check the index for changes. Git history cleanup is `security-engineer`'s.

## 4. What to index

- **Index only fields that every holder of the browser key may see**: title, description, category, brand, price shown to customers, image URL, slug, `store_id` (for the filter), `is_published`.
- **Never**: emails, phone numbers, addresses, national IDs, cost price, supplier data, margins, internal notes, stock at a specific warehouse if it's confidential, tokens. If admins need to search customers, do it in the database through a server route that checks the role, or a separate index reachable only from the server.
- Map rows explicitly (`toSearchDoc(product)` that picks fields). Don't send `...row` or `select('*')` to the index: a column added next month (e.g. `cost_price`) would leak automatically.
- Add the normalized text fields you search on (`title_norm`) and keep the original for display.
- Configure searchable attributes (title before description), filterable/facet attributes, and ranking/sort rules in code (a settings script) so they're reviewable and repeatable.

## 5. Sync: the database stays the source of truth

```
DB write (create / update / publish / unpublish / soft delete / delete)
  → outbox row in the same transaction (or a job enqueued after commit)
  → worker: load the row fresh from the DB
       visible (published, not deleted)? → upsert toSearchDoc(row) by id
       otherwise (missing, unpublished, deleted) → delete by id from the index
  → retries with backoff; safe to run twice (upsert/delete by id are idempotent)
```

- **Delete and unpublish must reach the index.** A sync that only handles create/update leaves deleted and hidden items searchable forever. Handle hard deletes (DELETE route, cascade deletes, admin bulk delete) and soft deletes (`deleted_at`, `is_published = false`).
- Load the row fresh in the worker instead of trusting the event payload, so out-of-order events end in the right state.
- Supabase: a database webhook or trigger writing to an outbox/queue table, processed by a cron job or Edge Function; or enqueue from your server code after the commit. Queues and workers in general are `system-designer`'s.
- **Backfill/reindex script** (`scripts/reindex-<index>.ts`): reads from the DB in batches (keyset by id), maps with the same `toSearchDoc`, writes in batches; can rebuild into a fresh index and swap (Algolia `replaceAllObjects`, Meilisearch index swap, an OpenSearch alias), so a rerun also removes stale documents. Ask before running it against production.
- Drift check: compare DB visible count vs index count now and then; log sync failures.
- Method names by SDK (check current docs): Algolia v5 `saveObject`/`saveObjects`/`partialUpdateObject`/`deleteObject`/`deleteObjects`/`replaceAllObjects`; Meilisearch `addDocuments`/`updateDocuments`/`deleteDocument`/`deleteDocuments`; Typesense `documents().upsert`/`documents().import`/`documents(id).delete()`; OpenSearch `index`/`bulk`/`delete`.

## 6. Semantic and hybrid search in a search box (Engine level)

For queries by meaning («حاجة للبرد» finding jackets) where keywords fail. Not a default: start with keywords + synonyms.

- Store an embedding per item in Postgres (`vector(n)` column with pgvector, HNSW index), generated server-side when the item's text changes (same sync rules as above: update and delete).
- **Hybrid** beats pure vectors for product names, codes and brands: run keyword search (full-text/trigram) and vector search, combine with reciprocal rank fusion (score = Σ 1/(60 + rank) across both lists), apply the same tenant/visibility filters in **both** queries.
- **Filtered vector search can return too few rows.** With an HNSW index, the tenant/visibility `where` is applied after the index finds its nearest candidates (`hnsw.ef_search`, default 40), so a small store whose items aren't among the global nearest gets 0–3 results. Tested with pgvector 0.8 (20,000 rows of store 1, 15 of store 2, `limit 10` for store 2, index forced): 0 rows by default; 4 with `hnsw.iterative_scan = relaxed_order` (it stops at `hnsw.max_scan_tuples`, default 20,000); 10 with `max_scan_tuples` raised, with `hnsw.ef_search = 400`, or with a partial index for that store. Fixes, smallest first:
  - In the search function, `perform set_config('hnsw.iterative_scan', 'relaxed_order', true);` before the query (pgvector 0.8+; `true` = this transaction only, never session-wide). A `set hnsw.… = …` clause on the function failed on Supabase's image with "permission denied to set parameter" for the non-superuser `postgres` role; raise `hnsw.max_scan_tuples` if small tenants still come back short. Relaxed order can be slightly out of order: select into a `materialized` CTE and `order by distance, id` again outside.
  - Older pgvector: raise `hnsw.ef_search` for that query.
  - A b-tree index on `store_id` lets the planner scan a small tenant's rows exactly instead of using HNSW; a few very large tenants can get their own partial HNSW index (`... where store_id = 42`) or partition.
  - **Verify with the smallest tenant**, not the biggest: a search for its own item must find it.
- Embedding model choice, embedding cost and AI provider keys are `ai-features-engineer`'s; when the results feed a chatbot's answer (RAG), the whole feature is theirs.
- Measure: keep a small set of real queries with the expected top results and compare keyword vs hybrid before switching.
