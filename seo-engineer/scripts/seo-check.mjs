#!/usr/bin/env node
// seo-check.mjs: part of the seo-engineer skill.
// READ-ONLY. Statically scans a project (Next.js App/Pages Router, Vite/React, plain HTML) for common
// technical SEO problems: robots and noindex mistakes, missing sitemap, pages without metadata,
// duplicate titles, client-only rendered public pages, <html> without lang/dir, locales without
// hreflang, missing canonical, images without alt, temporary redirects, invalid JSON-LD, fake-looking
// ratings, and links search engines can't follow. It never changes a file, never connects to the
// network and needs no packages.
//
// How to run (Node 18+):
//   node <skill>/scripts/seo-check.mjs [project-folder] [--max=15]
//
// It finds patterns, not everything: what production really serves (headers, status codes, robots.txt
// on the live domain) and what Google has indexed must be checked live and in Search Console.
// Routes behind login (route groups like (dashboard), /admin, /account, middleware auth matchers) are
// skipped on purpose: they need no SEO. A finding can be a false positive; read the file first.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.next', '.nuxt', '.output', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', 'storybook-static']);

const files = [];
(function walk(dir, depth = 0) {
  if (depth > 10) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const cache = new Map();
const read = (f) => { if (!cache.has(f)) { try { cache.set(f, fs.readFileSync(f, 'utf8')); } catch { cache.set(f, ''); } } return cache.get(f); };
const exists = (r) => fs.existsSync(path.join(root, r));
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  findings.get(rule).items.push({ where, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 140) });
}

// An expression near a robots/noindex setting that makes it depend on the environment (the correct pattern).
const ENVY = /process\.env|import\.meta\.env|IS_PROD|isProd|isProduction|IS_PRODUCTION|VERCEL_ENV|SITE_ENV|NODE_ENV|APP_ENV|isPreview|IS_PREVIEW|IS_STAGING|isStaging|BLOCK_CRAWLERS|blockCrawlers|ALLOW_INDEXING|allowIndexing/;
const TERNARY = /(^|[^?])\?(?![?.])|&&/;
// True when the setting at idx is guarded by an environment check on the same line, or by an
// `if (…env…)` on one of the two lines above. An env var elsewhere in the file (a sitemap URL,
// metadataBase) does NOT count: that is the common false "looks conditional" case.
function guardedByEnv(src, idx) {
  const lines = src.split('\n');
  const n = lineOf(src, idx) - 1;
  const lineStart = src.lastIndexOf('\n', idx - 1) + 1;
  const before = src.slice(lineStart, idx);
  if (ENVY.test(lines[n]) && (TERNARY.test(before) || /\bif\s*\(/.test(before))) return true;
  for (let k = Math.max(0, n - 2); k < n; k++) if (/\bif\s*\(/.test(lines[k]) && ENVY.test(lines[k])) return true;
  return false;
}

// ------------------------------------------------------------------ detect
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const isNext = Boolean(deps.next);
const isVite = Boolean(deps.vite) && !isNext;
const viteSsr = Object.keys(deps).some((d) => /^(vike|vite-plugin-ssr|vite-react-ssg|vite-ssg|vite-plugin-prerender|@prerenderer\/|react-snap|@astrojs\/|@remix-run\/|@tanstack\/start|@tanstack\/react-start)/.test(d));

const codeExt = /\.(tsx|jsx|ts|js|mjs|cjs|mdx)$/;
const codeFiles = files.filter((f) => codeExt.test(f) && !/\.(test|spec|stories)\.|__tests__|\.d\.ts$/.test(f));
const htmlFiles = files.filter((f) => /\.html?$/.test(f));
const appRe = /^(src\/)?app\//;
const pagesRe = /^(src\/)?pages\//;
const appPages = codeFiles.filter((f) => /^(src\/)?app\/(.*\/)?page\.(tsx|jsx|ts|js)$/.test(rel(f)));
const pagesRouterPages = codeFiles.filter((f) => pagesRe.test(rel(f)) && /\.(tsx|jsx|js|ts)$/.test(f) && !/(^|\/)pages\/(api\/|_app\.|_document\.|_error\.|404\.|500\.)/.test(rel(f)));
const usesPagesRouter = isNext && pagesRouterPages.length > 0;

// Private (behind login) route segments: no SEO needed there.
const PRIVATE_SEG = /^(\([^)]*(dashboard|auth|admin|app|account|protected|private|portal|internal|platform|panel|user)[^)]*\)|admin|dashboard|account|accounts|settings|login|signin|sign-in|signup|sign-up|register|logout|checkout|cart|profile|portal|api|_[^/]*)$/i;
const privateFromMiddleware = new Set();
for (const f of codeFiles.filter((f) => /^(src\/)?(middleware|proxy)\.(ts|js)$/.test(rel(f)))) {
  const src = read(f);
  if (!/auth|session|getUser|token|clerk|supabase|jwt|cookies/i.test(src)) continue;
  const matcher = src.match(/matcher\s*:\s*(\[[\s\S]*?\]|['"`][^'"`]+['"`])/);
  if (!matcher) continue;
  for (const m of matcher[1].matchAll(/['"`]\/([\w-]+)/g)) privateFromMiddleware.add(m[1].toLowerCase());
}
const segsOf = (f) => {
  const r = rel(f).replace(/^(src\/)?(app|pages)\//, '');
  const parts = r.split('/');
  parts.pop();
  if (pagesRe.test(rel(f))) { const base = path.basename(f).replace(/\.\w+$/, ''); if (base !== 'index') parts.push(base); }
  return parts;
};
const isLocaleSeg = (s) => /^\[(locale|lang|lng)\]$/.test(s);
const isPrivate = (f) => segsOf(f).some((s) => PRIVATE_SEG.test(s) || privateFromMiddleware.has(s.toLowerCase()));
const routeOf = (f) => '/' + segsOf(f).filter((s) => !/^\(.*\)$/.test(s) && !isLocaleSeg(s)).join('/');
const isDynamic = (f) => segsOf(f).some((s) => /^\[/.test(s) && !isLocaleSeg(s));

const publicAppPages = appPages.filter((f) => !isPrivate(f));
const publicPagesRouter = pagesRouterPages.filter((f) => !isPrivate(f));
const privateCount = appPages.length + pagesRouterPages.length - publicAppPages.length - publicPagesRouter.length;
const publicCodeFiles = codeFiles.filter((f) => !((appRe.test(rel(f)) || pagesRe.test(rel(f))) && isPrivate(f)));

// Locales
const locales = new Set();
for (const f of codeFiles) {
  const src = read(f);
  for (const m of src.matchAll(/\blocales\s*:\s*\[([^\]]*)\]/g)) for (const l of m[1].matchAll(/['"`]([a-z]{2}(?:-[A-Za-z]{2})?)['"`]/g)) locales.add(l[1]);
  for (const m of src.matchAll(/\b(?:LOCALES|SUPPORTED_LOCALES|locales)\s*=\s*\[([^\]]*)\]/g)) for (const l of m[1].matchAll(/['"`]([a-z]{2}(?:-[A-Za-z]{2})?)['"`]/g)) locales.add(l[1]);
}
for (const f of files) {
  const m = rel(f).match(/(^|\/)(messages|locales|i18n|lang|translations|dictionaries)\/([a-z]{2}(?:-[A-Za-z]{2})?)(\.json|\/)/);
  if (m) locales.add(m[3]);
}
const hasLocaleRoute = files.some((f) => /(^|\/)(src\/)?app\/\[(locale|lang|lng)\]\//.test(rel(f)));
const multiLocale = locales.size >= 2 || hasLocaleRoute;
const hasAr = [...locales].some((l) => /^ar\b/.test(l)) || htmlFiles.some((f) => /<html[^>]*lang=["']ar/i.test(read(f)));

const allSrc = (list) => list.map(read).join('\n');
const codeAndHtml = [...codeFiles, ...htmlFiles];

// ------------------------------------------------------------------ 1. robots and noindex
const robotsTxt = files.filter((f) => /^(public\/|static\/)?robots\.txt$/.test(rel(f)));
const robotsTs = codeFiles.filter((f) => /^(src\/)?app\/robots\.(ts|js|tsx|jsx)$/.test(rel(f)));
const isSite = isNext || isVite || htmlFiles.length > 0;
if (isSite && !robotsTxt.length && !robotsTs.length)
  add('no-robots', 'Low', 'No robots.txt / app/robots.ts: Google can still crawl, but there is nowhere to point to the sitemap or keep crawlers out of /api, cart and search pages.', '(project root)');
for (const f of robotsTxt) {
  const lines = read(f).split('\n');
  let agents = [], inRules = false;
  lines.forEach((raw, i) => {
    const l = raw.replace(/#.*/, '').trim();
    const ua = l.match(/^user-agent\s*:\s*(.+)$/i);
    if (ua) { if (inRules) agents = []; agents.push(ua[1].trim()); inRules = false; return; }
    if (/^(dis)?allow\s*:/i.test(l)) inRules = true;
    if (/^disallow\s*:\s*\/\s*$/i.test(l) && agents.some((a) => a === '*' || /googlebot|bingbot/i.test(a)))
      add('robots-blocks-all', 'Critical', 'robots.txt blocks the whole site ("Disallow: /") for all crawlers: nothing new gets crawled. Usually left over from staging. Make it environment-based (app/robots.ts) so only previews block.', `${rel(f)}:${i + 1}`, raw);
  });
  if (!/^\s*sitemap\s*:/im.test(read(f))) add('robots-no-sitemap', 'Low', 'robots.txt does not point to the sitemap ("Sitemap: https://…/sitemap.xml").', rel(f));
  if (isNext) add('robots-static', 'Low', 'Static robots.txt is the same on production and previews: preview/staging URLs may get crawled. Prefer app/robots.ts that blocks unless production.', rel(f));
}
for (const f of robotsTs) {
  const src = read(f);
  const m = src.match(/disallow\s*:\s*(\[\s*)?['"`]\/['"`]/);
  if (m && !guardedByEnv(src, m.index)) add('robots-blocks-all', 'Critical', 'app/robots.ts disallows "/" without checking the environment: production is blocked from crawling. Block only when not production.', `${rel(f)}:${lineOf(src, m.index)}`, m[0]);
  if (!m && !ENVY.test(src)) add('robots-not-env-based', 'Low', 'robots.ts allows crawling everywhere: preview/staging deployments may get indexed. Return disallow "/" when not production (and/or send X-Robots-Tag noindex).', rel(f));
  if (!/sitemap/.test(src)) add('robots-no-sitemap', 'Low', 'robots.ts does not list the sitemap URL.', rel(f));
}
if (robotsTxt.some((f) => /^public\//.test(rel(f))) && robotsTs.length)
  add('two-robots', 'Medium', 'Both public/robots.txt and app/robots.ts exist: they conflict. Keep only app/robots.ts.', rel(robotsTxt[0]));

const NOINDEX = /robots\s*:\s*\{[^}]*\bindex\s*:\s*false|robots\s*:\s*['"`][^'"`]*noindex|<meta[^>]+name=["']robots["'][^>]*noindex|<meta[^>]+content=["'][^"']*noindex[^>]*name=["']robots["']|X-Robots-Tag['"]?\s*[,:]\s*(value\s*:\s*)?['"][^'"]*noindex/gi;
const rootish = (f) => {
  const r = rel(f);
  return /^(src\/)?app\/(\[(locale|lang|lng)\]\/)?layout\.(tsx|jsx|ts|js)$/.test(r) || /^(src\/)?app\/\((?![^)]*(dashboard|auth|admin|app|account|protected|private|portal))[^)]*\)\/layout\./.test(r)
    || /^(src\/)?pages\/_(app|document)\./.test(r) || /^(next\.config\.\w+|vercel\.json|netlify\.toml|_headers|public\/_headers)$/.test(r) || /^(src\/)?(middleware|proxy)\.(ts|js)$/.test(r)
    || (/\.html?$/.test(r) && /(^|\/)index\.html?$/.test(r));
};
for (const f of files.filter((f) => rootish(f) || /\.html?$/.test(f) || ((appRe.test(rel(f)) || pagesRe.test(rel(f))) && codeExt.test(f)))) {
  const src = read(f);
  for (const m of src.matchAll(NOINDEX)) {
    const conditional = guardedByEnv(src, m.index) || guardedByEnv(src, m.index + m[0].length - 1);
    const where = `${rel(f)}:${lineOf(src, m.index)}`;
    if ((appRe.test(rel(f)) || pagesRe.test(rel(f))) && isPrivate(f)) continue; // noindex behind login is fine
    if (conditional) continue; // the correct pattern: noindex only off-production
    if (rootish(f)) {
      add('noindex-sitewide', 'Critical', 'noindex set for the whole site (root layout, _document, headers or index.html) without an environment check: Google drops every page. Make it depend on the environment.', where, m[0]);
    } else add('page-noindex', 'Low', 'This public page is noindex: make sure that is intended (thank-you pages, filters) and not a copy-paste.', where, m[0]);
  }
}

// ------------------------------------------------------------------ 2. sitemap
const sitemaps = files.filter((f) => /^(src\/)?app\/(.*\/)?sitemap(\.xml)?(\/route)?\.(ts|js|tsx)$/.test(rel(f)) || /^(public\/|static\/)?sitemap[\w-]*\.xml$/.test(rel(f)) || /next-sitemap\.config\.\w+$/.test(rel(f)) || /^(src\/)?pages\/sitemap(\.xml)?\.(ts|js|tsx)$/.test(rel(f)));
if (isSite && !sitemaps.length && (publicAppPages.length + publicPagesRouter.length + htmlFiles.length) > 0)
  add('no-sitemap', 'Medium', 'No sitemap (app/sitemap.ts, public/sitemap.xml or next-sitemap): Google finds new and deep pages slower. Generate it from the database for dynamic pages.', '(project root)');
if (multiLocale && sitemaps.length && !sitemaps.some((f) => /alternates|languages|hreflang|xhtml:link/.test(read(f))))
  add('sitemap-no-locales', 'Low', 'The sitemap has no per-locale alternates: fine if every page has hreflang in its head; otherwise add alternates.languages.', rel(sitemaps[0]));

// ------------------------------------------------------------------ 3. rendering: client-only public pages
const FETCHY = /\bfetch\(|axios|supabase|\.from\(\s*['"`]|getDocs?\(|firestore|prisma\.|\/api\//;
const isClient = (src) => /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*\s*['"]use client['"]/.test(src);
for (const f of publicAppPages) {
  const src = read(f);
  if (isClient(src) && ((/useEffect/.test(src) && FETCHY.test(src)) || /\buseSWR\(|\buseQuery\(/.test(src)))
    add('client-only-content', 'High', 'Public page is "use client" and loads its content in the browser (useEffect/SWR/React Query): crawlers and link previews see an empty page and no real title. Fetch in a server component and keep only interactive parts client-side.', rel(f), routeOf(f));
}
for (const f of publicPagesRouter) {
  const src = read(f);
  if (/useEffect/.test(src) && FETCHY.test(src) && !/getStaticProps|getServerSideProps|getInitialProps/.test(src))
    add('client-only-content', 'High', 'Pages Router page fetches its content in useEffect with no getStaticProps/getServerSideProps: the HTML has no content. Load it on the server.', rel(f), routeOf(f));
}
if (isVite && !viteSsr && htmlFiles.some((f) => /<div[^>]+id=["'](root|app)["'][^>]*>\s*<\/div>/.test(read(f))))
  add('spa-client-rendered', 'Medium', 'Vite single-page app: every URL sends an empty <div id="root">. If these pages must be found in Google or shared as links, prerender the public pages or serve them from a server-rendered framework (ask first).', rel(htmlFiles.find((f) => /id=["'](root|app)["']/.test(read(f)))));

// ------------------------------------------------------------------ 4. metadata, titles, canonical
const HAS_META = /export\s+(const\s+metadata\b|(async\s+)?function\s+generateMetadata\b|const\s+generateMetadata\b)/;
const layoutsIn = (dir) => codeFiles.filter((f) => path.dirname(f) === dir && /(^|\/)layout\.(tsx|jsx|ts|js)$/.test(rel(f)));
const rootLayouts = codeFiles.filter((f) => /^(src\/)?app\/(\[(locale|lang|lng)\]\/)?layout\.(tsx|jsx|ts|js)$/.test(rel(f)));
const rootHasMeta = rootLayouts.some((f) => HAS_META.test(read(f)));
const titles = new Map();
const noteTitle = (t, where) => { if (!t || /\$\{/.test(t)) return; const k = t.trim().toLowerCase(); if (!titles.has(k)) titles.set(k, { shown: t.trim(), where: [] }); titles.get(k).where.push(where); };
const DEFAULT_TITLES = /^(create next app|vite \+ react( \+ ts)?|react app|my app|next\.js app|document|untitled)$/i;

for (const f of rootLayouts) {
  const src = read(f);
  const m = src.match(/title\s*:\s*(?:\{\s*default\s*:\s*)?(['"`])([^'"`]+)\1/);
  if (m && DEFAULT_TITLES.test(m[2].trim())) add('default-title', 'Medium', 'The site title is still the starter template\'s: it shows in Google and link previews.', `${rel(f)}:${lineOf(src, m.index)}`, m[2]);
}
for (const f of publicAppPages) {
  const src = read(f);
  const own = HAS_META.test(src);
  const sibling = layoutsIn(path.dirname(f)).some((l) => HAS_META.test(read(l)));
  if (own) {
    const mi = src.search(/export\s+const\s+metadata\b/);
    if (mi >= 0 && isDynamic(f) && !/generateMetadata/.test(src))
      add('dynamic-page-static-metadata', 'High', 'Dynamic page with a fixed metadata object: every product/post gets the same title and description. Use generateMetadata built from the page\'s data.', `${rel(f)}:${lineOf(src, mi)}`, routeOf(f));
    else if (mi >= 0) {
      const m = src.slice(mi).match(/title\s*:\s*(['"`])([^'"`]+)\1/);
      if (m) noteTitle(m[2], `${rel(f)}:${lineOf(src, mi + m.index)}`);
      if (!/description\s*:/.test(src.slice(mi, mi + 1500))) add('no-description', 'Low', 'Page metadata has no description: Google will pick a random snippet.', rel(f), routeOf(f));
    }
    continue;
  }
  if (sibling && !isDynamic(f)) continue;
  if (isDynamic(f)) {
    if (sibling && layoutsIn(path.dirname(f)).some((l) => /generateMetadata/.test(read(l)))) continue;
    add('dynamic-page-no-metadata', 'High', 'Dynamic page with no generateMetadata: every product/post shares one title and description in Google. Build them from the page\'s data.', rel(f), routeOf(f));
  } else if (routeOf(f) === '/' && rootHasMeta) continue;
  else add('page-no-metadata', 'Medium', 'Public page with no metadata of its own: it shows the layout\'s default title. Add a unique title and description.' + (isClient(src) ? ' ("use client" pages can\'t export metadata: move it to a server page or a layout.)' : ''), rel(f), routeOf(f));
}
for (const f of publicPagesRouter) {
  const src = read(f);
  const m = src.match(/<title>\s*([^<{]+?)\s*<\/title>/);
  if (m) noteTitle(m[1], `${rel(f)}:${lineOf(src, m.index)}`);
  else if (!/<title|NextSeo|<Seo\b|<SEO\b|<Meta\b|<Head\b/.test(src)) add('page-no-metadata', 'Medium', 'Pages Router page without a <title> (next/head): it shows a default or empty title.', rel(f), routeOf(f));
}
for (const f of htmlFiles) {
  const src = read(f);
  if (!/<html/i.test(src) || /(^|\/)(public\/)?(google|yandex|bing)\w*\.html$|BingSiteAuth/.test(rel(f))) continue;
  const m = src.match(/<title>\s*([^<]*?)\s*<\/title>/i);
  if (!m || !m[1]) add('html-no-title', 'High', 'HTML page without a <title>.', rel(f));
  else { noteTitle(m[1], `${rel(f)}:${lineOf(src, m.index)}`); if (DEFAULT_TITLES.test(m[1])) add('default-title', 'Medium', 'The page title is still the starter template\'s.', `${rel(f)}:${lineOf(src, m.index)}`, m[1]); }
  if (!/<meta[^>]+name=["']description["']/i.test(src) && !isVite) add('no-description', 'Low', 'HTML page without a meta description.', rel(f));
}
for (const { shown: t, where } of titles.values()) if (new Set(where.map((w) => w.split(':')[0])).size >= 2)
  for (const w of where) add('duplicate-title', 'Medium', 'The same title is used on several pages: Google may treat them as duplicates and searchers can\'t tell them apart. Make each title describe its page.', w, t);

const allCode = allSrc(codeFiles) + '\n' + allSrc(htmlFiles);
const publicPageCount = publicAppPages.length + publicPagesRouter.length + htmlFiles.length;
const usesParams = [...publicAppPages, ...publicPagesRouter].some((f) => /searchParams|useSearchParams|router\.query/.test(read(f)));
if (publicPageCount && !/canonical/i.test(allCode)) {
  if (multiLocale || usesParams) add('no-canonical', 'Medium', `No canonical URLs anywhere, while ${multiLocale ? 'the site has several locales' : 'pages read query parameters'}: the same content is reachable at several URLs and Google picks one for you. Add a self canonical (alternates.canonical) per page.`, '(code)');
  else add('no-canonical', 'Low', 'No canonical URLs: add a self canonical (alternates.canonical) on indexable pages.', '(code)');
}
if (isNext && appPages.length && /(canonical|url)\s*:\s*['"`]\/|images\s*:\s*\[?\s*(\{\s*url\s*:\s*)?['"`]\/|languages\s*:\s*\{[^}]*['"`]\//.test(allCode) && !/metadataBase/.test(allCode))
  add('no-metadataBase', 'Medium', 'Relative canonical/og:image/hreflang URLs are used without metadataBase in the root layout: relative canonical and og:image URLs resolve wrong (or to localhost). Set metadataBase: new URL(SITE_URL).', rootLayouts[0] ? rel(rootLayouts[0]) : '(app)');

// ------------------------------------------------------------------ 5. html lang/dir, hreflang
const htmlTagFiles = [...codeFiles.filter((f) => /(^|\/)layout\.(tsx|jsx|js|ts)$|(^|\/)_document\.(tsx|jsx|js|ts)$/.test(rel(f))), ...htmlFiles];
const pagesI18n = /i18n\s*:\s*\{[^}]*locales/.test(allSrc(codeFiles.filter((f) => /^next\.config\./.test(rel(f)))));
for (const f of htmlTagFiles) {
  const src = read(f);
  for (const m of src.matchAll(/<(html|Html)\b([^>]*)>/g)) {
    const where = `${rel(f)}:${lineOf(src, m.index)}`;
    if (!/\blang\s*=/.test(m[2]) && !(m[1] === 'Html' && pagesI18n)) add('html-no-lang', 'High', '<html> without lang: search engines and screen readers have to guess the language. Set it on the server per locale (lang="ar" / "en").', where, m[0]);
    else if (hasAr && !/\bdir\s*=/.test(m[2])) add('html-no-dir', 'Medium', 'The site has Arabic but <html> has no dir: Arabic pages should be dir="rtl" from the server.', where, m[0]);
  }
}
if (multiLocale) {
  const hasHreflang = /\blanguages\s*:|hreflang|hrefLang/.test(allCode);
  const intlMw = codeFiles.some((f) => /^(src\/)?(middleware|proxy)\.(ts|js)$/.test(rel(f)) && /next-intl\/middleware/.test(read(f)));
  if (!hasHreflang) {
    if (intlMw && !/alternateLinks\s*:\s*false/.test(allCode)) add('hreflang-headers-only', 'Low', 'Locales have no hreflang in page metadata; next-intl middleware sends them as Link headers. Check they are right in production, or add alternates.languages per page.', '(middleware)');
    else add('no-hreflang', 'High', `Several locales (${[...locales].join(', ') || '[locale] routes'}) but no hreflang anywhere: Google may show the wrong language or treat versions as duplicates. Add alternates.languages (each locale + x-default) on every localized page and in the sitemap.`, '(code)');
  } else if (!/x-default/.test(allCode)) add('no-x-default', 'Low', 'hreflang without x-default: add one for visitors whose language doesn\'t match.', '(code)');
}

// ------------------------------------------------------------------ 6. images, links, headings
const nextImageFile = (src) => /from\s+['"]next\/image['"]/.test(src);
for (const f of [...publicCodeFiles.filter((f) => /\.(tsx|jsx|js|mdx)$/.test(f)), ...htmlFiles]) {
  const src = read(f), r = rel(f);
  for (const m of src.matchAll(/<(img|Image)\b((?:=>|[^>])*?)\/?>/g)) {
    if (m[1] === 'Image' && !nextImageFile(src)) continue;
    if (/\balt\s*=|\{\s*\.\.\./.test(m[2])) continue;
    add('img-no-alt', 'Medium', 'Image without an alt attribute: image search and screen readers get nothing. Describe the image in the page\'s language (alt="" only for decorative images).', `${r}:${lineOf(src, m.index)}`, m[0].slice(0, 90));
  }
  for (const m of src.matchAll(/href\s*=\s*(\{\s*)?["']#["']/g))
    add('href-hash', 'Medium', 'Link with href="#": crawlers can\'t follow it. Use a real URL (<Link href="/…">) or a <button> for actions.', `${r}:${lineOf(src, m.index)}`, m[0]);
  for (const m of src.matchAll(/onClick\s*=\s*\{/g)) {
    const win = src.slice(m.index, m.index + 180);
    if (!/router\.(push|replace)\(|\bnavigate\(|window\.location(\.href)?\s*=|location\.assign\(/.test(win)) continue;
    const lt = src.lastIndexOf('<', m.index);
    const tag = (src.slice(lt + 1).match(/^([A-Za-z][\w.]*)/) ?? [])[1];
    if (!tag || /^(a|Link|form)$/.test(tag)) continue;
    add('onclick-navigation', 'Medium', 'Navigation done with onClick on a non-link element: crawlers don\'t click, so the target page isn\'t discovered. Use <Link href> (style it as needed).', `${r}:${lineOf(src, m.index)}`, `<${tag} onClick=…>`);
  }
  if ((appPages.includes(f) || pagesRouterPages.includes(f) || /\.html?$/.test(f)) && (src.match(/<h1\b/g) ?? []).length > 1)
    add('multiple-h1', 'Low', 'More than one <h1> on the page: use one h1 that says what the page is, then h2/h3.', r);
}

// Soft 404: a dynamic public page that renders "not found" text without notFound()
for (const f of publicAppPages.filter(isDynamic)) {
  const src = read(f);
  const m = src.match(/not\s+found|no longer available|غير موجود|مش موجود|غير متوفر/i);
  if (m && !/notFound\(/.test(src)) add('soft-404', 'Medium', 'The page shows a "not found" message without calling notFound(): it answers 200, a soft 404. Call notFound() so the status is 404.', `${rel(f)}:${lineOf(src, m.index)}`, m[0]);
}

// ------------------------------------------------------------------ 7. structured data
function checkJson(body, where) {
  const t = body.trim();
  if (!t || /\$\{/.test(t)) return;
  try { JSON.parse(t); } catch (e) { add('jsonld-invalid', 'High', 'JSON-LD block is not valid JSON: Google ignores the whole block. Build it with JSON.stringify from an object.', where, String(e.message).slice(0, 80)); }
}
for (const f of htmlFiles) {
  const src = read(f);
  for (const m of src.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) checkJson(m[1], `${rel(f)}:${lineOf(src, m.index)}`);
}
for (const f of codeFiles) {
  const src = read(f);
  for (const m of src.matchAll(/application\/ld\+json/g)) {
    const win = src.slice(m.index, m.index + 4000);
    const s = win.match(/__html\s*:\s*(['"`])((?:\\[\s\S]|(?!\1)[\s\S])*)\1/) ?? win.match(/>\s*\{\s*(`)((?:\\[\s\S]|(?!`)[\s\S])*)`\s*\}\s*<\/script>/);
    if (s) checkJson(s[1] === "'" ? s[2].replace(/\\'/g, "'") : s[2], `${rel(f)}:${lineOf(src, m.index)}`);
  }
}
for (const f of [...codeFiles, ...htmlFiles]) {
  const src = read(f);
  for (const m of src.matchAll(/["']?(ratingValue|reviewCount|ratingCount)["']?\s*:\s*["']?\d+(\.\d+)?["']?/g))
    add('hardcoded-rating', 'Medium', 'Rating/review numbers are hardcoded in structured data: unless they come from real reviews shown on the page this is fake-review markup (manual penalty risk). Build them from stored reviews or remove them.', `${rel(f)}:${lineOf(src, m.index)}`, m[0]);
  const faq = src.match(/["']@type["']\s*:\s*["'](FAQPage|HowTo)["']/);
  if (faq) add('faq-howto-markup', 'Low', 'FAQPage/HowTo markup: Google shows these rich results only for a few sites now (check current docs). Keep it only if the FAQ is visible and real.', `${rel(f)}:${lineOf(src, faq.index)}`, faq[1]);
}

// ------------------------------------------------------------------ 8. redirects
for (const f of files.filter((f) => /^next\.config\.\w+$|^vercel\.json$/.test(rel(f)))) {
  const src = read(f);
  for (const m of src.matchAll(/["']?permanent["']?\s*:\s*false|["']?statusCode["']?\s*:\s*30[27]/g))
    add('temporary-redirect', 'Medium', 'Temporary redirect (307/302). If this is a permanent move (old URL → new URL), use permanent: true (308/301) so Google moves the old URL\'s signals to the new one.', `${rel(f)}:${lineOf(src, m.index)}`, m[0]);
}
// Redirecting by visitor country/IP: Googlebot crawls mostly from the US, so it may never see the other locales.
for (const f of codeFiles.filter((f) => /^(src\/)?(middleware|proxy)\.(ts|js)$/.test(rel(f)))) {
  const src = read(f);
  const m = src.match(/request\.geo|req\.geo|\.geo\?*\.country|x-vercel-ip-country|cf-ipcountry|x-country|geoip|ipCountry/i);
  if (m && /redirect\(/i.test(src)) add('geo-redirect', 'High', 'Middleware redirects by visitor country/IP: Googlebot crawls mostly from the US, so it is always sent to one locale and the others may never be indexed. Never redirect a URL that already has a locale; for bare "/" use a cookie or Accept-Language, and offer a "switch language" banner instead of forcing it.', `${rel(f)}:${lineOf(src, m.index)}`, m[0]);
}
for (const f of files.filter((f) => /(^|\/)_redirects$/.test(rel(f)))) {
  read(f).split('\n').forEach((l, i) => { if (/\s30[27]!?\s*$/.test(l)) add('temporary-redirect', 'Medium', 'Temporary redirect (302/307) in _redirects: use 301 for permanent moves.', `${rel(f)}:${i + 1}`, l); });
}

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
console.log('seo-check (read-only) — ' + root);
const stack = isNext ? `Next.js (${[appPages.length ? 'App Router' : '', usesPagesRouter ? 'Pages Router' : ''].filter(Boolean).join(' + ') || 'no pages found'})` : isVite ? `Vite${viteSsr ? ' + prerender/SSR' : ' SPA'}` : htmlFiles.length ? 'static HTML' : 'unknown';
console.log(`Detected: ${stack} | public pages: ${publicAppPages.length + publicPagesRouter.length + (isNext ? 0 : htmlFiles.length)} | skipped behind login: ${privateCount} | locales: ${[...locales].join(', ') || (hasLocaleRoute ? '[locale] route' : 'none')} | robots: ${robotsTs.length ? 'app/robots' : robotsTxt.length ? 'robots.txt' : 'none'} | sitemap: ${sitemaps.length ? rel(sitemaps[0]) : 'none'}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo — confirm live and in Search Console: what production really serves (robots.txt, X-Robots-Tag, status codes, redirects), that preview/staging URLs are noindex, what Google has indexed (Pages report), structured data in the Rich Results Test, and Core Web Vitals (hand fixes to speed-engineer).');
process.exitCode = 0;
