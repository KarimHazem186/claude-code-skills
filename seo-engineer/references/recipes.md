# Recipes: robots, sitemaps, metadata, hreflang, redirects

Read this before writing SEO code in Build or Fix mode. Next.js App Router first (the user's usual stack), then Pages Router, Vite/React SPA and plain HTML. Adapt names (`getProduct`, `SITE_URL`) to the project's real data functions and env vars; check the current Next.js docs for your version if an API looks different.

---

## 1. Environment: one switch for "is this production?"

```ts
// lib/site.ts
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://example.com'; // no trailing slash
// Block only what is explicitly NOT production. If no variable is set, the site stays crawlable,
// so a forgotten env var on a new host can never hide the live site from Google.
// SITE_ENV (set by you, e.g. SITE_ENV=staging on test copies) wins; otherwise Vercel's VERCEL_ENV
// ('production' | 'preview' | 'development'; a separate staging project on Vercel still says 'production'); unset = production.
const ENV = process.env.SITE_ENV ?? process.env.VERCEL_ENV ?? 'production';
export const IS_PROD = !['preview', 'development', 'staging'].includes(ENV);
export const LOCALES = ['ar', 'en'] as const;
export const DEFAULT_LOCALE = 'ar';
// shared Open Graph fields: a page's own openGraph replaces the layout's, so pages spread this in too
export const baseOpenGraph = (locale: string, brand: string) =>
  ({ siteName: brand, locale: locale === 'ar' ? 'ar_EG' : 'en_US', type: 'website' as const });
```

Everything that allows or blocks crawling reads `IS_PROD`. Never hardcode `Disallow: /` or `index: false` "until launch".

## 2. robots

```ts
// app/robots.ts
import type { MetadataRoute } from 'next';
import { IS_PROD, SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  if (!IS_PROD) return { rules: { userAgent: '*', disallow: '/' } }; // previews and staging
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/dashboard', '/cart', '/search'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
```

Delete any `public/robots.txt` when you add `app/robots.ts` (two sources confuse everyone). Blocking in robots.txt stops crawling, not indexing: to remove a page from results use `noindex` and leave it crawlable.

Preview/staging belt and braces (a robots.txt is only a request):

```ts
// app/layout.tsx (root) — inside metadata
robots: IS_PROD ? { index: true, follow: true } : { index: false, follow: false },
```

or a header in `next.config` / middleware: `X-Robots-Tag: noindex` when not production. Some platforms add this to preview URLs already; check the response headers rather than assuming.

## 3. Sitemap (dynamic, per locale)

```ts
// app/sitemap.ts
import type { MetadataRoute } from 'next';
import { SITE_URL, LOCALES, DEFAULT_LOCALE } from '@/lib/site';
import { getPublishedProducts } from '@/lib/products';

export const revalidate = 3600; // rebuild hourly

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await getPublishedProducts({ select: ['slug', 'updatedAt', 'availableLocales'] }); // only published, not deleted
  const staticPaths = ['', '/about', '/contact', '/products'];

  // url + alternates only for the locales that really exist; x-default = default locale if present, else the first one
  const entry = (path: string, locales: readonly string[] = LOCALES, lastModified?: Date) => {
    const xDefault = locales.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : locales[0];
    const languages = { ...Object.fromEntries(locales.map((x) => [x, `${SITE_URL}/${x}${path}`])), 'x-default': `${SITE_URL}/${xDefault}${path}` };
    return locales.map((l) => ({ url: `${SITE_URL}/${l}${path}`, lastModified, alternates: { languages } }));
  };

  return [
    ...staticPaths.flatMap((p) => entry(p)),
    ...products.flatMap((p) => entry(`/products/${p.slug}`, p.availableLocales, p.updatedAt)),
  ];
}
```

- Only URLs that return 200, are canonical and indexable. No login pages, no filtered/sorted URLs, no redirects.
- `lastModified` only if it's the real content change date; `priority`/`changeFrequency` are ignored by Google, skip them.
- Over ~50,000 URLs: `generateSitemaps()` to split by id ranges (check the current limit in Google's docs).
- If a post exists in one language only, emit only that locale and no alternates for the missing one.

## 4. Metadata

Root layout (defaults + template):

```tsx
// app/[locale]/layout.tsx
import type { Metadata } from 'next';
import { SITE_URL, IS_PROD, baseOpenGraph } from '@/lib/site';

export async function generateMetadata({ params }: { params: Promise<{ locale: 'ar' | 'en' }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getMessages(locale); // the project's i18n loader
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t.seo.homeTitle, template: `%s | ${t.seo.brand}` },
    description: t.seo.homeDescription,
    robots: IS_PROD ? undefined : { index: false, follow: false },
    openGraph: baseOpenGraph(locale, t.seo.brand),
    twitter: { card: 'summary_large_image' },
  };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body>{children}</body>
    </html>
  );
}
```

A dynamic page (server component, real status codes, canonical, hreflang):

```tsx
// app/[locale]/products/[slug]/page.tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getProductBySlug } from '@/lib/products';
import { baseOpenGraph } from '@/lib/site';

const load = cache(getProductBySlug); // one DB call shared by metadata and the page

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug, locale);
  if (!p) return {};
  const t = await getMessages(locale);               // the project's i18n loader
  const path = `/products/${slug}`;
  return {
    title: p.name,                                   // template adds " | Brand"
    description: p.summary.slice(0, 155),
    alternates: {
      canonical: `/${locale}${path}`,                // self canonical, per locale
      languages: { ...p.availableLocales.reduce((a, l) => ({ ...a, [l]: `/${l}${path}` }), {}), 'x-default': `/${p.availableLocales.includes('ar') ? 'ar' : p.availableLocales[0]}${path}` },
    },
    // a child openGraph/twitter object replaces the parent's whole object: repeat the shared fields
    openGraph: { ...baseOpenGraph(locale, t.seo.brand), title: p.name, description: p.summary, images: [{ url: p.imageUrl, width: 1200, height: 630 }] },
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  const p = await load(slug, locale);
  if (!p) notFound();                                 // real 404, not "not found" text with 200
  return (/* <h1>{p.name}</h1> … <ProductJsonLd product={p} /> … <AddToCart id={p.id} /> (client island) */);
}

export async function generateStaticParams() { /* optional: prebuild popular slugs */ return []; }
export const revalidate = 300; // ISR
```

If slugs differ per language (`/ar/products/قميص-قطن` vs `/en/products/cotton-shirt`), store each locale's slug and build `languages` from that, not from the same slug.

Other pieces:
- `app/opengraph-image.tsx` (or per route) generates a 1200×630 image; or set `openGraph.images` per page.
- `app/icon.png`, `app/apple-icon.png`, `app/manifest.ts`.
- `not-found.tsx` gives a helpful 404 page (status stays 404).
- Private routes: `export const metadata = { robots: { index: false } }` in the `(dashboard)` layout; they still need auth (that is `security-engineer`'s).

## 5. Client-only page → server page (the most common AI mistake)

Before:

```tsx
'use client';
export default function Page({ params }) {
  const [p, setP] = useState(null);
  useEffect(() => { supabase.from('products').select('*').eq('slug', params.slug).single().then(({ data }) => setP(data)); }, []);
  return p ? <h1>{p.name}</h1> : <Spinner />;
}
```

After: remove `'use client'`, fetch with the server client in the page (as in section 4), keep interactive parts (`AddToCart`, image gallery) as small client components that receive data as props. Loading UI moves to `loading.tsx` (skeletons are `speed-engineer`'s).

## 6. Redirects

Permanent moves with a known pattern:

```js
// next.config.js
async redirects() {
  return [
    { source: '/blog/:slug', destination: '/ar/blog/:slug', permanent: true },   // 308, treated like 301
    { source: '/:path*', has: [{ type: 'host', value: 'www.example.com' }], destination: 'https://example.com/:path*', permanent: true },
  ];
}
```

`permanent: false` (307) is for temporary moves only. **`next.config` redirects run before middleware and routes:** when you add a lookup handler for an old path, delete any `next.config` redirect with the same `source`, or it shadows your handler. Old URLs that need a database lookup (`/product?id=123` → `/products/cotton-shirt`) can't be written as a static rule; use a route handler or middleware:

```ts
// app/product/route.ts  (old URL: /product?id=123)
import { NextResponse } from 'next/server';
import { getSlugById } from '@/lib/products';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const slug = id ? await getSlugById(id) : null;
  if (!slug) return new NextResponse('Not found', { status: 404 }); // or 410 if it was deleted on purpose
  return NextResponse.redirect(new URL(`/products/${slug}`, url.origin), 301); // one hop, permanent
}
```

For thousands of fixed pairs, a redirect map table/JSON read by middleware works too. Keep redirects at least a year (ideally forever); update internal links to the new URLs so they don't depend on the redirect.

## 7. Pages Router

```tsx
import Head from 'next/head';
export const getStaticProps = async ({ params }) => { const p = await getProduct(params.slug); return p ? { props: { p }, revalidate: 300 } : { notFound: true }; };
export default function Product({ p }) {
  return (<>
    <Head>
      <title>{`${p.name} | Brand`}</title>
      <meta name="description" content={p.summary} />
      <link rel="canonical" href={`https://example.com/products/${p.slug}`} />
      <link rel="alternate" hrefLang="ar" href={`https://example.com/ar/products/${p.slug}`} />
      <link rel="alternate" hrefLang="en" href={`https://example.com/en/products/${p.slug}`} />
      <link rel="alternate" hrefLang="x-default" href={`https://example.com/ar/products/${p.slug}`} />
    </Head>
    <h1>{p.name}</h1>
  </>);
}
```

`lang`/`dir` go in `pages/_document.tsx` (`<Html lang={locale} dir=...>`). Sitemap: `next-sitemap` or a `pages/sitemap.xml.ts` with `getServerSideProps` writing XML.

## 8. Vite / React SPA and plain HTML

- A Vite SPA sends an empty `<div id="root">` to crawlers. For a few public pages (home, pricing, about): prerender them at build time (a prerender plugin or `vite-react-ssg`; check what fits the router) or keep the marketing pages as static HTML/Astro next to the app. For many content pages, moving them to Next.js/Astro is the honest fix; **ask first**.
- Per-route titles in an SPA (`react-helmet-async`) help Google a bit but not link previews or other crawlers.
- Plain HTML: each file has `<html lang>`, its own `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph tags; `robots.txt` and `sitemap.xml` in the web root.

## 9. Quick checks from a terminal

```bash
curl -sI https://example.com/ | grep -i -E "^HTTP|x-robots-tag|location"
curl -s https://example.com/robots.txt
curl -s https://example.com/sitemap.xml | head -40
curl -s https://example.com/ar/products/x | grep -o -i -E "<title>[^<]*|rel=\"canonical\"[^>]*|hreflang=\"[^\"]*\"[^>]*|<h1[^>]*>[^<]*"
curl -sI "https://example.com/product?id=123"    # expect one 301/308 to the new URL
curl -s -o /dev/null -w "%{http_code}\n" https://example.com/products/does-not-exist   # expect 404
```
