# Core Web Vitals beyond images: INP, CLS, JavaScript weight and third-party scripts

Read this when a page feels slow or "dead" on phones even though the data loads fast, when taps react late, when content jumps while loading, when PageSpeed Insights shows a poor INP or CLS, or before launching a public site that gets ad traffic. Images and LCP are in SKILL.md area 3. Most Egyptian visitors use budget Android phones on 3G/4G, where every extra kilobyte of JavaScript costs far more than on the developer's laptop.

---

## 1. The three numbers and where to read them

| Metric | Good | What users feel |
|---|---|---|
| **LCP** (Largest Contentful Paint) | ≤ 2.5 s | The main content appears |
| **INP** (Interaction to Next Paint) | ≤ 200 ms | A tap or click reacts quickly |
| **CLS** (Cumulative Layout Shift) | ≤ 0.1 | Nothing jumps under the finger |

Google judges these at the 75th percentile of real visits.

- **Field data (real users) decides.** Use PageSpeed Insights, the "Discover what your real users are experiencing" part, or the Search Console Core Web Vitals report. Both come from the Chrome UX Report (CrUX).
- **Small sites often have no field data** (too little traffic). Then measure yourself: the `web-vitals` library (`onINP`, `onCLS`, `onLCP`) or Next.js `useReportWebVitals`, sent to the analytics the project already has (`analytics-engineer`), or test by hand on a real budget Android phone.
- **Lighthouse can't measure INP** in a normal page-load run, because nobody taps. It shows **Total Blocking Time (TBT)** as the stand-in: high TBT means taps will feel late. Lighthouse's mobile preset already simulates a slow phone (about 4x CPU slowdown) and a slow network, so don't add your own throttling on top.
- For a single slow tap: Chrome DevTools → Performance → record, tap, stop. Look for long yellow (scripting) blocks over 50 ms after the tap.

```tsx
// app/_components/web-vitals.tsx (Next.js App Router): send real-user numbers to your analytics
'use client';
import { useReportWebVitals } from 'next/web-vitals';
export function WebVitals() {
  useReportWebVitals((metric) => {
    // metric.name is 'LCP' | 'INP' | 'CLS' | ...; send metric.name, metric.value, metric.rating and the page path
  });
  return null;
}
```

---

## 2. INP: keep the main thread free

Taps feel dead when JavaScript is busy: hydrating a big page, running tag managers and pixels, or doing heavy work inside a click handler.

**Third-party scripts (pixels, Google Tag Manager, chat widgets, heatmaps)** are the usual cause on marketing and store pages.
- In Next.js use `next/script` and pick the strategy on purpose:
  - `afterInteractive` is the **default**. It runs right after hydration, so it doesn't defer much.
  - `lazyOnload` waits until the browser is idle. Use it for chat widgets, heatmaps and anything not needed in the first seconds.
  - `beforeInteractive` only for scripts the page can't work without (rare).
- **Load chat widgets on first use:** show your own small "Chat" button and load the widget's script only when it's tapped. The widget's full script then never touches users who don't chat.
- One tag manager, not a tag manager plus the same pixels hard-coded again. Remove tags nobody looks at. Which pixels to load, and consent before loading them, belong to `analytics-engineer`.

```tsx
// Load a chat widget only when the user asks for it
'use client';
import Script from 'next/script';
import { useState } from 'react';

export function ChatButton({ label }: { label: string }) {   // label comes from the message files
  const [load, setLoad] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setLoad(true)}>{label}</button>
      {load && <Script src="https://widget.example.com/chat.js" strategy="afterInteractive" />}
    </>
  );
}
```

**Your own JavaScript:**
- **Keep pages server-rendered** and push `'use client'` down to the small interactive parts (a button, a form), not the whole page or layout. Every client component is JavaScript the phone must download, parse and hydrate.
- **Split heavy client parts** that aren't needed on first view: charts, maps, rich text editors, date pickers, video players, admin-only panels. Use `next/dynamic(() => import(...))` or `React.lazy` and load them when shown.
- **Check the bundle:** `@next/bundle-analyzer` (ask before adding it; newer Next.js versions may have a built-in analyzer, check the docs for your version) or `npx vite-bundle-visualizer` for Vite. Look for a whole library imported for one function (`moment`, all of `lodash`, a full icon set), and anything large imported on every page.
- **Keep click handlers short:** update the screen first (pending state), then do heavy work. Use `startTransition` for expensive re-renders such as filtering a long list, and debounce search input (`search-engineer`). Long work (parsing a big file, sorting thousands of rows) goes to the server or a Web Worker.
- Very long lists rendered all at once make every tap slow. Paginate (area 2) or virtualize.

---

## 3. CLS: reserve space for everything that loads late

- **Images, video and iframes** (YouTube, maps, ads) get `width` and `height` or CSS `aspect-ratio`.
- **Fonts:** `next/font` (it self-hosts the font, sets `font-display: swap` by default and adjusts the fallback font's size so the swap jumps less). Load only the subsets you use (`subsets: ['arabic', 'latin']`) and only the weights you use. With plain CSS, use `font-display: swap` and preload the main font file.
- **Banners and bars** (cookie banner, "open in app", promo strip, the in-app-browser hint) either overlay the page (fixed position) or have space reserved from the first paint. Never push content down after load.
- **Skeletons match the final size** (area 5). A skeleton that is shorter than the real content still causes a shift.
- Content inserted above what the user is reading (new feed items, ads, "you may also like") goes below the fold, or appears only after a tap ("3 new posts").
- Animate with `transform` and `opacity`, not `top`, `height` or `margin`.

DevTools → Performance (or Lighthouse → "Avoid large layout shifts") shows which element moved.

---

## 4. Slow networks and data saver

- Many users pay per megabyte. Check the page weight with DevTools → Network on "Slow 4G": a typical public page should be a few hundred KB of JavaScript at most, not several MB.
- **Data saver:** browsers can send a `Save-Data: on` request header, and `navigator.connection?.saveData` exposes it in some browsers (not all, so treat it as a hint). When it's on, skip autoplay video, large hero images and non-essential widgets.
- Don't autoplay video on mobile. Show a poster image and load the video on tap.

---

## 5. What to do, by Speed tier

| Speed tier | Do |
|---|---|
| **S** | Third-party scripts with `lazyOnload` or load on use; width/height on media; `next/font` with only the used subsets; `'use client'` only where needed; one Lighthouse mobile run on the main pages |
| **M** | + real-user INP/CLS/LCP reporting (`web-vitals` or `useReportWebVitals`), bundle analysis after adding big dependencies, lazy-loaded heavy components |
| **L** | + performance budgets in CI (Lighthouse CI or bundle-size limits), regular review of third-party tags with the marketing team |

**Verify:** PageSpeed Insights mobile for the main pages: field data if it exists, otherwise lab LCP, TBT and CLS. Then use the page on a real budget Android phone: tap the main buttons right after load. They react at once and nothing jumps.
