# Analytics tools: what to pick and the facts that bite

Read this in Plan mode when choosing a tool, and in Build/Fix mode before writing tool-specific code. Facts here were checked in December 2026 against the tools' public docs and may change: **check current docs and pricing before relying on any option name, limit or price.** Never present a free-tier limit or price as certain unless you've seen it on the tool's own pricing page.

---

## 1. Quick choice

| Need | Usual choice | Why / caveat |
|---|---|---|
| "How many visit, from where, which pages" | **Plausible** (hosted, paid) or **Umami** (self-host free, or their cloud) | Cookieless, simple, usually no banner for visit counts. Not built for per-user funnels |
| Signups, funnels, retention, recordings, feature flags in one tool | **PostHog** (Cloud EU or US, or self-host) | Generous free tier (first 1M events/month free on Cloud per PostHog's pricing page; other products have their own allowances: check current pricing). Choose the region at project creation |
| Running Google Ads | **GA4** (with Consent Mode) linked to Google Ads | Free; needed for Google Ads conversion import. Heavier consent needs, sampling/thresholds in some reports |
| Team already uses it / product analytics alternative | **Mixpanel** | EU residency means a separate EU project and the EU API host |
| Meta / TikTok ads | Their **pixel** + server-side **Conversions API / Events API** | Only when the user runs those ads; marketing consent; dedupe by event id |
| "Just signups and revenue per day" | **The database** | SQL on users/orders is the source of truth and free (see the tracking reference) |

Don't stack tools "just in case". Each extra tag is another consent item, another init to get wrong, and more data about users in another company's servers.

---

## 2. PostHog

**Regions and hosts:** US Cloud (`https://us.i.posthog.com`, app at `us.posthog.com`) and EU Cloud (`https://eu.i.posthog.com`, app at `eu.posthog.com`, hosted in Frankfurt per PostHog). The project's region is fixed; a key used against the wrong host gives 401 / "No project token provided".

**Keys:** the project key (`phc_…`, often `NEXT_PUBLIC_POSTHOG_KEY` or `..._PROJECT_TOKEN`) is **public by design**. A **personal API key (`phx_…`)** can read and change data: server-only, never `NEXT_PUBLIC_`.

**Init (browser):** one init in one client component/provider, guarded:

```tsx
'use client'
import posthog from 'posthog-js'
import { PostHogProvider } from 'posthog-js/react'
import { useEffect } from 'react'

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
    if (!key || process.env.NEXT_PUBLIC_APP_ENV !== 'production') return   // set only on the production deployment; or a separate key per environment
    posthog.init(key, {
      api_host: '/ph',                       // reverse proxy path (below), or https://eu.i.posthog.com
      ui_host: 'https://eu.posthog.com',
      capture_pageview: 'history_change',    // count client-side navigations, not only the first load
      capture_pageleave: true,
      // or instead: defaults: '<the latest date in the PostHog docs>' (a config snapshot that includes history_change)
      // person_profiles: 'identified_only' is the documented default: anonymous visitors don't create profiles
    })
  }, [])
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>
}
```

- **Pageviews in a single-page app** (Next.js App Router, React Router, Vue): without `capture_pageview: 'history_change'` or a recent `defaults` date, posthog-js counts only the first page load, so pageviews and funnels that start with one look several times too low. If the project already captures `$pageview` by hand on route change (the older documented pattern), keep one of the two, never both.
- **The environment guard:** Vercel and Netlify build preview deployments with `NODE_ENV=production`, so a `NODE_ENV` guard sends QA clicks on preview URLs into the production project. Use an explicit `NEXT_PUBLIC_APP_ENV` set only on the production deployment (or the platform's production flag exposed to the client at build time, e.g. `NEXT_PUBLIC_VERCEL_ENV`: check current docs), or a separate project key per environment.
- **Billing limits:** autocapture, session replay and heatmaps are billed separately and one viral post can multiply them. At setup, set the billing limit or usage alerts per product in the project settings, turn off autocapture or replay where no question needs them, and sample replay (check current pricing units).

**Identity:** `posthog.identify(user.id, { plan })` after login and on load when logged in; `posthog.reset()` on logout (PostHog strongly recommends it, even without shared devices). `alias` is usually not needed. Server events use the same id as `distinctId`.

**Server (posthog-node) on serverless:** functions can freeze as soon as they return, so queued events are lost. Create one client at module scope and either `await posthog.captureImmediate({...})` or `capture()` then `await posthog.flush()` before returning. Don't call `shutdown()` per request (that's for process exit). `flush()` has no overall timeout: don't let it hold the user's response for long.

```ts
// lib/posthog-server.ts
import { PostHog } from 'posthog-node'
export const posthogServer = new PostHog(process.env.NEXT_PUBLIC_POSTHOG_KEY!, { host: 'https://eu.i.posthog.com' })

// wherever paid_at is first set (verified payment webhook, counter pay_order, COD delivery), in the branch that set it
await posthogServer.captureImmediate({
  distinctId: order.userId,
  event: 'order_completed',
  properties: { order_id: order.id, amount_piasters: Number(order.totalPiasters), currency: order.currency, items: order.itemCount },
})
```

**Reverse proxy (ad-blockers):** PostHog documents Next.js `rewrites()` (static and array rules before the catch-all, `skipTrailingSlashRedirect: true`), a Next.js proxy/middleware option, platform proxies and a managed proxy. Avoid obvious paths like `/analytics` or `/tracking`; exclude the path from your middleware matcher; all traffic (including recordings) then counts against your hosting bandwidth. Some hosts strip bodies on rewrites (PostHog names Heroku and Netlify): use their alternative there.

```js
// next.config.js (EU; for US replace eu with us)
async rewrites() {
  return [
    { source: '/ph/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
    { source: '/ph/array/:path*',  destination: 'https://eu-assets.i.posthog.com/array/:path*' },
    { source: '/ph/:path*',        destination: 'https://eu.i.posthog.com/:path*' },
  ]
},
skipTrailingSlashRedirect: true,
```

**Session replay privacy (web):** inputs are masked by default (`session_recording: { maskAllInputs: false }` turns that off: don't). Page text is **not** masked by default: use `maskTextSelector` (e.g. `'.sensitive'` or `'*'`) or the `ph-no-capture` class on elements that show personal data (that class also stops autocapture there). React Native replay masks text, inputs and images by default per the docs.

**Consent and cookieless:** start opted out and opt in from the banner (`opt_out_capturing_by_default`, `opt_in_capturing()` / `opt_out_capturing()`), or load PostHog only after consent. PostHog also has a cookieless mode (`cookieless_mode`, e.g. `'on_reject'`), which needs a cookieless server-hash setting turned on in the project and loses some features (identify, replay, persistent flags). **Check the current docs before using it.**

**Verify:** Activity / live events view shows each event with the right person; the toolbar or network tab shows requests to your proxy path returning 200.

---

## 3. GA4

**Install once:** either the gtag snippet, `@next/third-parties` `<GoogleAnalytics gaId=… />`, or GTM with a GA4 tag. Never two of them for the same measurement id (double page views and purchases).

**Consent Mode (v2 signals: `ad_storage`, `ad_user_data`, `ad_personalization`, `analytics_storage`):**
- The default must run **before** any `config` or `event` command on every page; out of order, defaults don't work.
- `wait_for_update` (ms) gives an async banner time to update before tags fire; `region` (ISO 3166-2 codes) scopes a default to some regions; a default without `region` applies to everyone else.
- **Basic** consent mode doesn't load Google tags until the visitor chooses; **advanced** loads them with denied defaults and sends cookieless pings that Google uses for modelling. Which one is acceptable is a legal choice for the user ("check legal requirements").
- `url_passthrough` and `ads_data_redaction` exist for the denied case (see Google's consent guide).

```html
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied',
    wait_for_update: 500,
  });
  gtag('js', new Date());
  gtag('config', 'G-XXXXXXX');
</script>
<!-- banner "accept analytics": gtag('consent', 'update', { analytics_storage: 'granted' }) -->
```

**Purchases and dedupe:** GA4 deduplicates purchase events with the same `transaction_id` (web streams only, per Google). Use the order id; **never send an empty string** (Google dedupes all purchases with `transaction_id=""` together).

**`value` is in major units, with `currency`:** `gtag('event', 'purchase', { transaction_id: order.id, value: order.totalMinor / 10 ** MINOR_DIGITS[order.currency], currency: order.currency, items })`. EGP 15000 piasters → `value: 150`; keep `amount_piasters` (minor units) in your own events. Copying piasters into `value` makes revenue and Google Ads conversion value 100× too high. Check one test purchase in DebugView shows 150, not 15000.

**Server-side (Measurement Protocol):** `POST https://www.google-analytics.com/mp/collect?measurement_id=…&api_secret=…` from the server only (`api_secret` is a secret). Send the browser's `client_id` and `session_id` (read them at checkout start with `gtag('get', 'G-XXXXXXX', 'client_id', cb)` and `'session_id'`, or from the `_ga` cookies, and save them on the order) so the purchase joins the visitor's session; without them the purchase is detached from its traffic source. Use the same `transaction_id` as any browser purchase.

**Hosted checkout steals the credit.** Returning from a card gateway's or wallet's payment page starts a new session with the gateway as referrer, so GA4 credits revenue to "gateway / referral" instead of the ad. Add the gateway's domains to the data stream's "List unwanted referrals" (Admin → Data streams → Configure tag settings; check current menu names), and send the server purchase with the saved `client_id`/`session_id`. Check: a test purchase through the gateway keeps its original source in GA4.

**Verify:** DebugView (add `debug_mode: true` to test events; Google's MP examples also set a positive `engagement_time_msec`). Measurement Protocol hits may not show in DebugView with a made-up `client_id`: test with a real one. Standard reports can lag by hours.

---

## 4. Plausible and Umami (cookieless)

**Plausible:** script per site; custom events with `plausible('Signup', { props: { plan: 'pro' } })`, revenue via the `revenue` option (`{ currency: 'EGP', amount: 150 }`; check the ecommerce docs for current field names). **A goal must be created in the site settings with the exact event name**, or the event won't show. Up to 30 custom properties per event per the Events API docs. Server-side: `POST https://plausible.io/api/event` with JSON `name`, `url`, `domain` (plus optional `props`, `revenue`); it needs a `User-Agent` and, from a server, `X-Forwarded-For` with the visitor's IP or the event may be dropped; it always returns 202, even for dropped events. Plausible says it uses no cookies and stores no raw IPs.

Plausible's naming convention is often Title Case goals ("Signup"); if the project uses Plausible only, one consistent style is what matters.

**Umami:** `<script defer src="https://<your-umami>/script.js" data-website-id="<uuid>">` (self-hosted: `data-host-url` points at your server; older versions used `umami.js`). Custom events: `umami.track('order_completed', { items: 3 })`. Cookieless.

Both are fine for Minimal level visit counts. Neither replaces the database for orders and revenue.

---

## 5. Mixpanel

Set the project's data or billing limits and alerts at setup if the plan offers them (check current pricing units). Residency is chosen per project at creation and can't be changed (a new project is needed). EU projects must send to `https://api-eu.mixpanel.com` (`api_host` in the JS SDK); Mixpanel is sunsetting its legacy US→EU forwarding, so don't rely on it. The project token is public; the API secret / service account are server-only. Same rules: identify with the user id, reset on logout, purchases from the server.

---

## 6. Meta pixel + Conversions API, TikTok pixel + Events API

Only when the user runs those ads.
- **Load the pixel after marketing consent** where consent is needed. One `fbq('init')` in one place.
- **Server-side purchase** through the Conversions API from the verified payment webhook; access token server-only.
- **`value` in major units with `currency`** (`custom_data: { value: 150, currency: 'EGP' }` for 15000 piasters; same `MINOR_DIGITS` table as `payments-engineer` flows.md §3a), for the pixel and the server event alike; the Test Events tool should show 150, not 15000.
- **Dedupe:** Meta discards a duplicate when the pixel's `eventID` equals the server's `event_id` and the event names match, for the same pixel within 48 hours (per Meta's docs). Generate the id once (e.g. `order_<id>`), pass it to the browser for the pixel and use it on the server.
- Matching parameters (hashed email/phone, `fbp`/`fbc` cookies) improve attribution but are personal data: only with consent and a stated purpose, and the user decides.
- **Server-side sends check the stored consent, not just the banner.** Meta Conversions API, TikTok Events API, Google enhanced conversions and server-side GTM run on the server, where no banner blocks them: send hashed email/phone, IP, user agent or click ids (`fbclid`/`fbc`, `ttclid`, `gclid`) only when the marketing consent saved on the user or with the order (the banner choice at checkout) allows it; otherwise send the event without them or not at all. What the law requires is `privacy-legal`'s (rights-retention-consent §4). Verify: a test order placed with marketing declined reaches the server event with no identifiers (or no event).
- TikTok's Events API follows a similar pixel + server pattern with an event id for dedupe: **check TikTok's current docs** for field names before coding.
- Verify in the platform's Test Events tool: one purchase, shown as deduplicated.
