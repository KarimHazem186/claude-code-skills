# The search box, relevance, synonyms and search logging

Read this before building or reviewing the search input and results list (search-as-you-type, autocomplete, filters in the URL, empty states), when results are "in the wrong order", when adding synonyms or "did you mean", and before logging searches. How the box and results look is `ux-designer`'s; this file covers behaviour and data. Checked December 2026.

---

## 1. Search-as-you-type: debounce, cancel, minimum length

```tsx
'use client';
import { useEffect, useRef, useState } from 'react';

const MIN_LEN = 2;
const DEBOUNCE_MS = 300;

export function useSearch(query: string, filters: Record<string, string>) {
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; items: Item[]; hasMore: boolean }>(
    { status: 'idle', items: [], hasMore: false });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_LEN) { abortRef.current?.abort(); setState({ status: 'idle', items: [], hasMore: false }); return; }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();                 // cancel the previous request
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setState((s) => ({ ...s, status: 'loading' }));
      try {
        const params = new URLSearchParams({ q, ...filters });
        const res = await fetch(`/api/search?${params}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const { items, hasMore } = await res.json();
        setState({ status: 'done', items, hasMore });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setState((s) => ({ ...s, status: 'error' }));
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, JSON.stringify(filters)]);

  return state;
}
```

- **Debounce 250–300 ms**; Enter or the search button searches at once.
- **Cancel stale requests** (`AbortController`) or drop responses whose query isn't the latest; otherwise a slow earlier response overwrites the newer one.
- **Minimum length 2** (Arabic names like «علي» are short; trigram indexes work best from 3 characters, and the limit keeps 2-letter searches cheap).
- Server side: cap length (e.g. 100 characters), trim, return `limit + 1` rows to know `hasMore`, no exact count.
- Keep `q`, filters, sort and page in the URL (`router.replace` with the new search params, debounced) so results are shareable and Back works. Don't push a history entry per keystroke.
- Server components / server actions: the same rules apply (debounce on the client before navigating, limit on the server).
- Autocomplete: a lighter query (titles only, limit 5–8, prefix/trigram on `title_norm`), its own debounce, keyboard navigation and screen-reader roles from `ux-designer`.

## 2. Relevance rules that work for most apps

Order of results, highest first:

1. Exact match of the normalized title.
2. Title starts with the query.
3. Full-text match, title weighted over description (`setweight` A/B), with `ts_rank_cd`.
4. Contains / trigram similarity (small typos).
5. Optional business boost (in stock, popularity, recency) as a small added term, not a replacement for text relevance.
6. **Stable tie-break: `id`** (or `created_at, id`) so the same search gives the same order and pagination doesn't repeat or skip items.

When the user picks a sort (price, newest), sort by it and still tie-break by `id`. When a filter is active, filter in the same query, never after fetching a page (filtering a page of 20 afterwards shows 3 results and hides the rest).

Fixing "wrong order" complaints: collect 10–20 real queries with the result the user expected at the top, run them before and after the change, and keep them as a test (`qa-engineer` can turn it into an automated check).

## 3. Filters and facets

- Basic/Relevant: filters as RPC arguments (`p_category_id`, `p_min_price`, `p_max_price`, `p_in_stock`), validated on the server (numbers are numbers, sort is one of an allowed list).
- Facet counts (how many results per category) only when the UI shows them: one grouped query per search (not per keystroke), on the same filtered set, limited to the top values. Many facets with live counts on a big catalog is a reason for an engine.
- Price in integer minor units (piasters/cents) to match the products table.

## 4. Synonyms

A table you control, applied to the query (expand the query to any of the group's words):

```sql
create table search_synonyms (
  group_id int not null,
  term text not null,               -- stored normalized
  primary key (group_id, term)
);
-- e.g. group 1: موبايل, جوال, تليفون, mobile, phone
--      group 2: تيشيرت, تي شيرت, t-shirt, tshirt
```

- In the RPC: look up the normalized query (or each word) in `search_synonyms`, build the match from all terms of the group (`OR` of `ilike` patterns, or an `or`-combined tsquery built with `plainto_tsquery` per term and `||`). Keep it to whole-query and single-word matches; don't expand every word of a long query.
- Feed the list from the zero-result log (section 6), not from guesses.
- Franco/transliteration (a7med, mo7amed) is a synonyms-style extension for names users actually type in Latin letters; add it when the log shows it.

## 5. Highlighting

- Database: return the matched title and let the client highlight, or use `ts_headline` on the original text for long descriptions (it's slow on big texts: run it only on the final page of results).
- Client: normalize both the query and the displayed text with the same mirror function, find the match position in the normalized string, then mark the same span in the original. This works when normalization keeps a one-to-one character mapping; when tashkeel or tatweel was removed, build an index map while normalizing, or highlight the whole word.
- Render highlights as React elements (`<mark>`), never by injecting HTML built from the query.

### Highlights from the engine or the database are not safe HTML

Meilisearch `_formatted`, Typesense highlights, Algolia `_highlightResult` and Postgres `ts_headline` return the **stored text with tags inserted** (`<em>`, `<mark>`, `<b>`). The stored text is user content (a product name a seller typed, a review, a listing title). If AI renders it with `dangerouslySetInnerHTML` / `v-html` / `innerHTML`, a title like `<img src=x onerror=…>` runs script in the browser of everyone who searches. Don't rely on the engine escaping the source text; its defaults differ and change.

**Ask for plain-text markers, split, and let React escape:**

```ts
// Meilisearch: highlightPreTag / highlightPostTag; Typesense: highlight_start_tag / highlight_end_tag;
// Algolia: highlightPreTag / highlightPostTag. Check the current docs for your engine and version.
// Postgres:
//   ts_headline('simple', description, query, 'StartSel="[[hl]]", StopSel="[[/hl]]", MaxFragments=2')
const MARKERS = /\[\[hl\]\]|\[\[\/hl\]\]/;

export function Highlighted({ text }: { text: string }) {
  const parts = text.split(MARKERS);          // even index = plain text, odd index = match
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>;
}
```

React escapes every piece, so HTML in the data shows as text. A user who types `[[hl]]` into a product name only gets an extra highlight, nothing runs. InstantSearch's own `<Highlight>` component renders safely too; use it instead of reading `_highlightResult` by hand.

If some old code must inject HTML, **escape the source text first and allow only `<mark>`** (a sanitizer such as DOMPurify with `ALLOWED_TAGS: ['mark']`), never the engine's raw output. Same rule for snippets in emails, admin tables and AI answers that quote search results.

**Test:** save a product named `<img src=x onerror=alert(1)>شنطة`, search «شنطة»: the result shows that text literally with «شنطة» marked, and no alert.

## 6. Empty, error and slow states (logic)

- No results: say what was searched («مفيش نتايج لـ "…"»), offer a way forward: remove a filter, check spelling, popular searches or categories; if there were results without the filters, say so.
- Error: a retry, and keep the last good results visible only if they're clearly marked as old; never show results of a previous query under a new one.
- Loading: keep the old list dimmed or show a light skeleton after ~300 ms; don't flash.

## 7. Logging searches (without personal data)

```sql
create table search_queries (
  id bigint generated always as identity primary key,
  query_norm text not null,          -- normalized, max 100 chars
  results int not null,
  filters jsonb,                     -- category id, price range: no free text
  store_id uuid,                     -- tenant, if relevant
  created_at timestamptz not null default now()
);
```

- **No user id, email, phone or IP.** Skip logging queries that look like an email, a phone number or a long number (people paste personal data into search boxes, especially in admin screens).
- Log from the server after the search (not from the browser), at most once per debounced query; sample if volume is high.
- Weekly: top queries, and **zero-result queries** (they show missing products, missing synonyms and normalization gaps). A small admin page or a saved SQL query is enough.
- Retention: keep it short (e.g. 90 days) and aggregate older data.
- Product events like `search_performed` in PostHog/GA4 and their consent are `analytics-engineer`'s; this table is for improving search itself.
