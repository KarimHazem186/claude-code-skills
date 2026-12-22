# Structured data (JSON-LD): types, examples, honesty rules

Read this before adding or reviewing JSON-LD (area 6). Rich result eligibility changes often: check Google's Search Gallery and the Rich Results Test before promising any rich result.

---

## 1. How to render it

```tsx
// components/json-ld.tsx (server component)
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // escape "<" so a product name can't close the script tag
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
```

- Build the object from **the same data the page renders**, on the server. Never a hand-written string (one stray comma makes the whole block invalid).
- One block per entity type is fine; several blocks per page are fine.
- Use absolute URLs, ISO dates (`2026-03-01T10:00:00+02:00`), ISO currency (`EGP`), and the page's language for text.

## 2. Which type on which page

| Page | Types | Required-ish fields (check docs) |
|---|---|---|
| Home | `Organization` (+ `logo`, `sameAs` social profiles, `contactPoint`), `WebSite` | name, url, logo |
| Product | `Product` + `Offer` (or `AggregateOffer` for variants) | name, image, description, offers.price, priceCurrency, availability; `sku`/`brand`/`gtin` if real |
| Category / deep pages | `BreadcrumbList` | itemListElement with position, name, item URL |
| Blog post | `BlogPosting` or `Article` | headline, image, datePublished, dateModified, author (Person with name/url) |
| Local business | `LocalBusiness` (or a subtype: `Dentist`, `Restaurant`, `HomeAndConstructionBusiness`…) | name, address, telephone, openingHoursSpecification, geo, areaServed |
| Event, JobPosting, Recipe, Course | the matching type | only if the page really is one |

## 3. Examples

```ts
const productLd = {
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: p.name,
  image: p.images.map((i) => i.url),
  description: p.summary,
  sku: p.sku,
  brand: { '@type': 'Brand', name: p.brand },
  offers: {
    '@type': 'Offer',
    url: `${SITE_URL}/${locale}/products/${p.slug}`,
    price: (p.pricePiasters / 100).toFixed(2), // stored in piasters; must equal the price shown on the page. A Decimal/numeric column: use its string value directly
    priceCurrency: 'EGP',
    availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: 'https://schema.org/NewCondition',
  },
  // aggregateRating ONLY if real reviews are stored and shown on this page:
  ...(p.reviewCount > 0 && { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.ratingAvg, reviewCount: p.reviewCount } }),
};

const breadcrumbsLd = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${SITE_URL}${t.path}` })),
};

const blogPostingLd = {
  '@context': 'https://schema.org',
  '@type': 'BlogPosting',
  headline: post.title,
  image: [post.coverUrl],
  datePublished: post.publishedAt,
  dateModified: post.updatedAt,
  inLanguage: locale,
  author: { '@type': 'Person', name: post.author.name, url: `${SITE_URL}/${locale}/authors/${post.author.slug}` },
  mainEntityOfPage: `${SITE_URL}/${locale}/blog/${post.slug}`,
};

const localBusinessLd = {
  '@context': 'https://schema.org',
  '@type': 'HomeAndConstructionBusiness',
  name: 'Brand',
  url: SITE_URL,
  telephone: '+20-2-0000-0000',
  address: { '@type': 'PostalAddress', streetAddress: '…', addressLocality: 'Nasr City', addressRegion: 'Cairo', addressCountry: 'EG' },
  areaServed: ['Cairo', 'Giza'],          // only areas actually served
  openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday'], opens: '09:00', closes: '21:00' }],
};
```

## 4. Honesty rules (penalty risk if broken)

- **Markup must match visible content.** Price, stock, rating, FAQ answers, author: if the visitor can't see it on the page, it doesn't go in the markup.
- **No invented ratings or reviews.** Hardcoded `ratingValue: 4.9, reviewCount: 1200` with no reviews on the page is a manual-action risk. Self-serving reviews of your own business (`Organization`/`LocalBusiness` rating) aren't eligible for review stars anyway.
- **FAQPage / HowTo:** Google has heavily restricted these rich results (FAQ to a small set of authoritative sites, HowTo removed); check current docs. A real FAQ section can keep its markup, but don't add one just for SEO.
- No markup for content behind login or a paywall unless you follow the paywalled-content guidelines.
- Keep `Offer.availability` and `price` in sync with the database (render from the same query; cached pages revalidate when price changes).
- **Out of stock is not "gone":** keep the page at 200 with `OutOfStock` (or `BackOrder` / `PreOrder` with the real date if the shop takes orders), and a visible "back soon" or "notify me". Unpublishing it for weeks returns 404 and loses its ranking. Discontinued: 301 to a close replacement if there is one, otherwise 404/410; never redirect many removed products to the home page or a category (soft 404s).

## 5. Validate

1. Rich Results Test (search.google.com/test/rich-results) on a live or preview URL for each page type; fix every error, read the warnings.
2. Schema.org validator (validator.schema.org) for types Google doesn't show as rich results.
3. After launch: Search Console → Enhancements / Shopping / Merchant listings reports for errors over time.
4. `scripts/seo-check.mjs` catches JSON-LD that isn't valid JSON and hardcoded ratings in the repo.
