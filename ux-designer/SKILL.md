---
name: ux-designer
description: Makes AI-built apps easy and pleasant to use for real people, in every language and on every screen. Covers what AI usually skips in the UI - forms and validation messages (same rules in the browser and on the server), translation and Arabic/RTL, accessibility, responsive layouts for phone, tablet and desktop, upload and rate-limit experience, empty and error states, confirmations, and a consistent design system. Use when building or changing a page, screen, form, component or user flow; when the user asks to review the UI/UX, says users are confused, or something looks bad, broken on mobile or hard to use; when adding a language, Arabic or RTL support; when improving error messages, file upload UI or accessibility. Not needed for backend or speed work, or Expo/store builds (mobile-engineer). Triggers include "UI", "UX", "UI design", "form", "validation", "translation", "i18n", "RTL", "accessibility", "responsive", "mobile", "تجربة المستخدم", "الواجهة", "شكل الصفحة", "ترجمة", "عربي", "موبايل", "الفورم".
---

# UX Designer: apps that real people can actually use

AI-built screens usually look fine in one language, on one laptop, with valid input typed by the developer. Real users type Arabic digits into a phone field, open the page on a 360px phone, use a screen reader, hit a rate limit, upload a 12 MB iPhone photo, or press delete by mistake. This skill makes you design for them.

Three principles drive every decision:

1. **The user should never be stuck or lose their work.** Every screen tells them what happened and what to do next. Input is never thrown away because of an error.
2. **Every language, every screen, every input method.** Arabic and English, phone and desktop, mouse, touch, keyboard and screen reader are all first-class. Not "we'll add it later".
3. **Use what the project already has.** Its design system, components, i18n library and validation library come first. Ask before adding a dependency.

**No size tier.** Unlike the other skills, these rules don't shrink for small apps: a confusing form is confusing for 10 users too. The questions in Step 2 decide *which* languages, devices and audience to design for, not how much to do.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Build** | Writing or changing a page, form, component or flow | Apply the rules while writing, then run the self-check |
| **Review** | "Review the UI/UX / before launch / accessibility check / راجع التصميم" | **Read-only.** Produce the report, then ask which fix to start with |
| **Fix** | "Users are confused by X / this screen is broken on mobile / the upload fails silently" | Reproduce, find the cause, fix it, verify, then check the same pattern elsewhere |
| **Localize** | "Add Arabic / add a language / make it RTL / الموقع يبقى عربي" | Set up or extend i18n and RTL properly (see [references/i18n-rtl.md](references/i18n-rtl.md)) |

For a small Build edit (one button, one field), keep it light: no questionnaire, no report. Apply the rules and mention them in one or two lines.

---

## Step 1 — Map the UI (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** `package.json` — framework + version (Next.js app/pages router, React + Vite, Remix, Nuxt/Vue, SvelteKit, React Native/Expo), styling (Tailwind and its version, CSS modules, styled-components), component library (shadcn/ui = `components.json`, MUI, Mantine, Chakra, Ant Design, Radix, Headless UI), form library (react-hook-form, Formik, TanStack Form, conform), validation (zod, valibot, yup), icons.
- **i18n:** next-intl, next-i18next, i18next/react-i18next, react-intl, vue-i18n, Paraglide, Lingui. Message files (`messages/*.json`, `locales/*/*.json`, `i18n/`). `<html lang dir>` in the root layout. Locale in the URL (`/[locale]/`)?
- **Design tokens:** Tailwind theme/config or CSS variables (`globals.css`), existing `Button`, `Input`, `Dialog`, `Toast` components. Reuse them; never hand-roll a second button style.
- **Server side of each form you touch:** the API route / server action / RPC it calls, and how it validates. You need this for Area 2.
- **Existing profile:** check `CLAUDE.md` / `AGENTS.md` for a `## UX profile`. If it exists, use it and skip Step 2.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Review, Fix and Localize: ask before the report or the fix. Build: only when the change adds a new page, flow or form that users see, not for small edits.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically, so the user can always answer something you didn't list. Without such a tool, ask the same as a short numbered list and wait. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English).

**Skip any question the code already answered**, and say what you detected in one line instead ("You already use shadcn/ui + Tailwind 4 and next-intl with `ar` and `en`, so I'll build on those"). Pick the most useful 4 from this pool:

1. **Languages** — "Which languages will the app show?"
   Options: Arabic only (right-to-left) · English only · Arabic + English, user can switch · Arabic + English + more languages
2. **Screens** — "Which screens matter most?"
   Options: Phone first (most users are on mobile) · Desktop first (dashboard, admin, office work) · Phone and desktop equally · Every size: phone, tablet, laptop and large screens (checked at all the browser DevTools sizes)
3. **Design system** (only if none detected) — "What should the UI be built with?"
   Options: Tailwind + shadcn/ui (recommended for React/Next.js) · A ready component library (MUI, Mantine, Ant Design, Chakra) · Keep the current plain CSS / what's there · Pick the best fit for me
4. **Goal** (only if the request is unclear) — "What do you want from this?"
   Options: Review the whole app and list problems · Build a new page or feature · Fix a specific screen users complain about · Translate the app / make it work in Arabic
   (Through "Other" the user may ask for: an accessibility check, a before-launch check, a redesign or making the look consistent, or a mobile pass. Treat each as Review or Fix with that scope.)
5. **Audience** — "Who uses it?" Options: General public (all ages, some not tech-savvy) · Business users / staff · Technical users · Includes older users or people with disabilities
6. **Digits** (Arabic only) — "How should numbers show in Arabic?" Options: Western digits 123 (most Egyptian apps and sites) · Arabic-Indic digits ١٢٣ · Follow the user's device setting
7. **Theme** — "Dark mode?" Options: Light only · Light and dark, follows the device · Light and dark with a switch
8. **Long text fields** (only when a field holds long text people may want to format: product or job descriptions, articles, notes, emails, bios) — "How should people write in the {field} field?" Options: Plain text box (simplest, safest) · Simple formatting: bold, lists, links · Full editor: headings, images, tables · Markdown (for technical users). Ask per field, not for the whole app: most fields stay plain `<textarea>`.

If the user doesn't know: assume **the language of their messages plus English, phone first, general public, Western digits, the detected design system (or Tailwind + shadcn/ui for React if none)**. Say so in one line and continue.

Offer to save the answers:

```markdown
## UX profile
- Languages: ar (default, RTL), en   (decided YYYY-MM-DD)
- Digits in Arabic: Western (123)
- Phones: Egypt only | any country (picker, default EG); stored E.164
- Screens: phone first; verify at 360, 390, 768, 1024, 1280, 1920 px
- Design system: Tailwind 4 + shadcn/ui; tokens in app/globals.css
- Audience: general public
- Theme: light + dark (system)
- Always use the `ux-designer` skill when adding or changing pages, forms, user flows, translations or uploads.
```

---

## The 7 areas — rules, how to apply them, how to verify

Short rules here; the details, code and edge cases are in the references. **Read the matching reference before writing code for that area.**

### 1. Every screen and flow: the user always knows what's happening and what to do next

**Why:** most "the app is bad" complaints are a screen that says nothing: an empty table, an error with no way out, a button that did something invisible.

**Do:**
- Every screen that shows data has a useful **empty state** (what this is + the next action: "No orders yet. Browse products"), a **no-results state** for search/filter (with "clear filters"), and an **error state** that says what happened in plain words and offers retry or another way. (Skeletons, waterfalls and the loading state itself belong to `speed-engineer`; you own what empty and error say and how the user recovers.)
- **Error messages follow one formula:** what happened + what to do. "Your session expired. Log in again." Never raw `error.message`, status codes, "Something went wrong" alone, or stack traces.
- **Success is visible:** a toast, inline message or the new state on screen. Saving without feedback makes users click twice. Optimistic toggles and inline edits roll back on any error with a Retry, and no success toast shows before the server confirms; never optimistic for payments or deletes ([references/forms-inputs.md](references/forms-inputs.md) §6).
- **Someone else changed it:** on a 409 or "changed since you opened it", keep the user's edits and show "Changed by {name} at {time}. Review changes / Keep mine"; never overwrite silently (the version check is `admin-dashboard`'s).
- **Destructive actions** (delete, cancel order, remove member, leave team) need a confirmation that names the thing ("Delete the project 'Shop'? This can't be undone."), a red/destructive button style, and the safe button focused by default. For frequent, reversible actions prefer **undo** (a toast with Undo) over a confirmation dialog.
- **Root error page:** Next.js `app/global-error.tsx` replaces the root layout, so it renders its own `<html lang dir>` and `<body>`, text written in the file (no i18n provider there), a retry button calling `reset()` and a link home ([references/i18n-rtl.md](references/i18n-rtl.md) §5). The proxy's 503 maintenance page is `devops-engineer`'s.
- **Never lose user work:** keep form input after errors (React 19 `<form action>` resets uncontrolled fields even when the action returns errors: return the values and render them as `defaultValue`, [references/forms-inputs.md](references/forms-inputs.md) §1), warn before leaving with unsaved changes (reload, close **and** in-app links; long forms autosave a draft; [references/forms-inputs.md](references/forms-inputs.md) §1b), keep filters/search/page in the URL so Back and refresh work.
- Navigation: the user can always tell where they are (active nav item, page title, breadcrumbs on deep pages) and how to go back. Mobile has a reachable menu.
- Use the **same word for the same thing** everywhere (don't mix "Cart" and "Basket", "Delete" and "Remove" for the same action).
- **Changing the email or phone** needs a fresh re-auth, a confirm code to the **new** value and a notice to the **old** one (with Supabase's Secure email change, both addresses must confirm; the pending screen says so); the old value stays active until the new one is confirmed. You own the screens and wording (masked values, pending state, resend countdown, the "this wasn't me" notice); the security rules are `security-engineer`'s. See [references/account-and-links.md](references/account-and-links.md) §1.
- **Facebook / Instagram / TikTok in-app browsers:** Google sign-in fails there (`disallowed_useragent`) and payment redirects may break. Detect by user agent (a UI hint only), hide Google sign-in only inside the webview, and show an "Open in Chrome/Safari" hint before login and checkout ([references/account-and-links.md](references/account-and-links.md) §2).
- **WhatsApp links:** `https://wa.me/<number in E.164 without +>?text=` + `encodeURIComponent(translated text)`; never the local `010…` format or hand-built query text ([references/account-and-links.md](references/account-and-links.md) §3).

**Verify:** for each screen, walk through: no data, one item, many items, a failed request, a slow request, logged-out, and a user without permission. Each one shows something sensible.

### 2. Forms, inputs and validation: friendly in the browser, enforced on the server

**Why:** browser validation is for the user's comfort; it protects nothing, because anyone can send a request straight to the server. And server-only validation with a generic error frustrates users. You need both, with **the same rules**.

**Do:** (details and per-input rules for email, phone, name, password, money, dates, URLs, search, free and rich text in [references/forms-inputs.md](references/forms-inputs.md))
- **One schema, used on both sides.** Define the zod (or the project's library) schema once in a shared file; the form uses it for instant feedback and the server action/route parses the same schema. If the server has no validation, add it with the same schema; that part is a security rule (owned by `security-engineer`), so make sure it exists, don't skip it.
- Limits match the database: `max` length equals the column limit, required fields match `not null`.
- **Normalize before validating, on both sides:** trim, collapse spaces, convert Arabic-Indic digits (٠-٩ and ۰-۹) to 0-9 in phone, code, quantity and price fields, lowercase emails. An Egyptian user typing on an Arabic keyboard must not be told "invalid phone number".
- **Field-level errors:** shown next to the field, in the user's language, linked with `aria-describedby` and `aria-invalid`; on submit, move focus to the first invalid field. Validate on blur and on submit, not on every keystroke while the user is still typing.
- Server errors come back as **codes or per-field errors**, translated in the UI. Never show the server's English sentence to an Arabic user.
- **Phone numbers from abroad:** decide in the UX profile. Egypt only → say "Egyptian mobile numbers only" in the hint, not just the error. Any country → a country picker (default Egypt) validated with `libphonenumber-js` (ask before adding), still stored as E.164 (forms-inputs.md §1).
- Every input has a visible `<label>` (placeholder is not a label), the right `type`, `inputMode` and `autoComplete` (`tel`, `email`, `one-time-code`, `current-password`, `new-password`, `postal-code`...). OTP fields also listen with WebOTP (`navigator.credentials.get({ otp })`) so Android Chrome can fill the code ([references/forms-inputs.md](references/forms-inputs.md) §3c).
- Submit button shows progress and can't be pressed twice (shared with `speed-engineer`; make sure it exists). Never `disabled={!isValid}`: keep it enabled and show the errors on submit; disable only while pending or during a 429 countdown.
- **Dates and long dropdowns:** a calendar day (invoice date, a report's from/to) stays `"YYYY-MM-DD"` from the form to the database, never `toISOString().slice(0, 10)` (it sends the day before in Cairo); one shared date field in the page's language and direction instead of `<input type="date">`, "today" in the business time zone from the one shared `lib/dates.ts` (`todayInTz()`; due dates with `addMonthsClamped`, never a first-of-month helper), `ar-EG` not `ar-SA`; report ranges include the whole end day and offer presets; lists longer than ~5–7 options get Arabic-aware search ([references/forms-inputs.md](references/forms-inputs.md) 3d).
- **Rich text only where it earns its place.** A plain `<textarea>` is the default. Use a rich text editor only for fields where formatting helps the reader (descriptions, articles, notes), chosen with question 8; follow [references/forms-inputs.md](references/forms-inputs.md) section 3b (editor choice, RTL, storage, sanitizing on the server, limits). Never build one on raw `contenteditable`.
- Login, signup and reset messages don't reveal whether an account exists ("Email or password is wrong", "If this email is registered, we sent a link").

**Verify:** try each field with empty, spaces only, a 5,000-character string, emoji, Arabic digits, pasted text with leading spaces, a mistyped email. Then send the same bad values straight to the server (curl or devtools): the server rejects them with the same rules.

### 3. Translation, Arabic and right-to-left

**Why:** "translated" apps usually break on RTL layout, plurals and numbers, and keep a dozen hardcoded English strings.

**Do:** (setup, library choice per framework, plurals, fonts, search normalization and the mirroring list in [references/i18n-rtl.md](references/i18n-rtl.md))
- **No user-visible string in code.** Every label, button, error, toast, `alt`, `aria-label`, page `<title>` and email subject comes from the message files (the one exception is `app/global-error.tsx`, i18n-rtl.md §5). Keys are complete in every language.
- `<html lang="ar" dir="rtl">` set per locale on the server, not by JavaScript after load.
- **Logical CSS only:** `ms-/me-/ps-/pe-/start-/end-/text-start/text-end/rounded-s/border-s` (Tailwind) or `margin-inline-start`, `inset-inline-end`... (CSS). No `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right` for layout.
- **Mirror direction icons** (back/next arrows, chevrons, progress) in RTL; don't mirror logos, media play buttons, checkmarks, or numbers.
- **Plurals through the library** (ICU messages or `Intl.PluralRules`). Arabic has 6 plural forms (zero, one, two, few, many, other); `count === 1 ? ... : ...` is always wrong in Arabic.
- Numbers, money, dates and relative times through `Intl` (`NumberFormat`, `DateTimeFormat`, `RelativeTimeFormat`) with the active locale and the digits choice from the profile. Never build sentences by concatenating translated pieces.
- **No hydration mismatches:** set `timeZone` (and `now`) in next-intl's config; never read `Date.now()`, `Math.random()`, `window` or `localStorage` while rendering a server-rendered component (i18n-rtl.md §4).
- User-generated and mixed text (names, product codes, emails inside Arabic sentences) wrapped with `<bdi>` or `dir="auto"` so it doesn't scramble.
- An Arabic font that's made for Arabic (e.g. IBM Plex Sans Arabic, Noto Sans/Kufi Arabic, Cairo, Tajawal), slightly larger line-height, and **no letter-spacing on Arabic text** (it breaks the joined letters).
- **Gender-neutral Arabic:** nouns and verbal nouns (`حفظ`, `تسجيل الدخول`, `كلمة المرور غلط`) instead of masculine commands; no slash forms (`اكتب/ي`); ICU `select` with a neutral `other` when the profile stores gender (i18n-rtl.md §2).
- **Arabic PDFs and printing:** many JS PDF libraries break Arabic (separated letters, reversed order). Render the invoice as RTL HTML with an embedded Arabic font and print it with headless Chromium (Puppeteer), with numbers and SKUs in LTR `<bdi>`; test with a real mixed invoice. One shared browser, a small queue, a timeout, customer data escaped and every outside request blocked (otherwise the PDF server becomes an SSRF tool). Printable pages get an `@media print` stylesheet. Arabic download names go in `filename*=UTF-8''…` with an ASCII fallback; a raw Arabic `Content-Disposition` crashes the route ([references/i18n-rtl.md](references/i18n-rtl.md) §9).

**Verify:** switch to Arabic and check every screen: layout flipped, nothing overlapping, no English left, plurals right for 0, 1, 2, 3, 11 and 100, numbers and dates in the chosen digits. Run [`scripts/ux-lint.mjs`](scripts/ux-lint.mjs) for hardcoded strings, missing keys and physical CSS.

### 4. Accessibility: usable with keyboard, screen reader, zoom and poor eyesight

**Why:** it's required by law in many markets, and it's also what makes the app usable in sunlight, with one hand, or for an older parent.

**Do:** (WCAG 2.2 AA details and component patterns in [references/a11y-responsive.md](references/a11y-responsive.md))
- Real elements: `<button>` for actions, `<a href>` for navigation. No clickable `<div>`/`<span>`.
- Every image has `alt` (descriptive, or `alt=""` if decorative); icon-only buttons have an `aria-label` (translated).
- **Visible focus** on everything interactive; never `outline: none` / `outline-none` without a `focus-visible` replacement. Logical Tab order; dialogs trap focus, close with Escape and return focus to the button that opened them.
- Contrast at least **4.5:1** for normal text, **3:1** for large text, icons, input borders and focus rings. Don't use color alone (errors also get an icon or text).
- Touch targets at least **24×24 CSS px** (WCAG 2.2 AA), aim for **44×44** on mobile.
- Errors and toasts announced (`aria-live="polite"`, or `role="alert"` for errors).
- Page zoom to 200% works; never `maximum-scale=1` or `user-scalable=no`. Respect `prefers-reduced-motion`.
- **WCAG 2.2 items AI misses:** every drag has a tap/button alternative, information already given is prefilled ("Same as shipping address"), help sits in the same place on every page, other-language passages get `lang`, videos with speech get captions (a11y-responsive.md §4b).
- Headings in order (one `h1` per page), landmarks (`header`, `nav`, `main`, `footer`), page `<title>` per page.

**Verify:** use the whole flow with only the keyboard. Check contrast of the main colors. Zoom to 200%. If the project has a test setup, suggest `@axe-core` / Lighthouse accessibility (ask before adding).

### 5. Responsive: works on every screen the user picked

**Why:** most consumer traffic is on phones; most AI-built layouts are designed on a laptop.

**Do:** (breakpoints, tables on mobile, keyboard and safe-area issues in [references/a11y-responsive.md](references/a11y-responsive.md))
- Design for the profile's first screen, then adapt. No horizontal scrolling at **320–360px** wide (except inside a deliberate scroll container).
- Wide tables become cards or a scrollable container on phones; forms are one column on phones.
- Use `100dvh`/`min-h-dvh` instead of `100vh` for full-height mobile layouts; respect safe areas on notched phones (`env(safe-area-inset-*)`) for fixed bottom bars.
- Inputs use at least 16px font on mobile (iOS zooms the page on smaller inputs). Fixed bottom buttons must not be hidden by the on-screen keyboard.
- Images and media scale with the container; long words, URLs and emails wrap (`break-words`/`overflow-wrap:anywhere`) instead of breaking the layout.

**Verify (always, not optional):** check every screen you changed at **360×740, 390×844, 768×1024, 1024×768, 1280×800 and 1920×1080**, in each language direction. If a browser tool is available and the app runs locally, do it yourself (resize, screenshot, look for overflow). If not, tell the user exactly how: open the page in Chrome, press **Ctrl+Shift+M** (Mac: Cmd+Shift+M) for the device toolbar, and pick each size.

### 6. Uploads and rate limits: the user understands every limit before and after hitting it

**Why:** silent failures. The server rejects a 12 MB photo or a 429, and the UI shows nothing or "Error".

**Do:** (code for both in [references/forms-inputs.md](references/forms-inputs.md))
- **Uploads:** say the allowed types and max size **before** the user picks a file ("JPG, PNG or WebP, up to 5 MB"); set `accept`; check type and size in the browser for an instant message (the server still enforces it, `security-engineer` owns that); show progress for anything over ~1 MB, a preview for images, and a clear message per rejected file with what to do. Handle iPhone HEIC photos on purpose (accept and convert on the server, or say they're not supported). Multiple files: one failure doesn't cancel the others. (How images are resized and stored is `speed-engineer`'s image question.)
- **Rate limits (429):** read `Retry-After`, show "Too many attempts. Try again in 45 seconds" with a live countdown, disable the button until then, keep what the user typed. Never show 429 as a generic error. Never weaken or remove the server limit to make the message go away.
- Same for other expected failures: 401 → "Your session expired" + log in again and come back to the same page; 403 → "You don't have access to this" (not a blank page); 413 → the size message; offline → "You're offline", keep the work.

**Verify:** upload a too-big file, a wrong type, and a real phone photo; trigger the rate limit; turn off the network mid-action. Each gives a clear message and keeps the user's input.

### 7. Consistency: one design system, one voice

**Why:** an app that uses four button styles and three ways of saying "save" feels untrustworthy, and every new page drifts further.

**Do:**
- Use the existing components and tokens (colors, spacing scale, radius, typography). If a needed component doesn't exist, add it **to the design system** (e.g. `components/ui/`) and use it, don't style one-off.
- No hardcoded hex colors or random pixel values in pages when tokens exist; colors work in dark mode if the app has it.
- One voice for copy: same tone, same terms, sentence case, buttons say the action ("Save changes", "Delete order"), not "OK"/"Submit".
- Spacing and alignment follow the scale; similar screens have the same layout (list pages look like list pages).
- **Licensed assets only:** open-license fonts (or one the client bought), images the client owns or with clear terms (never Google Images), one template license per end product; list where each came from ([references/i18n-rtl.md](references/i18n-rtl.md) §6).

**Verify:** compare the new screen side by side with an existing one: same buttons, inputs, spacing, headings and wording.

---

## Mode workflows

### Build mode
1. Step 1 for the screens you touch, including the server code behind each form.
2. Build with the existing design system and i18n setup; every string in message files for every language in the profile.
3. Apply the 7 areas to what you built. If an existing screen you're extending has the same problem, fix it if small and related, otherwise flag it.
4. Verify at the screen sizes (Area 5) and run the self-check. In the summary, one or two lines on what you applied.

### Review mode (read-only)
1. Step 1 → Step 2.
2. Run [`scripts/ux-lint.mjs`](scripts/ux-lint.mjs) if Node is available (read-only), then read the main flows yourself: the script finds patterns, not experience problems.
3. Walk the key user journeys (sign up, the main task, pay/submit, settings) through all 7 areas. Check the screens at the sizes in Area 5 if you can run the app.
4. Report in the user's language:
   - **Profile** (2–4 lines: languages, screens, design system, audience)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Blocker / High / Medium / Low) | Evidence (file:line or screen) | Fix (one line)`
   - **Top problems first**, each with: who gets stuck, where, and the smallest fix
   - **Fix order.** Severity = how many users × how stuck: a user who can't finish checkout on a phone is a Blocker; inconsistent button radius is Low.
5. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix mode
1. Reproduce from the code (and the running app if available): which screen, which size, which language, which input.
2. Fix the cause, not the symptom (e.g. map the server error to a field error, don't just change the toast text).
3. Verify with the exact case the user reported, plus the screen sizes and the other language.
4. Search for the same pattern in other screens and list them.

### Localize mode
Follow [references/i18n-rtl.md](references/i18n-rtl.md): pick or reuse the i18n library (ask before adding one), move every string into message files, set `lang`/`dir` per locale, convert physical CSS to logical, fix plurals, numbers and dates, mirror icons, set the Arabic font, then check every screen in both directions.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns what the user sees and does: flows, copy, form UX, translation and RTL, accessibility, responsive layout, upload and rate-limit messages, and the design system. Validation in the browser never replaces the server-side check. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never remove or weaken a server-side check to fix a UX problem** (validation, rate limit, upload limit, auth). Fix the message, not the protection.
- **Ask before:** adding a dependency (i18n library, component library, form library, icon set), changing the design system's tokens globally, renaming routes/URLs (adding `/[locale]`), or a redesign beyond what was asked.
- Use existing components and patterns first; don't restyle screens you weren't asked to touch.
- **Stay inside the request.** Extras you think of (a language switcher, a new font, a redesign, changing a shared schema or design-system component) go in the reply as suggestions, unless the task can't be done well without them or the mode's checklist requires them (Localize sets the font). If you do change a shared file, say which one and why in the summary.
- Don't invent translations for languages you can't write well: write Arabic and English yourself; for other languages, add the keys and say they need a native speaker's review.
- Don't claim "accessible" or "WCAG compliant". Say what you checked and what needs a real test with assistive technology.
- Explain each finding in one line a non-designer understands. Talk in the user's language; code and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] Every screen I touched has a useful empty, no-results and error state, and visible success feedback
- [ ] Destructive actions confirm by name (or offer undo); user input survives errors, in-app links and Back (guard or draft); optimistic changes roll back on error
- [ ] Same validation schema on the client and the server; limits match the DB; Arabic digits and spaces normalized
- [ ] Field errors are next to the field, translated, announced, and focus moves to the first error
- [ ] Every input has a visible label, the right type, inputMode and autoComplete
- [ ] No hardcoded user-visible strings; every key exists in every language; plurals use the library
- [ ] `lang`/`dir` set on the server; only logical CSS; direction icons mirrored; numbers and dates via `Intl`
- [ ] Real buttons and links, alt text, visible focus, contrast, 24px+ targets, no zoom blocking
- [ ] Checked at 360, 390, 768, 1024, 1280 and 1920 px in both directions (or told the user how)
- [ ] Upload limits shown before upload and each rejection explained; 429/401/403/413/offline each have a clear message that keeps the input
- [ ] Login and checkout work (or say "open in browser") inside the Facebook/Instagram browser; WhatsApp links use `wa.me` + E.164 digits + `encodeURIComponent`
- [ ] Logout and switching accounts leave nothing of the previous user on screen or in browser storage (rules in `security-engineer`)
- [ ] Used the existing design system and tokens; no new dependency without asking; no server check weakened
