# Privacy, consent, recordings and ad-blockers

Read this when adding a tool, a pixel or session recording, when the project has (or may need) a cookie banner, when reviewing events for personal data, or when events go missing because of blockers. This is engineering guidance, not legal advice: for what a law requires, **say "check legal requirements"** and let the user confirm with a lawyer. Checked December 2026.

---

## 1. Personal data in analytics

**Never send in event properties, person properties used as ids, or URLs:**
email, phone, full name, address, national id, date of birth, passwords, auth/reset/magic-link tokens, payment card data, precise location, free-text fields (search boxes, messages, notes) that may contain any of these.

**Send instead:** the internal user id, the plan, counts, bands (`cart_value_band`), booleans (`is_first_order`), enum values (`method: 'email'` is fine: it's the login method, not the address).

**Person properties:** non-personal traits by default. Email on the person profile only if the user really needs it inside the analytics tool (e.g. to look someone up for support) and the privacy policy says so; never phone, address or national id.

**URLs:** tools record the current URL on page views. If links can carry tokens or personal data in the query string (reset password, magic link, invite, payment return with ids), strip the query string before sending (PostHog lets you edit or drop events before they're sent, e.g. a `before_send` hook; Plausible has `transformRequest`; check current docs) and keep tokens out of URLs where you can.

**Autocapture:** captures clicks and element text. Add `ph-no-capture` to elements that show personal data, or turn autocapture off and rely on the planned events if the app is mostly forms with personal data.

---

## 2. Do we need a cookie banner?

Rules differ by country and change; this table is a starting point, not a verdict. **Check legal requirements** for the user's visitors (EU/UK GDPR and ePrivacy if they have European visitors; Egypt's Personal Data Protection Law, Law 151 of 2020, for Egyptian users).

| Setup | Usually | Notes |
|---|---|---|
| Plausible / Umami / PostHog cookieless, no personal data | No banner for analytics | Still list the tool in the privacy policy |
| Database counts only | No banner | Nothing extra leaves your servers |
| PostHog / Mixpanel / GA4 with cookies or local storage ids | Consent needed for EU/UK visitors | Start opted out or cookieless, opt in from the banner |
| Session recordings | Consent usually expected | Masked, limited to chosen pages |
| Meta / TikTok / Google Ads pixels | Marketing consent | Load only after consent; server-side conversions also need a lawful basis |

Can't decide? Prefer the setup that doesn't need a banner (cookieless visits + database + server-side business events) for Minimal level.

**Banner behaviour (engineering side; look and copy are `ux-designer`'s):** "Reject" as easy as "Accept"; nothing non-essential loads before a choice; the choice is stored and can be changed later (a link in the footer); separate analytics and marketing categories when both exist.

---

## 3. Wiring consent

**GA4 Consent Mode:** default denied before `config` (code in `tools.md`), then on the banner choice:

```js
gtag('consent', 'update', { analytics_storage: 'granted' })                    // analytics accepted
gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' })  // marketing accepted
```

Use `region` in the default when only some regions need denied-by-default (check legal requirements first).

**PostHog:** start opted out (`opt_out_capturing_by_default: true`) and call `posthog.opt_in_capturing()` on accept, `opt_out_capturing()` on reject; or don't init until consent; or cookieless mode (see `tools.md`, check current docs).

**Pixels:** call the pixel's init only after marketing consent; on reject, don't load the script at all.

**Server-side events:** don't use consent as a reason to send personal data from the server instead. Server-side business events with the internal id and no personal data are the usual baseline; whether they need consent in a given country is a legal question.

---

## 4. Session recordings

Off unless the user asks for them. When on:
- Keep input masking (the PostHog web default). Never set `maskAllInputs: false`.
- Mask text on pages that show personal data (`maskTextSelector`, `ph-no-capture`), and don't record payment, account settings or admin pages.
- Record a sample or only chosen pages (onboarding, checkout steps up to the payment page), not everything: less data, less cost (check the tool's current recording pricing).
- Watch a few recordings yourself to confirm nothing personal is visible before calling it done.

---

## 5. IP, region and retention

- **Region:** pick the data region at project creation (PostHog EU/US, Mixpanel EU); for some tools it can't be moved later.
- **IP:** turn off IP capture or GeoIP where you don't need country-level data (check the tool's project settings).
- **Retention:** set the shortest retention that still answers the questions (check what the plan allows). Write it in the Analytics profile.
- **Deletion:** when a user deletes their account, delete or anonymise their analytics person and events (most tools offer a person-deletion API or UI; check current docs) and stop identifying them.
- **Privacy policy:** list each analytics/ad tool, what it collects and why. The wording is the user's (with a lawyer if needed).

---

## 6. Ad-blockers and server-side options

- Blockers drop requests to known analytics domains, so browser events under-count; how much depends on the audience (developers block a lot, most shoppers less). Never promise a recovery percentage.
- **Fixes in order of value:** send business facts from the server (not blockable) → reverse proxy on your own domain for the browser SDK (PostHog documents Next.js rewrites, a proxy file and a managed proxy) → server-side tagging for GA4 (more setup and hosting cost; only at Funnels level and up when ads depend on it).
- A proxy route must forward only to the analytics host (no open proxy), must not need auth, and should be excluded from your middleware. Its bandwidth is on your hosting bill.
- Don't try to defeat a user's explicit opt-out or Do Not Track choice with a proxy: the proxy is for blockers, not for ignoring consent.
