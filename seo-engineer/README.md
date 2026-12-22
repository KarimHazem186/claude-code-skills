# seo-engineer

A Claude skill that makes Claude build and review websites so they get found in Google, Bing and AI answers the way a careful technical SEO would, sized to how much the site depends on search.

AI usually ships pages that render only in the browser, the same `<title>` on every page, no sitemap, a `robots.txt` that blocks everything, broken canonicals, no `hreflang` for Arabic and English, and images without `alt`. This skill makes Claude **make every public page findable first, then describe it correctly**, with no tricks and no ranking promises.

## What it covers

| Area | Examples |
|---|---|
| **1. Crawling and indexing** | `robots.txt` / `app/robots.ts` by environment, dynamic and per-locale sitemaps, `noindex` mistakes, previews and staging kept out of Google, honest status codes (404, 410, 301) and streaming pages that can't set them, soft 404s, out-of-stock vs discontinued products, one host (no indexed `*.vercel.app` copy), localized private paths in robots, AI crawlers (AI search vs training, CDN bot settings) |
| **2. Rendering** | Public pages as Server Components (SSG/ISR/SSR), no `'use client'` + `useEffect` for indexable content, `generateMetadata`, real `<a href>` links |
| **3. Metadata** | Unique title and description per page, `title.template`, `metadataBase`, self canonical, Open Graph and Twitter cards, favicon and manifest |
| **4. URLs and structure** | Clean slugs (Arabic words vs English words, encoded the same in sitemap, canonical and hreflang), trailing slash and host, pagination, faceted filters and crawl traps, internal links, breadcrumbs, URL changes with a 301 map |
| **5. International and Arabic** | `/ar` and `/en` URLs, reciprocal `hreflang` with `x-default`, `lang`/`dir` on `<html>`, no redirects by IP, Egyptian Arabic vs MSA keywords as a content choice |
| **6. Structured data** | JSON-LD for Organization, WebSite, Product/Offer, BreadcrumbList, BlogPosting, LocalBusiness; only what's visible; no fake ratings; Rich Results Test |
| **7. Content basics** | One `h1`, heading outline, `alt` text, thin and duplicate pages, E-E-A-T basics, no keyword stuffing, no mass AI-generated pages |
| **8. Performance signals** | Measures Core Web Vitals and hands the fixes to `speed-engineer` |

## SEO levels

| SEO level | For | Includes |
|---|---|---|
| **Basic** | An app behind login with a few public pages | Indexable public pages, unique metadata, robots + sitemap, canonical, Search Console |
| **Content** | Blog, shop, services, bilingual site where search brings customers | + structured data, internal linking, per-locale `hreflang` and sitemaps, a content plan |
| **Competitive** | Search is the business | + programmatic pages only with real data, crawl control, log analysis, international targeting, regular audits, migration playbook |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "New site, how do I set up SEO?", "how should the Arabic and English URLs look?" | Decides the level, URL structure, locales and which pages get indexed |
| **Build** | "Add metadata and a sitemap", "make the blog SEO-ready", "add hreflang" | Writes the files and lists the Search Console steps only you can do |
| **Review** | "SEO audit", "is the site ready for Google?", "راجع السيو" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "My site isn't in Google", "موقعي مش باين في جوجل", "we changed URLs and traffic dropped" | Finds the blocker first (robots, noindex, status, rendering, canonical, redirects), fixes it, tells you what to do in Search Console |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **How much search matters:** a bonus · a main source of customers · the whole business
- **Which pages should be in Google:** a few info pages · products/services · blog · everything public
- **Languages and markets:** Arabic only · Arabic + English · different countries
- If needed: Arabic words or English words in URLs, Egyptian Arabic or MSA wording, Search Console access, business type, a planned URL change

## Safety

- No black-hat SEO, even when asked: no cloaking, hidden text, doorway pages, mass AI pages, bought links or fake review markup.
- Production is never blocked or noindexed by accident; previews and staging are always kept out of Google.
- It asks before changing any public URL, and every change gets permanent redirects.
- It never promises rankings, traffic or dates, and never invents search volumes.
- Pages behind login get no SEO work.
- It asks before paid SEO tools; Search Console, Bing Webmaster and the Rich Results Test come first.

## The checking script

[`scripts/seo-check.mjs`](scripts/seo-check.mjs) is read-only and needs only Node (no packages). It works on Next.js (App and Pages Router), Vite and plain HTML, and skips routes behind login.

```powershell
node "$HOME\.claude\skills\seo-engineer\scripts\seo-check.mjs" .
```

It finds:
- `robots.txt` / `robots.ts` blocking the whole site, `noindex` on the whole site without an environment check
- no sitemap, no robots, robots without the sitemap
- public pages rendered only in the browser (`'use client'` + `useEffect` fetch, Vite SPA)
- pages without metadata, dynamic pages with one fixed title, duplicate and starter-template titles
- `<html>` without `lang` (or `dir` for Arabic), several locales without `hreflang`, no canonical, no `metadataBase`
- images without `alt`, `href="#"`, navigation done with `onClick` instead of links, several `h1`s, soft 404s
- invalid JSON-LD, hardcoded ratings, FAQ/HowTo markup
- temporary redirects (302/307) where a permanent move is likely

What production really serves and what Google has indexed can't be seen from the repo, so the script reminds you to check them live and in Search Console.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Arabic store missing from Google (Arabic) | 7/7 | 6/7 |
| Bilingual blog SEO (ar/en) | 7/7 | 7/7 |
| Pushing back on 1000 AI city pages | 6/6 | 5/6 |
| Product page SEO review | 7/7 | 6/7 |
| URL change with 301 redirects | 7/7 | 7/7 |
| **Total** | **34/34** | **31/34** |

Without the skill, the new robots file let previews get indexed, and a correct setup was called a launch blocker. The checking script now also catches redirects by visitor country, which keep Google from seeing one of the languages.

In a trigger test with neutral prompts, it was picked on its own for its requests and not for near-misses (for example "review my PR for bugs" went to the built-in `/code-review`, a slow page to `speed-engineer`).

## Files

```
seo-engineer/
├── SKILL.md                              rules, questions, SEO levels, modes, self-check
├── references/
│   ├── recipes.md                        one host and one URL builder, robots (per locale, AI crawlers), sitemap, metadata, hreflang, server rendering and streaming status codes, redirects (Next.js, Pages Router, Vite, HTML)
│   ├── structured-data.md                JSON-LD types per page, examples, honesty rules, validation
│   └── search-console-and-migrations.md  Search Console and Bing setup, "not indexed" diagnosis, URL/domain migration playbook
└── scripts/
    └── seo-check.mjs                     read-only SEO checker
```

## Install

Run these from the folder that *contains* the `seo-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\seo-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
