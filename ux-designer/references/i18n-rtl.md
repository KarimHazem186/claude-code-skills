# Translation (i18n), Arabic and right-to-left

Read this before adding a language, building any screen in a multi-language app, or reviewing translation/RTL.

---

## 1. Pick the library (use what's there; ask before adding)

| Stack | First choice | Notes |
|---|---|---|
| Next.js App Router | `next-intl` | Server components support, ICU plurals, locale routing (`/[locale]/…`), `getTranslations` on the server |
| Next.js Pages Router | `next-intl` or `next-i18next` | |
| React + Vite / Remix / React Router | `react-i18next` (+ `i18next`) | Plurals via `_zero/_one/_two/_few/_many/_other` key suffixes |
| Vue / Nuxt | `vue-i18n` / `@nuxtjs/i18n` | |
| SvelteKit | Paraglide or `svelte-i18n` | |
| React Native / Expo | `i18next` + `expo-localization`; RTL via `I18nManager` (needs an app reload) | |

Ask before adding one, and before changing URLs to include the locale (it affects links, SEO and middleware).

**Where the locale comes from (in this order):** the URL (`/ar/...`) → a saved cookie/user setting → the browser's `Accept-Language` → the default. The language switcher keeps the user on the same page and saves the choice.

---

## 2. Message files

```json
// messages/en.json
{
  "cart": {
    "title": "Your cart",
    "items": "{count, plural, =0 {No items} one {# item} other {# items}}",
    "remove": "Remove {name}",
    "empty": { "title": "Your cart is empty", "action": "Browse products" }
  },
  "errors": { "phone_invalid": "Enter an Egyptian mobile number, like 01012345678" }
}
```

```json
// messages/ar.json
{
  "cart": {
    "title": "سلة المشتريات",
    "items": "{count, plural, =0 {لا توجد منتجات} one {منتج واحد} two {منتجان} few {# منتجات} many {# منتجًا} other {# منتج}}",
    "remove": "إزالة {name}",
    "empty": { "title": "سلتك فاضية", "action": "تصفح المنتجات" }
  },
  "errors": { "phone_invalid": "اكتب رقم موبايل مصري، زي 01012345678" }
}
```

- **Keys by meaning** (`cart.empty.title`), not by English text. Group by screen/feature.
- **Every key in every file.** A missing Arabic key shows English (or the key name) in the middle of an Arabic page. `scripts/ux-lint.mjs` compares the files.
- **Variables, not concatenation:** `t('remove', { name })`, never `t('remove') + ' ' + name`. Word order differs between languages.
- **Tone:** decide once (formal Modern Standard Arabic vs Egyptian/colloquial) and keep it across the app. Store it in the UX profile. Buttons and errors short and direct.
- Things people forget to translate: `alt`, `aria-label`, `placeholder`, `title`, page `<title>` and meta description, toasts, validation errors, emails/SMS templates, PDF/invoice text, empty states, server error codes, `Intl` currency names, the date picker.
- Content from the database (product names, categories) is **not** UI text: it needs per-language columns or a translations table. That's a data-model decision (`system-designer`); flag it, don't hardcode it.

---

## 3. Plurals

Arabic has **6 plural categories** (CLDR): `zero`, `one`, `two`, `few` (3–10, and 103–110, 203–210…: n % 100 in 3–10), `many` (11–99, and 111–199…: n % 100 in 11–99), `other` (100–102, 200–202, 1000…, and fractions). English has 2. Any code like `count === 1 ? 'item' : 'items'` or `${count} منتجات` is wrong for Arabic.

- ICU (next-intl, react-intl, vue-i18n with ICU): `{count, plural, zero {…} one {…} two {…} few {…} many {…} other {…}}`. `=0` matches exactly 0 in any language.
- i18next: keys `items_zero`, `items_one`, `items_two`, `items_few`, `items_many`, `items_other`, called with `t('items', { count })`.
- No library: `new Intl.PluralRules(locale).select(count)` returns the category.
- Test Arabic with **0, 1, 2, 3, 11, 100** (one of each category).

---

## 4. Numbers, money, dates

```ts
const nf = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' });
nf.format(1250.5);           // en: "EGP 1,250.50"  ar-EG: "‏١٬٢٥٠٫٥٠ ج.م.‏"

new Intl.NumberFormat('ar-EG-u-nu-latn', { style: 'currency', currency: 'EGP' }).format(1250.5); // Western digits in Arabic
new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: userTz }).format(date);
new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-1, 'day');   // "yesterday" / "أمس"
```

- **Digits:** `ar-EG` defaults to Arabic-Indic digits (١٢٣), while plain `ar` gives Western digits in some runtimes and Arabic-Indic in others. **Always say it explicitly:** `ar-EG-u-nu-latn` for Western (123), `ar-EG-u-nu-arab` for Arabic-Indic (١٢٣), following the profile. Server and browser can otherwise render different digits (a hydration mismatch). Be consistent across the whole app (including the date picker and charts).
- **Inputs accept both** digit styles regardless of display (normalize, see forms-inputs.md).
- Money stays integer minor units in the database; format only for display.
- Dates stored in UTC, shown in the user's time zone. Calendars: Gregorian by default; ask if Hijri dates are needed.
- Phone numbers, codes, IDs and emails inside Arabic text: wrap in `<bdi>` or `dir="ltr"` so `+20 10 1234 5678` doesn't flip.

---

## 5. Direction (RTL)

Set it on the server, per locale, before the page paints:

```tsx
// app/[locale]/layout.tsx
const dir = ['ar', 'he', 'fa', 'ur'].includes(locale) ? 'rtl' : 'ltr';
return <html lang={locale} dir={dir}>…</html>;
```

**Logical properties instead of left/right:**

| Physical (avoid) | Logical (use) — Tailwind | CSS |
|---|---|---|
| `ml-4` / `mr-4` | `ms-4` / `me-4` | `margin-inline-start/end` |
| `pl-4` / `pr-4` | `ps-4` / `pe-4` | `padding-inline-start/end` |
| `left-0` / `right-0` | `start-0` / `end-0` | `inset-inline-start/end` |
| `text-left` / `text-right` | `text-start` / `text-end` | `text-align: start/end` |
| `rounded-l` / `rounded-r` | `rounded-s` / `rounded-e` | `border-start-start-radius`… |
| `border-l` / `border-r` | `border-s` / `border-e` | `border-inline-start/end` |
| `float-left` | `float-start` | `float: inline-start` |
| `space-x-4` (older Tailwind) | `gap-4` on flex, or `rtl:space-x-reverse` | `gap` |

- Flexbox and grid follow `dir` automatically (`flex-row` starts at the right in RTL). Don't add `flex-row-reverse` for RTL.
- Exceptions that stay physical: things tied to the screen, not reading direction (a map control, a phone's notch side). Use `ltr:`/`rtl:` variants when a value really differs.
- Transforms and animations (`translate-x-*`, slide-in drawers) don't flip by themselves: use `rtl:-translate-x-*` or logical animation direction. A drawer that slides from the "start" side opens from the right in Arabic.
- Third-party components: check that dialogs, dropdowns, date pickers, carousels, toasts and charts support `dir` (Radix/shadcn: pass `dir` or wrap with `DirectionProvider`).

**Mirror** (flip with `rtl:-scale-x-100` or the icon set's RTL variant): back/forward arrows, chevrons in lists and breadcrumbs, "next" buttons, progress/steppers, undo/redo, send, reply, text-alignment icons, sliders' direction.
**Don't mirror:** logos, play/pause/media controls, checkmarks, clocks, charts' time axis (debatable; keep it consistent), images of real objects, numbers, music notation, icons with text in them.

**Mixed text:** user names, product codes and anything typed by users can be any direction: render with `dir="auto"` or `<bdi>`. Input fields for email, URL, phone and code get `dir="ltr"` even in Arabic UIs (and `text-end` so they align with the Arabic labels if you like).

---

## 6. Arabic typography

- A font designed for Arabic: IBM Plex Sans Arabic, Noto Sans Arabic, Noto Kufi Arabic, Cairo, Tajawal, Almarai (load via `next/font` or the project's font setup, `subsets: ['arabic']`). Pair it with the Latin font so mixed lines look even.
- Arabic usually needs **slightly larger size or line-height** (1.6–1.8 for body) to keep dots and marks readable.
- **No `letter-spacing` / `tracking-*` on Arabic** — it breaks the joined letters. No `uppercase` reliance for meaning (Arabic has no case).
- Avoid bold-italic and synthetic italics for Arabic.
- Truncation: `truncate`/`line-clamp` work, but check the ellipsis side in RTL.
- Text expansion: English → Arabic is often similar length, English → German/French can be +30%. Don't design buttons that only fit the English word.

---

## 7. Search in Arabic

Users type the same word many ways. Normalize **both** the stored searchable text and the query:

- أ إ آ ٱ → ا ; ة → ه ; ى → ي ; ؤ → و ; ئ → ي
- remove tashkeel (diacritics U+064B–U+0652) and tatweel ـ (U+0640)
- normalize digits

Do it in a generated/search column or the search service's analyzer (Postgres full-text has no built-in Arabic normalizer; an index on the normalized column is a `speed-engineer` concern). Show "no results" with a suggestion, never an empty area.

---

## 8. SEO and links (public sites)

- One URL per language (`/ar/products/…`, `/en/products/…`), `hreflang` alternates and `lang` on the page.
- Translated `<title>` and meta description; Open Graph locale.
- Don't redirect by IP alone; let users switch.
- For the rest of search setup (sitemaps per language, `x-default`, structured data, Search Console), use `seo-engineer` if it's installed.

---

## 9. Printing and Arabic PDFs (invoices, receipts, tickets)

Common JavaScript PDF libraries that draw text themselves often don't do Arabic **shaping** (joining letters) or **bidi** (right-to-left order with numbers inside). The invoice comes out with separated letters in reverse order and amounts in the wrong place, and customers and accountants notice at once. What goes on an invoice (snapshots, VAT, e-receipts) belongs to `store-engineer`; this section is about making it look right.

**Default: build the invoice as an RTL HTML page, then turn it into a PDF with headless Chromium** (Puppeteer or Playwright `page.pdf()`). The browser shapes Arabic and handles mixed directions correctly. A library that draws PDFs directly is fine only if a test with a real mixed invoice (below) passes.

```ts
// server only: HTML invoice → PDF with Playwright (Puppeteer is almost the same)
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(invoiceHtml, { waitUntil: 'networkidle' });  // <html lang="ar" dir="rtl"> with the font embedded
await page.evaluate(async () => { await document.fonts.ready; });   // print only after the Arabic font has loaded
const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
await browser.close();
```

- **Embed an Arabic font** in the HTML (`@font-face` with a local file or a base64 `src`), not a link the server may not reach. Without it, the PDF falls back to whatever font the server has, often one without Arabic.
- **Wrap numbers, SKUs, emails, phone numbers and order codes in LTR isolates:** `<bdi dir="ltr">SKU-12-B</bdi>`, `<bdi>+20 10 1234 5678</bdi>`. Amounts use `Intl.NumberFormat` with the profile's digits (§4).
- Tables: `dir="rtl"` on the table, column order follows the reading direction, number columns `text-align: end` and `font-variant-numeric: tabular-nums`.
- Running Chromium on serverless hosts (Vercel, Netlify functions) needs a slim Chromium build or a separate PDF service, and memory and time limits apply: hand the hosting part to `devops-engineer` ("check your host's limits").
- **Test with a real mixed invoice:** an Arabic customer name, an English product name, a SKU like `AB-12/3`, a phone number, a discount, a negative line, and a total in the thousands. Open the PDF on a phone and a computer and check every line: letters joined, words in the right order, numbers and codes not flipped.

**Print stylesheet** for any page people print (invoice, order details, booking confirmation, ticket):

```css
@media print {
  header, nav, footer, .no-print, [data-chat-widget] { display: none !important; }
  body { background: #fff; color: #000; }
  a[href]::after { content: none; }            /* some CSS resets print each link's URL after it */
  .invoice { break-inside: avoid; }
  tr { break-inside: avoid; }
  @page { size: A4; margin: 12mm; }
}
```

- A visible "Print" button that calls `window.print()`, and the page prints in the same direction and font as on screen.
- Check it in the browser's print preview in both languages: no cut-off table rows, no navigation, no dark background.

---

## 10. Localize-mode checklist

- [ ] Library chosen (existing or approved); locale routing and detection order decided
- [ ] `lang` and `dir` set on `<html>` from the server
- [ ] All user-visible strings moved to message files (including alt, aria-label, titles, errors, emails)
- [ ] Same keys in every language file; tone consistent
- [ ] Plurals via ICU / `_one/_two/...` / `Intl.PluralRules`; tested with 0, 1, 2, 3, 11, 100
- [ ] Numbers, money, dates via `Intl` with the chosen digits; inputs accept both digit styles
- [ ] Physical CSS converted to logical; animations and drawers checked
- [ ] Direction icons mirrored; logos/media not
- [ ] Mixed text with `<bdi>`/`dir="auto"`; email/phone/code inputs `dir="ltr"`
- [ ] Arabic font, line-height, no letter-spacing
- [ ] Every screen checked in both directions at phone and desktop sizes
- [ ] Invoices/PDFs tested with a real mixed Arabic invoice; printable pages have a print stylesheet
