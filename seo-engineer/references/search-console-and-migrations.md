# Search Console, "not indexed" diagnosis, URL and domain migrations

Read this in Fix mode (not in Google, dropped, wrong title, not indexed), before any URL or domain change, and when giving the user the account steps in Plan/Build. The user does the account steps; you give exact numbered steps and never ask for passwords. Menus get renamed: if a step doesn't match what the user sees, tell them to look for the closest name.

---

## 1. Set up Google Search Console (user does this)

1. Open search.google.com/search-console with the Google account that should own the site.
2. Add property → **Domain** (covers `http`/`https`, `www` and subdomains) → copy the TXT record.
3. In the domain's DNS (registrar or Cloudflare) add that TXT record on the root (`@`). Wait a few minutes to an hour → Verify. (Can't edit DNS? Use a **URL prefix** property with the HTML tag method: the code can add it via `metadata.verification.google`.)
4. Sitemaps → submit `https://example.com/sitemap.xml`.
5. URL Inspection → paste the home page and 3–5 key pages → "Request indexing".
6. Add a second owner (a partner or the developer) under Settings → Users and permissions, so access isn't lost.

**Bing Webmaster Tools** (also feeds some AI answer tools): bing.com/webmasters → sign in → **Import from Google Search Console** (fastest) or verify with DNS → submit the sitemap. IndexNow is optional for frequently changing sites.

**Local business:** create/claim a **Google Business Profile** (business.google.com) with the real address or service area, phone, hours, photos. This drives map results far more than any page markup.

**What to expect:** new sites are usually discovered within days and indexed over days to weeks; no one can promise a date or a position. Don't resubmit the same URL daily.

## 2. "My site/page isn't in Google": diagnosis order

Check in this order; stop at the first blocker, fix it, then continue.

| # | Check | How | Fix |
|---|---|---|---|
| 1 | Is it even live? | `site:example.com` in Google; URL Inspection | If the domain is new, submit the sitemap and wait; check DNS/HTTPS with `devops-engineer` |
| 2 | robots.txt blocks it | `curl https://site/robots.txt`; look for `Disallow: /` under `User-agent: *` | Env-based `app/robots.ts`; production allows `/` |
| 3 | `noindex` | View Source for `<meta name="robots" content="noindex">`; `curl -sI` for `X-Robots-Tag` | Remove from production (root layout, `_document`, headers, CMS/plugin setting) |
| 4 | Wrong status | `curl -sI` the URL: 404/5xx, redirect chain, 200 "not found" page | `notFound()`, fix the error, single permanent redirect |
| 5 | Content not in HTML | `curl -s url | grep "<h1"`; URL Inspection → View crawled page | Server-render the page (recipes §5) |
| 6 | Canonical points elsewhere | `<link rel="canonical">` in the HTML; URL Inspection "Google-selected canonical" | Self canonical; fix `metadataBase`; remove canonicals pointing to the home page |
| 7 | Locale problems | IP/cookie redirects, missing hreflang, `/en` canonical to `/ar` | Recipes §4; no IP redirects |
| 8 | Duplicate or thin | Many near-identical pages; "Duplicate without user-selected canonical", "Crawled – currently not indexed" | Merge, improve, canonicalize or noindex; add real content and internal links |
| 9 | Not linked | Page only in the sitemap, no internal links | Link it from navigation, category or related content |
| 10 | Manual action / security | Search Console → Security & Manual actions | Remove the spam pattern (fake markup, doorway pages, hacked content), then request review |

Search Console "Pages" report reasons, in plain words:
- **Excluded by 'noindex' tag** → you told Google not to index it (check it's intended).
- **Blocked by robots.txt** → Google wasn't allowed to read it.
- **Crawled – currently not indexed** → Google read it and didn't find it worth indexing yet: improve content and internal links; don't just resubmit.
- **Discovered – currently not indexed** → found but not read yet: usually a new or large site; better internal links and a clean sitemap help.
- **Alternate page with proper canonical tag** → fine, it's a duplicate pointing at the main page.
- **Duplicate, Google chose different canonical than user** → your canonical is ignored: pages are too similar or signals conflict.
- **Soft 404** → page says "not found"/is nearly empty but returns 200.
- **Page with redirect** → fine for old URLs; a problem if it's in the sitemap.

"Wrong title in results": Google rewrites titles that are too long, stuffed, the same across pages, or don't match the `h1`. Make the title unique, descriptive and close to the `h1`; it updates after the next crawl.

## 3. URL change or domain move (migration playbook)

**Before** (ask the user first; show the plan):
1. Export every old URL that matters: the old sitemap, Search Console → Performance (pages with clicks, last 16 months), and any backlinks report you have.
2. Build the **redirect map**: each old URL → its single best new URL (same content). Not everything to the home page (that's treated as a soft 404). Content removed on purpose → 410 or 404.
3. Implement it: static patterns in `next.config` `redirects()` (`permanent: true`), lookups (`?id=` → slug) in a route handler or middleware returning 301/308 (recipes §6). Remove any older `next.config` redirect for the same path first: it runs before middleware and routes and would shadow the lookup. One hop only; no chains.
4. Update internal links, canonicals, hreflang, sitemap and structured data to the new URLs.
5. Test on staging: run every URL in the map with `curl -sI` and check status and `Location`.

**Launch:**
6. Deploy redirects together with the new URLs (never the new URLs first and redirects "later").
7. Submit the new sitemap. **Keep the old sitemap submitted for a few weeks** too, so Google re-crawls old URLs and sees the redirects.
8. Domain move: verify both domains in Search Console and use **Change of Address** (Settings) on the old property.

**After:**
9. Watch for 4–8 weeks: Pages report (404s rising?), Performance (clicks per page), Crawl stats. Fix any old URL that 404s by adding it to the map.
10. Keep redirects at least a year; ideally forever. Keep the old domain registered and redirecting.

Expect a temporary dip in traffic even when done right; a large lasting drop usually means missing or wrong redirects. Never promise a recovery date.

## 4. Ongoing (Content and Competitive levels)

- Monthly: Pages report (new errors), Performance (pages losing clicks), Core Web Vitals (hand failures to `speed-engineer`), Enhancements (structured data errors).
- Competitive: server log analysis (which URLs Googlebot actually crawls, crawl waste on filters/params), a scheduled crawl with a crawler tool (Screaming Frog has a free tier for small sites; ask before paid tools), and a migration checklist reused for every URL change.
