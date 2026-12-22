---
name: seo-engineer
description: Makes AI-built websites easy for Google, Bing and AI answers to find, read and show correctly, sized to the site. ALWAYS use it, even for a quick question, when the site is missing from Google or dropped out, pages are not indexed, results show the wrong title or language, or URLs or the domain are changing. Covers robots.txt, sitemaps, noindex, status codes, Search Console, server rendering of public pages, unique titles and descriptions, Open Graph, canonical URLs, clean URLs, internal links, hreflang for Arabic and English, structured data (JSON-LD), headings, alt text and redirects in migrations. Also use when building or launching public pages or for an SEO audit. Not needed for pages behind login, Core Web Vitals fixes (speed-engineer), or UI text and translation (ux-designer). Triggers include "SEO", "show up in Google", "Google search", "indexing", "sitemap", "robots.txt", "meta tags", "Search Console", "hreflang", "structured data", "سيو", "جوجل", "مش باين في جوجل", "أرشفة", "الظهور في البحث".
---

# SEO Engineer: pages Google can find, read and show correctly

AI usually ships pages that render only in the browser, the same `<title>` on every page, no sitemap, a `robots.txt` left over from staging that blocks everything, broken canonicals, no `hreflang` for Arabic and English, and images without `alt`. This skill makes you build public pages the way a careful technical SEO would, **sized to how much the site depends on search**.

Four principles drive every decision:

1. **First make it findable, then make it attractive.** A page that is blocked, noindexed, client-only or returns the wrong status code can't rank no matter how good its title is. Fix crawl and index problems before anything else.
2. **One page, one URL, one purpose, one language.** Every indexable page has its own URL, title, description and canonical; every language version has its own URL linked with `hreflang`.
3. **Write for people, mark up the truth.** No tricks: no cloaking, hidden text, fake reviews in markup, doorway pages or bought links. Structured data describes only what is visible on the page.
4. **No promises about rankings.** Nobody controls Google. You make the site technically correct and the content useful; you never promise positions, traffic numbers or dates, and you never invent search volumes.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "New site, how do I set up SEO? / what pages should we have / bilingual site structure" | Ask, decide the SEO level, URL structure, locales and the list of indexable pages; write the decisions down |
| **Build** | "Add metadata / sitemap / robots / structured data / hreflang / make the blog SEO-ready" | Write the files following [references/recipes.md](references/recipes.md), then the self-check |
| **Review** | "SEO audit / is the site ready for Google / راجع السيو" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "Not in Google / dropped from Google / wrong title in results / not indexed / we changed URLs and traffic fell" | Find the blocker first (robots, noindex, status, rendering, canonical, redirects), fix it, then tell the user exactly what to do in Search Console |

For a small Build change (one page's metadata, one alt text) keep it light: no questionnaire, no report.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack and rendering:** `package.json` — Next.js (App Router `app/` or Pages Router `pages/`, version), Vite/React SPA, Astro, Remix, Nuxt, plain HTML. Which public pages are `'use client'` and fetch their content in `useEffect`.
- **Crawl files:** `app/robots.ts`, `public/robots.txt`, `app/sitemap.ts`, `public/sitemap*.xml`, `next-sitemap.config.js`. Any `noindex` in the root layout, `_document`, `index.html`, `next.config` headers or `middleware`.
- **Metadata:** `export const metadata` / `generateMetadata` per page, `metadataBase`, `title.template`, `openGraph`, `alternates` (canonical, languages), favicon/`icon`, `manifest`.
- **Locales:** `app/[locale]/`, next-intl / next-i18next config, `messages/ar.json`, `<html lang dir>`.
- **URLs:** dynamic routes (`[slug]`, `[id]`), query params used for content (`?id=`, `?color=`, `?page=`), redirects in `next.config`, `vercel.json`, `middleware`.
- **Which routes are public:** route groups like `(dashboard)`, `(auth)`, `admin`, `account` and middleware auth matchers are behind login: **they need no SEO**, only `noindex` or a login redirect.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## SEO profile` (and `## UX profile` for languages). If it exists, use it and skip Step 2.

Then run [`scripts/seo-check.mjs`](scripts/seo-check.mjs) (read-only, Node only) for a quick list of pattern findings.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, Build of new public pages and Review: ask first. Fix: if the blocker is obvious (`Disallow: /`, noindex in production), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line ("You already have `/ar` and `/en` routes, so I'll link them with hreflang").

Pick the most useful 4 from this pool:

1. **How much search matters** — "How do people find the site?"
   Options: Mostly by name or links I share (search is a bonus) · Google is a main source of customers · Google is the business (content site, shop with many products) · Not sure
2. **Public pages** — "Which pages should appear in Google?"
   Options: Only home + a few info pages (the app is behind login) · Home + products/services pages · Home + blog/articles · Everything public, including categories and search filters
3. **Languages and markets** — "Which languages and countries?"
   Options: Arabic only (Egypt) · Arabic + English, same content · Arabic + English for different countries · English only
4. **Arabic URLs** (only for Arabic content) — "How should Arabic page addresses look?"
   Options: English words in the URL (`/ar/products/cotton-shirt`, easy to share) · Arabic words in the URL (`/ar/منتجات/قميص-قطن`, matches the search words but looks encoded when shared) · Decide for me
5. **Arabic wording** (content sites only) — "Which Arabic do your customers search with?"
   Options: Egyptian words ("تكييف", "سباك", "شقق للإيجار") · Formal Arabic (MSA) · Both, depending on the page · Not sure, check with real searches
6. **Search Console access** — "Do you have Google Search Console set up for the domain?"
   Options: Yes, I can open it · No, help me set it up · I don't know what that is
7. **Business type** (for structured data) — Options: Online shop · Local business with an address (clinic, restaurant, service area) · Blog/media · SaaS/app
8. **Planned URL change** (only if a migration is mentioned) — "Are the old URLs already in Google?" Options: Yes, the site has traffic · No, it's new · Not sure
9. **AI crawlers** (public content sites) — "Should AI tools (ChatGPT, Perplexity, Claude) show and learn from your pages?" Options: Show in AI answers, no training · Show and allow training · Block all AI crawlers · Not sure, leave as is

If the user can't be asked (non-interactive run, no question tool) or doesn't know: state the assumed answers in one line and continue; never stop with only questions. Assume **search is a main source, public pages = home + products/services (+ blog if present), the languages already in the code, English-word slugs, Search Console not set up, AI crawlers left as found (no new blocks)**, and continue.

Offer to save the answers:

```markdown
## SEO profile
- SEO level: Basic | Content | Competitive   (decided YYYY-MM-DD)
- Indexable: home, /products/*, /blog/*, /about, /contact. Not indexed: /dashboard, /account, /cart, search results, previews
- Locales: /ar (default, x-default), /en; hreflang in metadata + sitemap
- Slugs: English words, lowercase, hyphens; no trailing slash
- Structured data: Organization, WebSite, Product, BreadcrumbList, BlogPosting
- Search Console: domain property verified (DNS); sitemap submitted YYYY-MM-DD; Bing Webmaster imported
- Host: https://example.com only (default platform domain 308s to it)
- AI crawlers: appear in AI search yes; training: no (GPTBot, ClaudeBot, Google-Extended, CCBot blocked); CDN bot settings checked
- Always use the `seo-engineer` skill when adding public pages, changing URLs, metadata, robots, sitemaps or locales.
```

---

## Step 3 — Pick the SEO level

Sized by **how much the business depends on being found in search**, not by how big the code is. Write it as `SEO level: …` (other skills have their own scales; never mix them). When you tell the user, explain it in plain words the first time (e.g. "Basic: Google can find and correctly show your few public pages; nothing more is needed because your app lives behind login"); never the bare label.

| SEO level | When | What it includes |
|---|---|---|
| **Basic** | An app behind login with a few public pages (home, pricing, about); people arrive by name or shared links | Public pages server-rendered and indexable; unique title + description each; `robots` + `sitemap`; canonical; `lang`; Open Graph image; previews noindex; Search Console + Bing set up |
| **Content** | Blog, shop, services or bilingual site where search brings customers | Basic, plus: structured data per page type, internal linking and breadcrumbs, per-locale URLs with `hreflang` and per-locale sitemaps, a content plan (which pages answer which searches), category/filter rules |
| **Competitive** | Search is the business: thousands of products or articles, several countries, a competitive market | Content, plus: programmatic pages only with real unique data, crawl budget and faceted-navigation control, server log analysis, international targeting, scheduled audits, a migration playbook with a full 301 map |

Never jump a level because a tool or blog says so. Name the trigger that would move the project up (e.g. "when you add a blog", "when you sell in a second country").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here; code recipes, structured data examples and the migration/Search Console steps are in the references. **Read the matching reference before writing code for that area.**

### 1. Crawling and indexing: Google is allowed in, and sees the right pages

**Why:** one leftover `Disallow: /` or a `noindex` in the root layout hides the whole site, and AI copies both from staging setups all the time.

**Do:** (Next.js `robots.ts`/`sitemap.ts` and other stacks in [references/recipes.md](references/recipes.md))
- **Production allows crawling; previews and staging never do.** Decide `robots` and `noindex` from the environment (`VERCEL_ENV` or your own `SITE_ENV`), never by editing a file before launch. Block only when the environment is explicitly preview/staging, so a missing variable never hides production. Staging also needs a password or `X-Robots-Tag: noindex`.
- **`robots.txt` blocks only what must not be crawled** (`/api/`, `/admin`, cart, internal search, infinite filter combinations) and points to the sitemap. Rules are prefix matches, so with locale prefixes list each one (`/ar/cart`, `/en/search`); `Disallow: /cart` doesn't block `/ar/cart`. **`robots.txt` doesn't remove pages from Google; `noindex` does**, and Google must be allowed to crawl a page to see its `noindex`.
- **A sitemap lists only canonical, indexable, 200-status URLs**, generated from the database for dynamic pages, with an accurate `lastmod` (or none). Over 50,000 URLs, split into a sitemap index (check current limits in Google's docs). Per-locale URLs carry their `hreflang` alternates.
- **Status codes tell the truth:** a missing product returns **404** (`notFound()`), a deleted one 404 or **410**, a moved one a **permanent redirect** (301/308). A "Product not found" page with status 200 is a **soft 404**. Once a page streams (a `loading.tsx` in its segment or any parent, `<Suspense>` above the lookup) the 200 is already sent, so `notFound()` and `redirect()` there can't set the status: look up before streaming and redirect in `next.config` or middleware ([references/recipes.md](references/recipes.md) §4).
- **Products that run out:** temporarily out of stock stays 200 and visible with `availability: OutOfStock` (or `BackOrder`/`PreOrder`); discontinued with a close replacement → 301 to it; otherwise 404/410. Never unpublish a seasonal item for weeks, and never redirect removed products to the home page or a category in bulk (Google treats that as soft 404s).
- **One host:** the platform's default domain (`*.vercel.app`, Netlify, Railway) counts as production too; 308 the platform's default domain and `www.` to `SITE_URL` in middleware (only when `NEXT_PUBLIC_SITE_URL` is set; leave other hosts alone, so an internal proxy host can't loop), or at least `X-Robots-Tag: noindex` there.
- **AI crawlers are a choice, not an accident:** appearing in AI answers (OAI-SearchBot, PerplexityBot, Claude-SearchBot; Google's AI features follow Googlebot) is separate from allowing training (GPTBot, ClaudeBot, Google-Extended). Ask the owner, write it in robots and the profile, and check the CDN/WAF bot settings (Cloudflare can block AI crawlers by default) ([references/recipes.md](references/recipes.md) §2).
- Pages behind login: no SEO work; keep them out of the sitemap and send logged-out visitors to login (or `noindex`).

**Verify:** `curl -sI https://site/` shows 200 and no `X-Robots-Tag: noindex`; `https://site/robots.txt` and `/sitemap.xml` open in production; a preview URL shows `noindex`; the platform's default host (`<project>.vercel.app`) 308s to the real domain; `robots.txt` blocks a localized private path (`/ar/cart`); a fake product URL returns 404 with curl (not 200 from a streamed page); Search Console's URL Inspection says "URL is on Google" or names the reason.

### 2. Rendering: the content is in the HTML, not only after JavaScript

**Why:** Google can render JavaScript, but later and not always; other search engines, link previews (WhatsApp, Facebook, X) and many AI crawlers often don't. Client-only pages show up empty or with the wrong title.

**Do:**
- **Public pages are Server Components** (Next.js App Router) rendered with SSG/ISR (`generateStaticParams`, `revalidate`) or SSR. Fetch on the server; keep `'use client'` for interactive pieces (buttons, galleries, cart), not the whole page.
- **Never `'use client'` + `useEffect(fetch…)` for indexable content** (product details, article body, category lists). Move the fetch to the server component and pass data down.
- Metadata per page with `export const metadata` or `generateMetadata` (which can reuse the page's cached fetch). Pages Router: `getStaticProps`/`getServerSideProps` + `next/head`. Vite SPA with public pages: prerender those pages or move them to a framework that renders on the server (ask first; it's a big change).
- Links are real `<a href>` (`<Link>`), not `onClick` + `router.push` on a `div`; no `href="#"`. Crawlers follow links, they don't click.

**Verify:** `curl -s https://site/products/x | grep -i "<h1\|<title"` shows the real product name; View Source (not DevTools) contains the text; URL Inspection → "View crawled page" shows the content.

### 3. Metadata: every page introduces itself correctly

**Why:** the title and description are what people see in results and link previews; the same "Create Next App" on every page wastes all of them.

**Do:** (templates in [references/recipes.md](references/recipes.md))
- **Unique `title` and `description` on every indexable page**, built from the page's data for dynamic pages. Title roughly 50–60 characters with the main subject first and the brand at the end via `title.template` (`%s | Brand`); description roughly 120–155 characters, a real summary. Google may rewrite them; good ones get rewritten less.
- `metadataBase` set once in the root layout so canonical and Open Graph URLs are absolute.
- **A self-referencing canonical** on every indexable page (`alternates.canonical`), pointing at the clean URL (no tracking params, no sort/filter params unless that filtered page is meant to be indexed).
- Open Graph + Twitter card: title, description, an image of about 1200×630 per page or per type (`opengraph-image.tsx` can generate it), `locale` (`ar_EG`, `en_US`).
- Favicon (`app/icon.png`/`favicon.ico`), `apple-icon`, and a `manifest` if it's installable.
- Titles and descriptions in Arabic pages are written in Arabic (the words come from the message files, which `ux-designer` owns; you own that each page has them).

**Verify:** run `scripts/seo-check.mjs` for missing and duplicate titles; open 3 page types and read `<title>`, `<meta name="description">`, `<link rel="canonical">`, `og:image` in View Source; paste a URL into a link-preview checker or a WhatsApp chat.

### 4. URLs, site structure and migrations

**Why:** URLs are the address Google stores; changing them without redirects throws away everything the old ones earned.

**Do:**
- **Clean, stable, lowercase, hyphenated slugs** (`/products/cotton-shirt`), not `?id=123`. Pick one trailing-slash style and one host (`www` or not, HTTPS) and redirect the others permanently.
- **Arabic slugs:** Arabic words in the URL match what people search but are percent-encoded when copied; English or transliterated slugs share cleanly. Both work for Google; pick one per the profile and keep it. Build every URL (sitemap, canonical, hreflang, JSON-LD) with one helper that percent-encodes Arabic slugs the same way (`encodeURI`), so the alternates match. Never change it later without redirects.
- Every indexable page is reachable by a normal link within a few clicks from home: navigation, category pages, related items, breadcrumbs (`BreadcrumbList` markup on deep pages). No orphan pages that exist only in the sitemap.
- **Pagination:** each page has its own URL (`?page=2` or `/page/2`), a self canonical (not to page 1), and real links between pages. Infinite scroll also needs those paginated URLs.
- **Faceted filters and internal search are crawl traps:** filter combinations get `noindex` or a canonical to the main category, sort/view params never get indexed; internal search results are `noindex` and blocked if they explode. Index a filter page only if people search for it and it has a real heading and text (e.g. "red dresses").
- **Ask before changing any public URL.** A URL change or domain move needs a full old → new **301/308 map**, one hop, kept for at least a year; follow the migration steps in [references/search-console-and-migrations.md](references/search-console-and-migrations.md).

**Verify:** each old URL answers with one permanent redirect to the right new URL (`curl -sI`); no redirect chains or loops; internal links point straight at final URLs.

### 5. International and Arabic: the right language for the right searcher

**Why:** without `hreflang`, Google may show the English page to Arabic searchers, or treat the two versions as duplicates.

**Do:** (code in [references/recipes.md](references/recipes.md))
- **One URL per language** (`/ar/…`, `/en/…`, or subdomains/ccTLDs for different countries). Never the same URL switching language by cookie or browser setting.
- **`hreflang` on every localized page:** each version lists itself and all its siblings (`ar`, `en`, optionally `ar-EG`) plus `x-default`, **reciprocally**. Only link versions that really exist (a post without an English translation gets no `en` alternate). Put them in `alternates.languages` and/or in the sitemap.
- **Each locale's canonical points to itself**, never from `/en` to `/ar`.
- `<html lang="ar" dir="rtl">` / `lang="en"` set on the server per locale (the RTL layout itself belongs to `ux-designer`).
- **Never auto-redirect by IP.** Googlebot crawls mostly from the US and would never see the Arabic pages. Redirecting only the bare `/` to a locale (with `x-default` set) or showing a "switch language" banner is fine.
- **Egyptian Arabic vs MSA is a content choice:** Egyptians often search in Egyptian words ("شقق للإيجار في التجمع", "تكييف") and sometimes in Franco or English. Check real searches (Search Console queries, Google autocomplete, Keyword Planner) instead of guessing; never invent search volumes. Arabic search normalization inside the app (أ/ا/إ, ة/ه, ى/ي) belongs to `search-engineer`.

**Verify:** View Source of `/ar/x` and `/en/x` shows matching `hreflang` sets with `x-default`; both return 200 with self canonicals; Search Console shows both locales indexed after a few weeks.

### 6. Structured data (JSON-LD): describe what's on the page, honestly

**Why:** it helps Google understand the page and can earn rich results (price, stock, breadcrumbs, article date). Wrong or fake markup earns nothing or a manual penalty.

**Do:** (examples and eligibility notes in [references/structured-data.md](references/structured-data.md))
- **JSON-LD in a `<script type="application/ld+json">`**, built with `JSON.stringify` from the same data the page shows (escape `<` as `\u003c`: `JSON.stringify(data).replace(/</g, '\\u003c')`).
- By page type: `Organization` + `WebSite` (home), `Product` + `Offer` (price, currency `EGP`, availability), `BreadcrumbList`, `Article`/`BlogPosting` (headline, dates, author), `LocalBusiness` (real address, phone, hours).
- **Only mark up what the visitor can see.** No `aggregateRating`/`review` unless real reviews are shown on that page; no ratings on your own Organization/LocalBusiness; no hidden FAQ. FAQ and HowTo rich results are now heavily limited (check Google's current docs); don't add them just for SEO.
- Validate every type with Google's Rich Results Test and the Schema.org validator before launch.

**Verify:** Rich Results Test passes with no errors for each page type; Search Console → Enhancements shows no new errors.

### 7. Content basics: one clear page for one clear need

**Why:** technical SEO only gets a page considered; useful, original content is what ranks.

**Do:**
- **One `<h1>` per page** that says what the page is; headings (`h2`, `h3`) in order, as an outline, not for styling.
- **`alt` on every meaningful image**, describing it in the page's language (`alt=""` for decorative ones). Descriptive file names help image search.
- **No thin or duplicate pages:** every indexable page has something of its own (real product details, a real article, a real service area). Near-duplicates get merged, canonicalized or `noindex`.
- **E-E-A-T basics:** who is behind the site (about, contact, real address/phone if local), author names on articles, dates, sources, honest policies (shipping, returns).
- **No keyword stuffing, no hidden text, no mass AI-generated pages.** Mass-produced pages with little unique value (one per city, per keyword) are treated as spam ("scaled content abuse", doorway pages). AI can help draft; a person checks facts and adds real experience.
- Wording, tone and translation are `ux-designer`'s (and the user's); you own the structure and that each page targets a real search.

**Verify:** the scan shows no image without `alt` and no page with two `h1`s; for each page type, ask "what search is this page the best answer for?" and have an answer.

### 8. Performance signals: measure, then hand off

**Why:** Core Web Vitals (LCP, INP, CLS) are a ranking signal and affect users, but fixing them is `speed-engineer`'s job.

**Do:** check PageSpeed Insights / Search Console's Core Web Vitals report for the main page types, note the failing metric and URL group, and **hand it to `speed-engineer`** (images, fonts, JavaScript size, caching). Keep only the SEO side: the main content and `<h1>` are in the server HTML, and the LCP image isn't hidden behind client-only rendering.

**Verify:** the report lists the metric, the page type and "handed to speed-engineer"; no performance rewrite happens inside an SEO change.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Write the page map: `Page type | URL pattern (per locale) | Indexed? | Title pattern | Structured data | In sitemap?`.
3. Decide locales, slugs, trailing slash and host; list what the user must do (Search Console, Bing, Google Business Profile for a local business). Offer to save the SEO profile.

### Build
1. Step 1, and the profile (ask if missing).
2. Read [references/recipes.md](references/recipes.md); write `robots`, `sitemap`, metadata, canonical/hreflang and JSON-LD for the pages in scope, adapted to the project's real data functions and locales.
3. Run `scripts/seo-check.mjs` again; then the self-check.
4. Give the user the steps only they can do (verify Search Console, submit the sitemap, request indexing for key pages), numbered and exact.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/seo-check.mjs`](scripts/seo-check.mjs), then read the real files behind each finding (a finding can be a false positive).
3. Report in the user's language:
   - **Profile** (2–4 lines)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = how much of the site it hides from search × how likely: production `Disallow: /` or root `noindex` is Critical; client-only product pages High; a missing OG image Low.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
1. **Find the blocker first,** in this order: robots.txt → `noindex` (meta and `X-Robots-Tag`) → status code (404, soft 404, 5xx, redirect chain) → rendering (content missing from HTML) → canonical pointing elsewhere → hreflang/locale redirects → duplicate or thin content. Use the "not indexed" table in [references/search-console-and-migrations.md](references/search-console-and-migrations.md).
2. Fix it in code. For a URL change, build the full redirect map and keep the old URLs answering with permanent redirects.
3. Tell the user what to do in Search Console (URL Inspection → Request indexing for key pages, resubmit the sitemap, watch the Pages report) and what to expect: **recovery takes days to weeks, no exact date**.
4. Add the check that would have caught it (env-based robots, a test that `/robots.txt` in production isn't `Disallow: /`, the scan in CI if `qa-engineer`/`devops-engineer` set one up).

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns being found in search: crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang. It measures Core Web Vitals but hands the fixes to `speed-engineer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **No black-hat SEO, even when asked:** no cloaking (different content for Googlebot), hidden text or links, keyword stuffing, doorway pages, mass auto-generated pages, link schemes or bought links, fake reviews or ratings markup. Explain the penalty risk in plain words and offer the honest version.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`): they aren't in the user's project. Say what to do instead.
- **Never block or noindex production by accident, and always noindex previews and staging.** Any change to `robots`, `noindex` or `X-Robots-Tag` must be environment-based and checked against production.
- **Ask before changing public URLs or the domain.** Every change needs a permanent redirect map; show it first.
- **Never promise rankings, traffic or dates, and never invent search volumes or competitor numbers.** Point to real data sources (Search Console, Keyword Planner, Bing Webmaster) and say what is a guess.
- **Pages behind login don't need SEO.** Don't add metadata, sitemaps or structured data to dashboards; make sure they aren't indexed.
- **Ask before paid tools or services** (Ahrefs, Semrush, paid SEO plugins, rank trackers). Free first: Search Console, Bing Webmaster, Rich Results Test, PageSpeed Insights.
- **Never weaken security or tests to make something pass:** no making private pages public for indexing, no turning off auth checks for crawlers, no skipping a failing test.
- **Stay inside the request.** Build what was asked, plus only what that part can't be correct without (a new public page needs its title, description and canonical; a new locale needs `hreflang`). Other gaps you notice (structured data, a blog plan, Core Web Vitals) go in a short "next steps" list for the user to choose, not into the files.
- **The user does the account steps:** verifying Search Console/Bing, adding DNS TXT records, Google Business Profile. Give exact numbered steps; never ask for their passwords.
- Explain each step in one line a non-expert understands ("robots.txt is a note to Google saying which pages it may read"). Talk in the user's language; commands, file names and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Production allows crawling; previews/staging are `noindex` (environment-based); nothing important is blocked in `robots.txt`
- [ ] A sitemap lists only canonical, 200-status, indexable URLs (per locale where relevant) and is referenced in `robots.txt`
- [ ] Indexable content is in the server HTML (no `'use client'` + `useEffect` fetch for it); links are real `<a href>`
- [ ] Every indexable page has a unique title and description, a self canonical, Open Graph; `metadataBase` set
- [ ] Missing pages return 404/410 (checked with curl, not after streaming), moved pages a single permanent redirect; out-of-stock stays 200; no soft 404s or bulk redirects to home
- [ ] One host (default platform domain redirects); localized private paths blocked; the AI crawler choice is written down
- [ ] Locales: one URL per language, reciprocal `hreflang` with `x-default`, `lang`/`dir` on `<html>`, no IP redirects
- [ ] JSON-LD is valid, matches what's visible, no fake ratings; tested in Rich Results Test (or the user was told how)
- [ ] One `h1` per page, `alt` on meaningful images, no thin/duplicate or mass-generated pages
- [ ] Core Web Vitals issues measured and handed to `speed-engineer`, not fixed here
- [ ] No ranking/traffic promises or invented numbers; Search Console steps given to the user; SEO profile saved or offered
