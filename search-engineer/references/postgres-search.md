# Search in the database: Postgres, Supabase, MySQL, MongoDB

Read this before building or fixing search that runs in the app's own database (Basic and Relevant levels), when choosing a text-search config for Arabic, and in Fix mode for "search doesn't find احمد/أحمد", "a small typo finds nothing", "search is slow" or "results in the wrong order"; also for "nearest to me" search (§4, PostGIS). Checked December 2026 against the PostgreSQL 16/17 docs and Supabase docs; the SQL below was run on PostgreSQL 16. Option names in client libraries change: **check current docs** before relying on one.

---

## 1. The normalize function (one source of truth)

What it does: أ إ آ ٱ → ا · ى → ي · ة → ه · removes tashkeel (U+064B–U+0652), superscript alef (U+0670) and tatweel ـ (U+0640) · Arabic-Indic ٠–٩ and Persian ۰–۹ digits → 0–9 · lowercases Latin · trims and collapses spaces.

```sql
-- supabase/migrations/<timestamp>_normalize_search.sql
create or replace function public.normalize_search(t text)
returns text
language sql immutable parallel safe
as $$
  select btrim(regexp_replace(regexp_replace(
    translate(lower(coalesce(t, '')),
      'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',      -- 26 characters
      'اااايه01234567890123456789'),       -- 26 characters, same positions
    '[\u064B-\u0652\u0670\u0640]', '', 'g'),   -- tashkeel, superscript alef, tatweel
    '\s+', ' ', 'g'))
$$;
```

- `translate()` maps by position: the two strings must have the same length. Mixed right-to-left text is easy to misalign in an editor, so don't retype them; copy them, then test.
- It must be `IMMUTABLE` to be used in a generated column or an index. `translate`, `lower`, `regexp_replace` qualify. **`unaccent()` is not `IMMUTABLE`**, and its default rules only cover Latin accents: `unaccent('أحمد مُحَمَّد')` returns the text unchanged. Don't rely on it for Arabic.
- Changing the function later doesn't recompute stored generated columns: rewrite them (`update t set name = name;` in batches, or drop and re-add the column) and say so in the migration.
- Optional extras, only if the data needs them: ؤ → و and ئ → ي (helps typing without hamza, but merges some different words), stripping a leading «ال» (see below).
- **Persian-keyboard letters** (optional, when data comes from pasted supplier sheets or some keyboards): ی (U+06CC) and ک (U+06A9) look the same as ي and ك but never match them, so «کابل» isn't found by «كابل». Add them at the same position in both strings: `'أإآٱىةیک٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'` → `'اااايهيك01234567890123456789'` (28 characters each; tested: «کابل یاسمین» becomes «كابل ياسمين»), and in the JS mirror `.replace(/\u06CC/g, '\u064A').replace(/\u06A9/g, '\u0643')`. Copy, don't retype.

Test it before anything else:

```sql
select x, normalize_search(x)
from unnest(array['أحمد','مدرسة','إسلام','آمال','مستشفى','مُحَمَّد','محـــمد','٠١٢','۰۱۲','  iPhone   15 ']) x;
-- احمد · مدرسه · اسلام · امال · مستشفي · محمد · محمد · 012 · 012 · iphone 15
```

### The JS mirror (only when JS must normalize too)

For an external engine (normalize before indexing and before searching) or client-side highlighting. Keep it next to a test with the same cases as the SQL above.

```ts
// lib/search/normalize.ts
export function normalizeSearch(input: string | null | undefined): string {
  return (input ?? '')
    .toLowerCase()
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627') // أ إ آ ٱ → ا
    .replace(/\u0649/g, '\u064A')                      // ى → ي
    .replace(/\u0629/g, '\u0647')                      // ة → ه
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')       // tashkeel, superscript alef, tatweel
    .replace(/\s+/g, ' ')
    .trim();
}
```

### «ال» (the definite article): optional, with a trade-off

- A contains-match (`ILIKE '%موبايل%'`) already finds «الموبايل»; trigram similarity is only slightly lower. Most apps don't need stripping.
- Stripping helps "starts with" ranking and full-text matching of single words, but it damages words that start with ال as part of the root: after normalization «ألوان» is «الوان», and naive stripping turns it into «وان». If you strip, only strip from words longer than 4 letters, only in the full-text column, and test on the real data.

---

## 2. Generated columns and indexes

```sql
create extension if not exists pg_trgm with schema extensions;  -- Supabase: extensions schema

alter table customers
  add column name_norm text generated always as (public.normalize_search(name)) stored;

create index if not exists customers_name_norm_trgm
  on customers using gin (name_norm extensions.gin_trgm_ops);
```

- On plain Postgres (no `extensions` schema) write `create extension if not exists pg_trgm;` and `gin (name_norm gin_trgm_ops)`.
- A GIN trigram index serves `LIKE`, `ILIKE`, `~`, `~*`, `=` and the similarity operators (`%`, `<%`). Ordering by distance (`<->`) with `LIMIT` needs a GiST trigram index instead.
- **Check that Arabic produces trigrams in this database:** `select extensions.show_trgm(public.normalize_search('أحمد'));` (plain Postgres: `show_trgm(…)`) must not return `{}`. pg_trgm ignores non-alphanumeric characters, and in a database whose character type is plain `C` Arabic letters aren't alphanumeric: on PostgreSQL 16, `C` gave `{}` while `C.UTF-8` and `en_US.utf8` gave 5 trigrams. If it's empty, use full-text search on the normalized column instead and tell the user why.
- Very short queries (1–2 letters) have few trigrams, so the index helps little: set a minimum length and rely on the limit.
- Creating an index on a big live table: `create index concurrently`, which can't run inside a transaction block; if your migration tool wraps each file in a transaction, run that statement separately on big tables.

Verify on realistic data:

```sql
explain analyze
select id, name from customers
where name_norm ilike '%' || public.normalize_search('احمد') || '%'
limit 20;
-- expect: Bitmap Index Scan on customers_name_norm_trgm
```

On PostgreSQL 16 with 300,000 rows: raw `name ilike '%احمد%'` was a parallel seq scan (~140 ms) and found nothing (the row says «أحمد»); the normalized column with the trigram index took under 1 ms and found it. Tiny tables may still seq-scan; that's fine.

---

## 3. Full-text search (Relevant level)

- **Configs:** `simple` (lowercase, no stemming), `english` (stems English, drops English stop words) and, since PostgreSQL 12, **`arabic`** (Snowball Arabic stemmer). Check with `select cfgname from pg_ts_config;`.
- **Default for names, product titles and short text: `simple` on the normalized text.** The `arabic` stemmer drops ة and some suffixes and strips ال only on longer words (`to_tsvector('arabic','المدرسة الجديدة')` gives `'مدرس' 'جديد'`), which helps long articles but makes names and brands match oddly. Use `arabic` only for long Arabic text, after checking with `ts_debug('arabic', '…')` on real rows.
- **Never `english` on Arabic content.** English stemming does nothing useful for Arabic and its stop words don't apply. Mixed columns: `simple` on normalized text, optionally `|| to_tsvector('english', title_en)` for an English-only column.
- Store the vector as a generated column with weights, index it with GIN:

```sql
alter table products
  add column title_norm text generated always as (public.normalize_search(title)) stored,
  add column search_text text generated always as (
    public.normalize_search(title) || ' ' || public.normalize_search(coalesce(description, ''))) stored,
  add column fts tsvector generated always as (
    setweight(to_tsvector('simple', public.normalize_search(title)), 'A') ||
    setweight(to_tsvector('simple', public.normalize_search(coalesce(description, ''))), 'B')) stored;

create index products_fts_idx on products using gin (fts);
create index products_title_trgm_idx on products using gin (title_norm extensions.gin_trgm_ops);
create index products_search_trgm_idx on products using gin (search_text extensions.gin_trgm_ops);
create index products_store_pub_idx on products (store_id, is_published, created_at desc);
```

- Query parsers: `plainto_tsquery` (all words), `websearch_to_tsquery` (Google-like: quotes, `or`, `-word`), `phraseto_tsquery`. Never `to_tsquery` with raw user text: its operators (`&`, `|`, `!`, `:*`) cause syntax errors.
- Prefix search for autocomplete: trigram `ILIKE 'q%'`/similarity on the title is simpler than building `:*` tsqueries by hand.

---

## 4. One search function (RPC) with ranking, filters and safety

The query is an argument, normalized and LIKE-escaped inside; tenant and visibility filters are in the `where`; `SECURITY INVOKER` (the Postgres default) keeps RLS on; the limit is capped; sort has a stable tie-break; small typos match through the trigram index. Tested on PostgreSQL 16 with 50,000 products: «سامسونح» and «موبايل سامسونح» found «سامسونج» products, another store's and unpublished rows never appeared, and each call took a few ms using the indexes (the same body as a `language sql` function took 0.5–2.7 s, a full scan, with or without `plan_cache_mode`).

```sql
create or replace function public.search_products(
  p_store_id uuid,
  p_query text default '',
  p_category_id int default null,
  p_min_price int default null,
  p_max_price int default null,
  p_sort text default 'relevance',      -- relevance | price_asc | price_desc | newest
  p_limit int default 20,
  p_offset int default 0
)
returns table (id bigint, title text, price_piasters int, category_id int, rank real)   -- the project's price column (store-engineer: price_piasters)
language plpgsql stable security invoker
set search_path = public, extensions, pg_temp   -- pg_temp last (security-engineer)
set plan_cache_mode = force_custom_plan         -- plan with the real query text every call, so the indexes are used
as $$
declare
  v_n   text    := public.normalize_search(left(coalesce(p_query, ''), 100));
  v_esc text    := replace(replace(replace(v_n, '\', '\\'), '%', '\%'), '_', '\_');
  v_tsq tsquery := case when v_n = '' then null else plainto_tsquery('simple', v_n) end;
begin
  return query
  select p.id, p.title, p.price_piasters, p.category_id,
    (case when v_n = '' then 0
          when p.title_norm = v_n then 3
          when p.title_norm like v_esc || '%' then 2
          else 0 end
     + coalesce(ts_rank_cd(p.fts, v_tsq), 0)
     + case when v_n = '' then 0 else similarity(p.title_norm, v_n) end)::real
  from products p
  where p.store_id = p_store_id
    and p.is_published
    and p.deleted_at is null
    and (v_n = '' or p.fts @@ v_tsq or p.search_text ilike '%' || v_esc || '%'
         or (length(v_n) >= 3 and v_n <% p.search_text))   -- small typos (سامسونح → سامسونج), uses the trigram index
    and (p_category_id is null or p.category_id = p_category_id)
    and (p_min_price is null or p.price_piasters >= p_min_price)
    and (p_max_price is null or p.price_piasters <= p_max_price)
  order by
    case when p_sort = 'price_asc'  then p.price_piasters end asc,
    case when p_sort = 'price_desc' then p.price_piasters end desc,
    case when p_sort = 'newest'     then p.created_at  end desc,
    5 desc,                                           -- rank (by position: the name "rank" is also an output variable)
    p.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end
$$;
```

- Ranking: exact title (3) > title starts with (2) > full-text rank (title weighted A over description B) + trigram similarity (small typos); `p.id` keeps the order stable between pages.
- **Typos:** `v_n <% p.search_text` matches when a word in the row is close enough to the query (`word_similarity` above `pg_trgm.word_similarity_threshold`, default 0.6), so «سامسونح» finds «سامسونج»; without that branch `similarity()` only changes the order and a typo finds nothing. To change the threshold, put `perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);` first in the function body (this transaction only) and test on real queries (lower brings in noise). Not a `set pg_trgm.… = …` clause on the function: on Supabase it fails with "permission denied to set parameter" unless pg_trgm was already loaded in that session. Queries under 3 letters skip it.
- `ts_rank_cd` and `similarity` are computed only for rows that already matched, so the indexes still do the filtering.
- The `'\'` literals assume `standard_conforming_strings = on` (the default).
- Remove `deleted_at` if the table has no soft delete; add any other visibility rule the app uses (`status = 'active'`, `stock > 0` if hidden when out of stock).
- `security definer` would skip RLS: only if truly needed, and then the function must filter by `auth.uid()`/tenant itself.
- **Check the plan as the app's role.** With a select policy that has a real condition, `ilike`/`%`/`@@` are not leakproof, so the planner can't use the trigram or full-text index for `anon`/`authenticated` and scans the whole table (PostgreSQL 16, tested; `using (true)` is not affected). Run `set role anon; explain select ...; reset role;`. If it shows `Seq Scan` on a big table, switch the function to `security definer set search_path = public, extensions` (on Supabase `similarity()` lives in `extensions`; or `''` with every name schema-qualified), keep every visibility/tenant filter in its `where`, return only public columns, `revoke execute ... from public` and grant to `anon, authenticated`, and flag it for a security review.
- **Keep it `language plpgsql` with `force_custom_plan`.** A `language sql` function with a `set` clause is never inlined, and on PostgreSQL 16 its query is planned without the real search text, so the empty-query branch can't be folded away and the planner scans the whole table; `plan_cache_mode` alone didn't change that. Compare `EXPLAIN ANALYZE` of the call with the bare query on realistic data.
- Large offsets get slow: past a few pages use keyset pagination (pass the last `(rank, id)` or `(price_piasters, id)`), or "load more" with a cap.

Calling it:

```ts
// server or client (RLS applies to the caller's role)
const { data, error } = await supabase.rpc('search_products', {
  p_store_id: storeId,
  p_query: q,                    // raw user text is fine here: it's a parameter
  p_category_id: categoryId ?? null,
  p_min_price: minPrice ?? null,
  p_max_price: maxPrice ?? null,
  p_sort: sort,
  p_limit: 21,                   // ask for one more to know if there's a next page
  p_offset: page * 20,
});
```

### Near me: distance filter and sort in the same search (PostGIS)

For "nearest pharmacy" or "branches within 5 km". Never compute haversine in SQL over every row per keystroke, or fetch everything and sort by distance in JS. Tested on the Supabase Postgres image (PostgreSQL 17, PostGIS 3.3) with 100,000 points: the GiST index served both the radius filter and the nearest-first order, and a call took under 1 ms.

```sql
create extension if not exists postgis with schema extensions;   -- Supabase: Database → Extensions, or this line

alter table pharmacies
  add column name_norm text generated always as (public.normalize_search(name)) stored,
  add column location extensions.geography(Point, 4326);          -- plain Postgres: geography(Point, 4326)
create index pharmacies_location_gist on pharmacies using gist (location);
create index pharmacies_name_trgm on pharmacies using gin (name_norm extensions.gin_trgm_ops);
-- set it as ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography: LONGITUDE FIRST

create or replace function public.search_nearby(
  p_query text, p_lng float8, p_lat float8, p_radius_m int default 5000, p_limit int default 20)
returns table (id bigint, name text, distance_m int)
language plpgsql stable security invoker
set search_path = public, extensions, pg_temp
set plan_cache_mode = force_custom_plan
as $$
declare
  v_n    text := public.normalize_search(left(coalesce(p_query, ''), 100));
  v_esc  text := replace(replace(replace(v_n, '\', '\\'), '%', '\%'), '_', '\_');
  v_here geography := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;   -- longitude first, then latitude
begin
  return query
  select p.id, p.name, round(ST_Distance(p.location, v_here))::int
  from pharmacies p
  where p.is_published
    and ST_DWithin(p.location, v_here, least(greatest(p_radius_m, 100), 50000))   -- meters, capped
    and (v_n = '' or p.name_norm ilike '%' || v_esc || '%')
  order by p.location <-> v_here, p.id                                           -- nearest first, uses the GiST index
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end
$$;
```

- **Longitude before latitude** in `ST_MakePoint`. Swapped (Cairo's 30.04, 31.24 instead of 31.24, 30.04) puts the point in another place and the test above returned 0 rows. Test with one known address.
- `geography` measures in meters; `ST_DWithin` + `<->` + `LIMIT` in one query is what uses the index. Add the tenant and visibility filters as in the main RPC.
- The user's location is personal data: round it in the browser (3 decimals is about 100 m) before sending, don't log it with the query, and don't store it unless the feature needs it. What the law requires is `privacy-legal`'s.

---

## 5. Supabase client calls without an RPC (Basic level)

```ts
// Safe: one column, the pattern is a value, not filter syntax
const pattern = '%' + escapeLike(normalizeSearch(q)) + '%';
const { data } = await supabase
  .from('customers')
  .select('id, name, phone_last4')
  .ilike('name_norm', pattern)
  .order('name')
  .limit(20);

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}
```

- PostgREST treats `*` as `%` in `like`/`ilike` values, so `escapeLike` alone doesn't stop a typed `*` from acting as a wildcard: replace `*` with a space before building the pattern, or use the RPC, where the value goes straight to SQL.
- **Never** `.or(\`name.ilike.%${q}%,email.ilike.%${q}%\`)`: `.or()` filters are "used as-is" in PostgREST syntax and Supabase says to sanitize them. Commas, dots and parentheses in the text break the query or add conditions on other columns. Searching several columns → a generated `search_text` column (one `.ilike`) or an RPC.
- `.textSearch('fts', q, { type: 'websearch', config: 'simple' })` passes the text as a value; `type: 'websearch'` avoids tsquery syntax errors.
- Counts: `select('…', { count: 'exact' })` runs a full `count(*)`. In a search box, don't count, or use `count: 'estimated'`/`'planned'`, or fetch 21 rows to show "more".
- Mirror the SQL normalization exactly in `normalizeSearch` (section 1), or call the RPC so SQL does it.

---

## 6. Prisma, Drizzle and raw SQL

- Prisma `contains` with `mode: 'insensitive'` becomes an `ILIKE '%…%'` search on Postgres (check the current Prisma docs for how it treats `%` and `_` in the value); it needs the trigram index (Prisma: `@@index([nameNorm(ops: raw("gin_trgm_ops"))], type: Gin)`, or a raw SQL migration) and a normalized column.
- Generated columns aren't fully modelled by every ORM: create them in a SQL migration and mark them read-only in the model (Prisma `Unsupported`/ignored field, or just never write them).
- Raw SQL only through tagged templates that bind values: Prisma `` $queryRaw`… ${q} …` ``, Drizzle/postgres.js `` sql`… ${q} …` ``, node-postgres `query(text, [values])`. Never `$queryRawUnsafe`, `sql.raw(q)` or `` query(`… ${q} …`) `` with user text.

---

## 7. MySQL

- `FULLTEXT` index + `MATCH(col) AGAINST (? IN NATURAL LANGUAGE MODE)` (or `BOOLEAN MODE` with escaped operators). Build it on a normalized generated column (`GENERATED ALWAYS AS (…) STORED`) with the same normalization done in app code before insert, or in a stored function.
- Words shorter than the minimum token size aren't indexed (`innodb_ft_min_token_size`; check with `SELECT @@innodb_ft_min_token_size;`), which matters for short Arabic words; changing it needs a server setting and rebuilding the index (a `devops-engineer` step on managed hosts).
- `LIKE '%q%'` can't use a normal index in MySQL either; for small tables with a limit it's acceptable.

## 8. MongoDB

- `$text` indexes support 15 languages and **Arabic isn't one of them**: use `default_language: 'none'` (no stemming or stop words) on a normalized field you store yourself.
- Atlas Search (`$search`) has a `lucene.arabic` language analyzer; test it on real data, and still normalize alef/ya/ta marbuta if the analyzer doesn't merge them for you.
- `$regex` with user text: escape it first (`q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`), anchor it when you can (`^`), cap the length; an unanchored, case-insensitive regex scans the collection.
