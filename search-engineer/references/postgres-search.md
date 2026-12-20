# Search in the database: Postgres, Supabase, MySQL, MongoDB

Read this before building or fixing search that runs in the app's own database (Basic and Relevant levels), when choosing a text-search config for Arabic, and in Fix mode for "search doesn't find احمد/أحمد", "search is slow" or "results in the wrong order". Checked December 2026 against the PostgreSQL 16/17 docs and Supabase docs; the SQL below was run on PostgreSQL 16. Option names in client libraries change: **check current docs** before relying on one.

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

The query is an argument, normalized and LIKE-escaped inside; tenant and visibility filters are in the `where`; `SECURITY INVOKER` (the Postgres default) keeps RLS on; the limit is capped; sort has a stable tie-break. Tested on PostgreSQL 16.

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
language sql stable security invoker
set search_path = public, extensions, pg_temp   -- pg_temp last (security-engineer)
as $$
  with q as (
    select n,
           replace(replace(replace(n, '\', '\\'), '%', '\%'), '_', '\_') as esc,
           case when n = '' then null else plainto_tsquery('simple', n) end as tsq
    from (select public.normalize_search(left(coalesce(p_query, ''), 100)) as n) s
  )
  select p.id, p.title, p.price_piasters, p.category_id,
    (case when q.n = '' then 0
          when p.title_norm = q.n then 3
          when p.title_norm like q.esc || '%' then 2
          else 0 end
     + coalesce(ts_rank_cd(p.fts, q.tsq), 0)
     + case when q.n = '' then 0 else similarity(p.title_norm, q.n) end)::real as rank
  from products p, q
  where p.store_id = p_store_id
    and p.is_published
    and p.deleted_at is null
    and (q.n = '' or p.fts @@ q.tsq or p.search_text ilike '%' || q.esc || '%')
    and (p_category_id is null or p.category_id = p_category_id)
    and (p_min_price is null or p.price_piasters >= p_min_price)
    and (p_max_price is null or p.price_piasters <= p_max_price)
  order by
    case when p_sort = 'price_asc'  then p.price_piasters end asc,
    case when p_sort = 'price_desc' then p.price_piasters end desc,
    case when p_sort = 'newest'     then p.created_at  end desc,
    rank desc,
    p.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
```

- Ranking: exact title (3) > title starts with (2) > full-text rank (title weighted A over description B) + trigram similarity (small typos); `p.id` keeps the order stable between pages.
- `ts_rank_cd` and `similarity` are computed only for rows that already matched, so the indexes still do the filtering.
- The `'\'` literals assume `standard_conforming_strings = on` (the default).
- Remove `deleted_at` if the table has no soft delete; add any other visibility rule the app uses (`status = 'active'`, `stock > 0` if hidden when out of stock).
- `security definer` would skip RLS: only if truly needed, and then the function must filter by `auth.uid()`/tenant itself.
- **Check the plan as the app's role.** With a select policy that has a real condition, `ilike`/`%`/`@@` are not leakproof, so the planner can't use the trigram or full-text index for `anon`/`authenticated` and scans the whole table (PostgreSQL 16, tested; `using (true)` is not affected). Run `set role anon; explain select ...; reset role;`. If it shows `Seq Scan` on a big table, switch the function to `security definer set search_path = public, extensions` (on Supabase `similarity()` lives in `extensions`; or `''` with every name schema-qualified), keep every visibility/tenant filter in its `where`, return only public columns, `revoke execute ... from public` and grant to `anon, authenticated`, and flag it for a security review.
- A `language sql` function can be inlined and planned without the real query text; if `EXPLAIN ANALYZE` of the call is much slower than the bare query, use `language plpgsql` (normalizes the query once) or add `set plan_cache_mode = force_custom_plan`.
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
