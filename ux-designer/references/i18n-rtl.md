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
  "errors": { "phone_invalid": "رقم الموبايل لازم يكون مصري، زي 01012345678" }
}
```

- **Keys by meaning** (`cart.empty.title`), not by English text. Group by screen/feature.
- **Every key in every file.** A missing Arabic key shows English (or the key name) in the middle of an Arabic page. `scripts/ux-lint.mjs` compares the files.
- **Variables, not concatenation:** `t('remove', { name })`, never `t('remove') + ' ' + name`. Word order differs between languages.
- **Tone:** decide once (formal Modern Standard Arabic vs Egyptian/colloquial) and keep it across the app. Store it in the UX profile. Buttons and errors short and direct.
- **Gender in Arabic copy:** text that addresses the user as a man ("سجّل دخولك", "أنت متأكد؟", "احفظ") reads wrong to women, who are often half the users. Prefer neutral wording built on nouns and verbal nouns: buttons `حفظ`, `إرسال`, `تسجيل الدخول`; messages `كلمة المرور غلط`, `حذف الطلب؟ الحذف نهائي.`, `أهلاً وسهلاً`. **No slash forms** (`اكتب/ي`, `عزيزي/عزيزتي`): they look careless and screen readers read the slash. If the profile stores gender and a message must address the user directly, use ICU `select`, with `other` as the neutral wording for users with no stored gender:
  ```json
  "welcome": "{gender, select, female {أهلاً بيكِ يا {name}} male {أهلاً بيك يا {name}} other {أهلاً وسهلاً يا {name}}}"
  ```
  called as `t('welcome', { gender: user.gender ?? 'other', name })`. Never guess gender from the name. English has no such issue, so the English message is a plain string.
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

**Hydration mismatches (Next.js and other server-rendered apps).** The server (UTC on Vercel and most hosts) and the browser (Cairo) render the same component. If they produce different text, React reports a hydration error, re-renders that part in the browser, and the time shown jumps by 2–3 hours. Common causes and fixes:

- **Set the time zone in next-intl's config** so the server and the browser format dates the same way. Without it, next-intl uses the time zone of whatever runtime renders (the server's zone on the server):

  ```ts
  // i18n/request.ts
  export default getRequestConfig(async ({ requestLocale }) => {
    // ... locale and messages as before
    return { locale, messages, timeZone: 'Africa/Cairo', now: new Date() };   // or the user's saved zone
  });
  ```

  `NextIntlClientProvider` rendered from a Server Component inherits `timeZone` and `now` (check the current next-intl docs for your major version). `now` keeps relative times ("5 minutes ago") the same in both renders. With plain `Intl`, always pass `timeZone` (as in the sample above).
- **Never read changing or browser-only values while rendering** a server-rendered component: `new Date()`/`Date.now()` (the two renders happen at different moments; use next-intl's `useNow()` or a date passed from the server), `Math.random()`, `window`, `localStorage`/`sessionStorage` (theme, cart count), `navigator`. Use `useId()` for element ids; read browser-only values in `useEffect` after mount (show a neutral placeholder until then), or render that piece only on the client.
- `suppressHydrationWarning` only on a single element whose text must differ (one timestamp), never on a wrapper to hide the error.
- Check: open the page with the browser's time zone different from the server's (DevTools → Sensors → Location has a time zone override, or change the computer's setting) and look for hydration errors in the console.

---

## 5. Direction (RTL)

Set it on the server, per locale, before the page paints:

```tsx
// app/[locale]/layout.tsx
const dir = ['ar', 'he', 'fa', 'ur'].includes(locale) ? 'rtl' : 'ltr';
return <html lang={locale} dir={dir}>…</html>;
```

**The root error page (Next.js App Router `app/global-error.tsx`)** replaces the root layout when the layout itself crashes, so the layout's `<html lang dir>`, i18n provider, fonts and CSS are all gone. Without its own, Arabic users get an English, left-to-right, unstyled page. It is a client component and the translation hooks have no provider there, so keep its text in the file (both languages, or the app's default language) instead of calling `useTranslations`:

```tsx
// app/global-error.tsx
'use client';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);       // or the project's error reporter
  // its own <html> and <body>: required here
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 480, margin: '15vh auto', padding: 16, lineHeight: 1.7 }}>
        <title>حصلت مشكلة | Something went wrong</title>
        <main>
          <h1>حصلت مشكلة عندنا</h1>
          <p>إعادة المحاولة بعد لحظات بتحل المشكلة غالبًا. لو فضلت، فريق الدعم موجود.</p>
          <section lang="en" dir="ltr">
            <h2>Something went wrong on our side</h2>
            <p>Please try again in a moment. If it keeps happening, contact us.</p>
          </section>
          <button type="button" onClick={() => reset()}>إعادة المحاولة · Try again</button>
          <a href="/">الصفحة الرئيسية · Home</a>
        </main>
      </body>
    </html>
  );
}
```

- Same rules as other error states: what happened + what to do, a retry that calls `reset()` (check your Next.js version's docs for the props), a plain link home, no `error.message` on screen. Plain styles inline, since the app's CSS may not load.
- Route-level `error.tsx` and `not-found.tsx` render **inside** the layout, so they use the normal translations; only `global-error.tsx` needs this.
- Test it with `next build && next start` (development mode shows the error overlay instead) by throwing in the root layout once.
- The maintenance / 503 page shown by the proxy during deploys and outages is `devops-engineer`'s; its text follows the same rules (both languages, `lang`/`dir`, what to do).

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

**Licenses of fonts, icons, images and templates.** Copied commercial Arabic fonts and images taken from Google Images are common in client projects and lead to takedown notices or claims against the client.
- **Fonts:** use fonts with an open license (the ones above are on Google Fonts under the SIL Open Font License; check each font's license file) unless the client shows a purchased license that covers web use (and app embedding, if it goes in a mobile app or PDF). A font file found on a "free download" site is not a license.
- **Icons:** use the project's icon set and keep its license file; some sets require attribution or have different terms for paid packs (read the license).
- **Photos and illustrations:** only images the client owns, bought stock, or a source whose terms allow this use (read the current terms of free stock sites; some uses, such as logos or reselling the image, are excluded). Never from Google Images or a competitor's site. Keep a short list of where each image came from.
- **Templates and UI kits** (ThemeForest/Envato and similar): one purchased license usually covers one end product; reusing it for several clients needs one license each (check the license type bought).
- Don't decide licensing for the client: list what you used and where it came from, and say what needs a purchased license. Code and dependency licenses are `code-quality`'s.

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

**Default: build the invoice as an RTL HTML page, then turn it into a PDF with headless Chromium** (Puppeteer `page.pdf()`; Playwright works the same way). The browser shapes Arabic and handles mixed directions correctly. A library that draws PDFs directly is fine only if a test with a real mixed invoice (below) passes.

```ts
// lib/pdf.ts (server only): HTML invoice → PDF with Puppeteer
import puppeteer, { type Browser, type Page } from 'puppeteer';

// One browser for the whole server, reused by every request (launching one per request is slow and eats memory).
let browserPromise: Promise<Browser> | null = null;
function getBrowser() {
  browserPromise ??= puppeteer.launch().then((b) => {       // no '--no-sandbox' here: see the bullets below
    b.on('disconnected', () => { browserPromise = null; });  // relaunch next time if Chromium crashed
    return b;
  }).catch((e) => { browserPromise = null; throw e; });    // a failed launch doesn't poison later calls
  return browserPromise;
}

// A small queue: each open page can take 100+ MB, so only a few PDFs render at once. Size it to the server's RAM.
const MAX_PARALLEL = 2;
let running = 0;
const waiting: Array<() => void> = [];
async function acquire() {
  if (running < MAX_PARALLEL) running++;
  else await new Promise<void>((resolve) => waiting.push(resolve)); // the finishing job hands its slot over
}
function release() {
  const next = waiting.shift();
  if (next) next(); else running--;
}

export async function htmlToPdf(html: string): Promise<Uint8Array> {
  await acquire();
  let page: Page | undefined;
  try {
    page = await (await getBrowser()).newPage();
    page.setDefaultTimeout(15_000);                          // a stuck render fails instead of hanging the request
    await page.setRequestInterception(true);
    page.on('request', (req) =>                              // nothing leaves the page except data: URLs (embedded font, images)
      req.url().startsWith('data:') ? req.continue() : req.abort());
    await page.setContent(html, { waitUntil: 'networkidle0' });   // Puppeteer's name; Playwright's is 'networkidle'
    await page.evaluate(async () => { await document.fonts.ready; }); // print only after the Arabic font has loaded
    return await page.pdf({
      format: 'A4', printBackground: true, timeout: 15_000,
      margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
    });
  } finally {
    await page?.close().catch(() => {});                     // always close the page, even on error
    release();
  }
}
```

```ts
// app/api/orders/[id]/invoice/route.ts: load the order and check the user may see it (security-engineer), then:
import { contentDisposition } from '@/lib/content-disposition';   // helper below
const pdf = await htmlToPdf(renderInvoiceHtml(order));      // HTML built with escaping, see below
return new Response(pdf, { headers: {                       // if TypeScript rejects the type: new Uint8Array(pdf)
  'Content-Type': 'application/pdf',
  'Content-Disposition': contentDisposition(`فاتورة-${order.number}.pdf`, `invoice-${order.number}.pdf`),
} });
// Express: res.type('application/pdf').set('Content-Disposition', contentDisposition(...)).send(Buffer.from(pdf))
```

**Arabic file names in downloads.** HTTP headers can't carry raw Arabic. `filename="فاتورة-1024.pdf"` makes the web `Response` throw ("Cannot convert argument to a ByteString") and Node's `res.setHeader` throw ("Invalid character in header content"), so every invoice, export or report download fails with a 500. Send an ASCII fallback plus the UTF-8 name (RFC 6266 / 5987); browsers use the UTF-8 one:

```ts
// lib/content-disposition.ts. asciiName: built from ids only; name: the real name, Arabic allowed
export function contentDisposition(name: string, asciiName: string) {
  const ascii = asciiName.replace(/[^\w.\-]/g, '_');                       // letters, digits, _ . - only
  const utf8 = encodeURIComponent(name.replace(/[\r\n"\\\/]/g, ''))       // no line breaks, quotes or slashes
    .replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()); // encodeURIComponent leaves these
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}
// contentDisposition('فاتورة عمر (2).pdf', 'invoice-1024.pdf')
// → attachment; filename="invoice-1024.pdf"; filename*=UTF-8''%D9%81...%20%282%29.pdf
```

Never put a raw Arabic name or anything the user typed (a customer or product name) straight into a header. Tested on Node 24: the raw Arabic header throws in both `new Response` and `http`; this form is accepted by both and decodes back to the original name. Admin exports (CSV/Excel) use the same helper.

- **`page.pdf()` returns a `Uint8Array` in recent Puppeteer versions** (older ones returned a Node `Buffer`). It is not a `Buffer`: Express `res.send(pdf)` would send it as JSON, so wrap it with `Buffer.from(pdf)`; a web `Response` takes it as it is. Check the type in the version you install.
- **Customer data goes into the HTML escaped.** Use a template engine that escapes by default (Handlebars `{{ }}`, EJS `<%= %>`) or React's `renderToStaticMarkup` (check it is allowed where you call it in your Next.js version); never build the HTML by string concatenation. A customer named `<img src="http://169.254.169.254/…">` or `<iframe src="http://localhost:…">` would otherwise make the PDF server fetch internal addresses for the attacker (SSRF) and print the answer into the PDF.
- **Block every outside request** (the interception above). Put the font and logo into the HTML as `data:` URLs. If you must load a file from your own server, allow that one exact URL, nothing else. **Never `page.goto()` a URL taken from the request**; render your own HTML with `setContent`.
- **`--no-sandbox`** only inside a container that already isolates Chromium (many Docker guides add it); never as a habit on a normal server, because then a bug in the page can reach the machine.
- **Where it runs (hand the hosting part to `devops-engineer`):** serverless hosts (Vercel, Netlify functions) need `puppeteer-core` plus a slim Chromium package such as `@sparticuz/chromium` (check that its current version matches your `puppeteer-core` version), and their function size, memory and time limits apply; or use a separate PDF service. A Docker image needs Chromium's system libraries and an Arabic font (e.g. the `fonts-noto` packages on Debian/Ubuntu), or the font embedded in the HTML as above.
- **Embed an Arabic font** in the HTML (`@font-face` with a base64 `data:` `src`), not a link the server may not reach (and the interception blocks). Without it, the PDF falls back to whatever font the server has, often one without Arabic.
- **Wrap numbers, SKUs, emails, phone numbers and order codes in LTR isolates:** `<bdi dir="ltr">SKU-12-B</bdi>`, `<bdi>+20 10 1234 5678</bdi>`. Amounts use `Intl.NumberFormat` with the profile's digits (§4).
- **Bilingual invoices: English words and English amounts inside an Arabic line need the same isolate, with their punctuation inside it:** `رقم <bdi dir="ltr">No.</bdi>`, `موبايل <bdi dir="ltr">Mobile:</bdi>`, `<bdi dir="ltr">-EGP 450.00</bdi>`. Without it the period and colon jump to the wrong side (`.No`, `:Mobile`) and the minus moves to the end (`EGP 450.00-`), even when the Arabic itself looks right. Put a separator like ` · ` between the Arabic and English parts outside the isolate.
- Tables: `dir="rtl"` on the table, column order follows the reading direction, number columns `text-align: end` and `font-variant-numeric: tabular-nums`.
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
- **80 mm thermal receipts in Arabic:** render the receipt as HTML (or an image made from it) from the invoice snapshot and print through the browser or a print agent, with `@page { size: 80mm auto; margin: 0 }`, a body width of about 72 mm, `dir="rtl"`, a bold Arabic font at 12-14 px, amounts and invoice numbers wrapped in `<bdi dir="ltr">`, and no colors or thin gray text (thermal heads drop them). Raw ESC/POS text mode usually prints Arabic letters separated and left to right. Test on the real printer with a long item name. The counter flow (scanner, drawer, printer) is `store-engineer`'s (price-lists-and-split-payments.md §3).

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
