# Forms, inputs, uploads and rate limits

Read this before building or reviewing any form, input, upload or anything that can hit a rate limit.

The rule behind everything here: **the browser check is for the user, the server check is for safety.** Both use the same rules so they never disagree (the browser says OK and the server says no, or the opposite).

---

## 1. One schema, both sides

Put the schema in a file both the client and the server import (not in a `'use client'` file, and not in a server-only file).

```ts
// lib/validation/profile.ts  (shared)
import { z } from 'zod';
import { normalizeDigits, normalizeSpaces } from '@/lib/validation/normalize';

export const profileSchema = z.object({
  fullName: z.string()
    .transform(normalizeSpaces)
    .pipe(z.string().min(2, 'name_too_short').max(80, 'name_too_long')), // 80 = column limit
  phone: z.string()
    .transform((v) => normalizeDigits(v).replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^01[0125]\d{8}$/, 'phone_invalid'))
    .transform((p) => '+2' + p),         // Egyptian mobile; change per market
  email: z.string().trim().toLowerCase().pipe(z.string().email('email_invalid').max(254)),
});
export type ProfileInput = z.input<typeof profileSchema>;
```

**Phone numbers from abroad.** The regex above accepts Egyptian mobiles only. Egyptians in the Gulf, or ordering for family, often have +966 / +971 numbers, and it blocks them from signup or checkout. Decide once and record it in the UX profile (`Phones: Egypt only` or `Phones: any country, default EG`):

- **Egypt only:** keep the regex, and say it **in the hint under the field** before the user types ("Egyptian mobile number, like 01012345678"), not only in the error.
- **Any country:** a country picker next to the field (default Egypt, flag + dial code, searchable, the dial code shown LTR in `<bdi>`), validated with `libphonenumber-js` (ask before adding the dependency, and check its current docs). Still store E.164.

```ts
// any-country variant (libphonenumber-js)
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export const phoneSchema = z.object({ phone: z.string(), country: z.string().length(2) })
  .transform(({ phone, country }, ctx) => {
    const p = parsePhoneNumberFromString(normalizeDigits(phone).replace(/[\s-]/g, ''), country as CountryCode);
    if (!p || !p.isValid()) { ctx.addIssue({ code: 'custom', path: ['phone'], message: 'phone_invalid' }); return z.NEVER; }
    return p.number;   // E.164, e.g. '+966501234567' or '+201012345678'
  });
```

  A number typed with `+` or `00` and a country code parses whatever the picker says. If the user types `0101…` with Egypt selected, it becomes `+20101…`. If the product only works in Egypt (delivery addresses, Egyptian SMS sender), allowing foreign numbers is also a `product-manager` and `notifications-engineer` question (SMS to +966 costs more), so ask, don't assume.

Zod 4: prefer `z.email('email_invalid')` and `z.flattenError(parsed.error).fieldErrors`; the forms here are the Zod 3 spelling and still work.

- **Error messages are keys** (`'phone_invalid'`), not sentences. The UI translates them: `t(\`errors.${issue.message}\`)`. With next-intl or i18next you can also set a zod error map per locale; keys are simpler and work everywhere.
- The **server** parses the same schema and returns field errors, never throws the raw zod error to the client:

```ts
// app/settings/actions.ts
'use server';
export async function updateProfile(_prev: State, formData: FormData): Promise<State> {
  // auth check first (security-engineer owns this part)
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors, values: Object.fromEntries(formData) }; // text fields only: leave out passwords and files
  }
  // ... save parsed.data (picked fields only) ...
  return { ok: true };
}
```

- Returning `values` lets the form refill itself after a server error, so nothing the user typed is lost. **This is required with `<form action={…}>` in React 19 / current Next.js:** when the action finishes without throwing, React resets every uncontrolled field, and returning `{ fieldErrors }` counts as finishing, so the user sees the error with an empty form. Render the returned values as `defaultValue` (React applies the new defaults before the reset):

  ```tsx
  const [state, formAction, pending] = useActionState(updateProfile, { ok: false, values: {} });
  <form action={formAction}>
    <input name="fullName" defaultValue={state.values?.fullName ?? ''} />
    {/* selects and checkboxes too: defaultValue / defaultChecked from state.values */}
  </form>
  ```

  Never send passwords, card fields or files back in `values` (the user retypes or re-picks those). On success return empty `values` so the form clears. Controlled fields, or react-hook-form calling the action from `onSubmit`, avoid the reset altogether. Tested with React 19.3 (a field without `defaultValue` came back empty, with it the typed value stayed); check the React docs for the version installed. Test every form by submitting it with one invalid field.
- Map error **codes** from the server, not sentences: `{ code: 'email_taken', field: 'email' }` → the UI shows the translated message next to the email field.
- With react-hook-form use `zodResolver(profileSchema)`; with plain forms run `profileSchema.safeParse` on submit and on blur.

**If the server has no validation at all:** add it with the same schema, in the same change. Tell the user it's a security fix, not just UX.

---

## 1b. Leaving a form with unsaved changes

**What goes wrong:** a user fills a 15-field product form, taps a sidebar link by mistake and loses everything. `beforeunload` alone covers only reload, tab close and links to other sites. Next.js App Router has no global navigation guard, so a `<Link>` click leaves silently unless you add one (newer versions may let a single `<Link>` cancel its own navigation; check current Next.js docs). The guard below also covers links the form doesn't own.

Two layers, both only while the form is dirty:

```tsx
// lib/use-unsaved-guard.ts
'use client';
import { useEffect } from 'react';

// askLeave opens the design-system dialog and calls go() if the user picks "Leave".
export function useUnsavedGuard(dirty: boolean, askLeave: (go: () => void) => void, push: (href: string) => void) {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; // reload, close, other sites
    const onClick = (e: MouseEvent) => {                                                      // in-app links
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;                 // beforeunload handles it
      if (url.pathname === location.pathname && url.search === location.search) return; // same page / #hash
      e.preventDefault(); e.stopPropagation();                    // capture phase: runs before Next's <Link>
      askLeave(() => push(url.pathname + url.search + url.hash));
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty, askLeave, push]);
}
// usage: useUnsavedGuard(form.formState.isDirty && !submitting, openLeaveDialog, router.push)
```

- Turn the guard off once the save succeeds (before redirecting), or the user is asked about their own submit.
- Buttons that call `router.push()` themselves (Cancel, a wizard's Back) check `dirty` and ask first; the click guard only sees `<a>` links.
- The browser's Back button can't be blocked reliably. For long forms (more than a few fields, or minutes of typing) also **autosave a draft**:

```ts
// lib/form-draft.ts  — key per user and form; never store passwords, card fields or files
const keyOf = (userId: string, form: string) => `draft:${userId}:${form}`;
export const saveDraft = (userId: string, form: string, values: Record<string, unknown>) =>
  localStorage.setItem(keyOf(userId, form), JSON.stringify({ at: Date.now(), values }));   // call debounced, ~1 s
export function loadDraft(userId: string, form: string, maxAgeMs = 7 * 24 * 3600e3) {
  try {
    const d = JSON.parse(localStorage.getItem(keyOf(userId, form)) ?? 'null');
    return d && Date.now() - d.at < maxAgeMs ? d : null;          // old drafts are ignored
  } catch { return null; }
}
export const clearDraft = (userId: string, form: string) => localStorage.removeItem(keyOf(userId, form));
export const clearAllDrafts = () =>                                // call on logout (shared computers)
  Object.keys(localStorage).filter((k) => k.startsWith('draft:')).forEach((k) => localStorage.removeItem(k));
```

  On return show "You have an unsaved draft from {time}. Restore / Discard", never restore silently over data loaded from the server. Clear the draft on a successful submit and on logout. Editing an existing record: key the draft by record id too (`product-form:42`).

Tested with node (types stripped, browser objects mocked): an internal link is stopped and opened after "Leave"; links to other sites, same-page `#hash`, `target="_blank"` and Ctrl/⌘-clicks pass through; `beforeunload` is set and removed with the guard; drafts older than 7 days or with broken JSON are ignored; `clearAllDrafts` keeps other keys.

---

## 2. Normalize before validating

People type the same value many ways. Normalize, then validate, on both sides (the schema's `transform` does it once for both).

```ts
// lib/validation/normalize.ts
// Arabic-Indic (٠-٩, U+0660–0669) and Extended/Persian (۰-۹, U+06F0–06F9) digits → 0-9
export const normalizeDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
   .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

// trim, collapse inner whitespace, drop invisible direction-control characters
export const normalizeSpaces = (s: string) =>
  s.replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
```

- **Arabic digits are the #1 cause of "valid phone rejected" in Arab markets.** Apply `normalizeDigits` to phone, OTP code, postal code, quantity, price, national ID, card-like numbers and any numeric search.
- Direction-control characters (U+202E and friends) let someone show `invoice‮fdp.exe` as `invoiceexe.pdf`. Strip them from names, usernames and file names.
- Also convert the Arabic decimal separator `٫` (U+066B) to `.` in amount fields, and remove thousands separators (`,` `٬`) before parsing.
- Don't "normalize" passwords (no trim, no lowercase): compare exactly what the user typed.

---

## 3. Rules per input type

| Input | HTML | Rules | Common mistakes |
|---|---|---|---|
| Email | `type="email" autoComplete="email" inputMode="email"` | trim + lowercase, `max(254)`; check "taken" only on submit | Saying "no account with this email" on login/reset (reveals accounts) |
| Phone | `type="tel" autoComplete="tel" inputMode="tel"` | normalize digits, strip spaces/dashes, validate per country (Egypt only, or a country picker, see §1); store E.164 (`+201…`) | `type="number"` (drops leading 0, shows spinners); rejecting ٠١٠; rejecting +966 numbers without saying "Egyptian numbers only" in the hint |
| Name | `autoComplete="name"` (or `given-name`/`family-name`) | normalize spaces, 1–80 chars, allow any script (Arabic, accents, apostrophes, hyphens) | Regex `^[a-zA-Z]+$` that rejects Arabic and "O'Brien" |
| Password | `type="password" autoComplete="new-password"` (signup) / `current-password` (login) | min 8 (prefer 12+ for sensitive), no max under 64, allow paste and any characters; show/hide toggle with `aria-pressed` | Blocking paste; composition rules ("1 symbol") instead of length; trimming |
| OTP code | `inputMode="numeric" autoComplete="one-time-code"` | normalize digits; one field (not 6 boxes) or boxes that accept paste; WebOTP for Android autofill (3c) | Boxes that break paste and SMS autofill |
| Money / price | `inputMode="decimal"` | normalize digits and `٫`; parse to integer minor units (piasters/cents) on the server; show with `Intl.NumberFormat(locale, {style:'currency', currency})` | Float math (`0.1+0.2`); trusting price from the client |
| Quantity | `inputMode="numeric"` with − / + buttons | integer, min 1, max stock/limit, normalize digits | `type="number"` that accepts `1e5` and `-1` |
| Date | one shared date field on the design system's calendar, in the page's language and direction (3d), not `<input type="date">` | a calendar day (invoice/due date, report range) stays `"YYYY-MM-DD"` end to end; an instant is stored UTC and shown in the business time zone | `toISOString().slice(0, 10)` sending the day before; `MM/DD` vs `DD/MM` confusion; the browser's English picker on an Arabic page |
| URL | `type="url" inputMode="url"` | `https://` only for anything the server fetches or that becomes a link | Rendering `javascript:` links |
| Search | `type="search" enterKeyHint="search"` | trim, debounce ~300 ms, min length 2, Arabic normalization (see i18n-rtl.md) | Searching on every keystroke; no "no results" state |
| Free text | `<textarea>` with a visible counter near the limit | `max` = column limit; preserve line breaks on display (`whitespace-pre-line`) | No limit at all; a counter that ignores emoji length |
| Rich text | an editor only where formatting helps (see 3b) | sanitize on the server (security-engineer), limit text length and total size | `dangerouslySetInnerHTML` with raw input; a rich editor for every field |
| Select / radio | native or design-system component | validate the value is one of the allowed values **on the server** | Trusting `<select>` options as a whitelist |
| Checkbox for terms | not pre-checked | required on the server too | Pre-checked consent |

### 3b. Rich text editor instead of a textarea (only for some fields)

**When:** the text is read by others and structure helps: product/job descriptions, blog posts, help articles, long notes, email templates. **Not** for names, titles, comments, chat messages, addresses or short bios: a `<textarea>` (with line breaks kept on display) is easier on mobile, faster and safer. Decide per field with the user (SKILL.md question 8).

**Levels:**

| Level | Allows | Typical fields |
|---|---|---|
| Plain text | Line breaks only (`whitespace-pre-line` on display) | Most fields |
| Simple | Bold, italic, bulleted/numbered lists, links | Product description, bio, notes |
| Full | + headings, quotes, images, tables, code | Articles, help center, CMS pages |
| Markdown | Typed syntax with preview | Developer-facing apps, docs |

**Editor choice** (ask before adding the dependency; check the current version's docs):

| Editor | Good for | Notes |
|---|---|---|
| **Tiptap** (ProseMirror) | Default for React/Vue/Next.js; headless, so it matches shadcn/Tailwind styling | Extensions per feature (keep only the allowed ones); stores JSON or HTML; supports RTL via `dir` attributes |
| **Lexical** (Meta) | React apps wanting a light, fast core | More assembly work for toolbars and features |
| **Quill** | Quick, classic toolbar editor | Older styling approach; check RTL behavior |
| **Markdown editor** (e.g. a textarea + preview, or MDXEditor) | Technical users | Render with a markdown library that escapes HTML |

**Rules:**
- **Only enable what the level allows.** Simple level = no headings, images or raw HTML. Pasted content from Word or websites is reduced to the allowed formatting.
- **Store** the editor's JSON (Tiptap/Lexical) or HTML. Also store a plain-text copy for search, previews, SEO descriptions and length checks.
- **Sanitize on the server** with an allowlist of tags/attributes matching the level (`security-engineer` owns this): no `script`, `style`, event attributes or `javascript:` links; links get `rel="noopener noreferrer nofollow"` when user-submitted. Sanitizing only in the browser protects nothing.
- **Limits:** count the **text** length (not the HTML length) against the field's limit, and cap the total size; show a counter near the limit.
- **Images inside the editor** go through the same upload rules (size/type hints, progress, server checks, storage path) as any upload.
- **RTL and mixed text:** set `dir="auto"` on paragraphs (or the editor root follows the page `dir`), so an Arabic paragraph and an English one in the same text each align correctly. Toolbar order and icons follow the page direction.
- **Accessibility:** the editor has a visible label linked with `aria-labelledby`; every toolbar button is a real `<button>` with a translated `aria-label` and `aria-pressed` for toggles; keyboard shortcuts (Ctrl+B, Ctrl+I) work; Tab leaves the editor (don't trap it).
- **Mobile:** a compact toolbar (or one that appears on selection) that stays visible above the keyboard; test at 360px.
- **Display:** render the sanitized HTML (or the JSON through the editor's renderer) with the same typography styles used inside the editor, so what people write is what they see.
- **Translations:** toolbar labels, placeholders and link dialogs come from the message files.

### 3c. SMS code autofill (OTP)

`autoComplete="one-time-code"` lets iPhones (iOS 12+) suggest the code from the SMS above the keyboard. Android Chrome does not do that from the attribute alone: it needs the **WebOTP API** plus an SMS whose last line is `@yourdomain.com #123456` (the message format is `notifications-engineer`'s, otp-sms-whatsapp.md §1). Use both:

```tsx
// on the "enter the code" screen; runs while the user waits for the SMS
useEffect(() => {
  if (!('OTPCredential' in window)) return;                 // only Chrome on Android, and only over HTTPS
  const ac = new AbortController();
  navigator.credentials
    .get({ otp: { transport: ['sms'] }, signal: ac.signal } as CredentialRequestOptions) // 'otp' isn't in the TS types yet
    .then((cred) => {
      if (cred) setCode(normalizeDigits((cred as Credential & { code: string }).code));
    })
    .catch(() => {});                                       // aborted or dismissed: the user types the code by hand
  return () => ac.abort();                                  // stop listening when the screen closes
}, []);
// on submit (typed by hand): call ac.abort() too, e.g. keep the controller in a ref
```

- Chrome shows a small "allow this site to read the code?" sheet; the user taps Allow and the field fills. You may submit automatically after it fills, but keep the button.
- Keep the one field with `inputMode="numeric" autoComplete="one-time-code"`; normalize digits whatever fills it.
- The domain in the SMS must be the exact host the user is on (`www.example.com` and `example.com` differ; staging has its own host), so test on the real domain with a real Android phone.

### 3d. Dates, date ranges and long dropdowns

**Two kinds of dates.** An *instant* (when an order was placed, when a payment arrived) is stored as `timestamptz`/UTC and shown in the business time zone. A *calendar day* (invoice date, due date, birthday, a report's from/to) is not an instant: keep it as the string `"YYYY-MM-DD"` everywhere (form state, URL, API, a `date` column). Turning a calendar day into a JS `Date` and back is where days go missing: a picker gives local midnight, and `toISOString()` of 20 December 00:00 in Cairo is `2026-12-19T22:00Z`, so `.slice(0, 10)` sends the 19th.

```ts
// lib/dates.ts: THE shared date helpers (calendar days as "YYYY-MM-DD", "today" in the business time zone).
// Other skills import these instead of writing their own copy: erp-engineer's cairoToday() = todayInTz(),
// its addMonthsClamped lives here; in SQL the same "today" is erp-engineer's cairo_today().
export const TZ = 'Africa/Cairo';
export function todayInTz(tz = TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()); // en-CA formats as YYYY-MM-DD
}
export function parseYmd(v?: string | null): Date | undefined {          // for the picker only: local midnight, no UTC shift
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}
export function toYmd(d: Date): string {                                  // never d.toISOString().slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function firstOfMonthYmd(ymd: string, offset = 0): string {      // the 1st of this month (+/- offset months): report presets only
  const [y, m] = ymd.split('-').map(Number);
  return toYmd(new Date(y, m - 1 + offset, 1));
}
export function addMonthsClamped(startYmd: string, k: number): string { // same day k months later, clamped to month end: due dates
  const [y, m, d] = startYmd.split('-').map(Number);                 // always from the START date, never chained
  const idx = y * 12 + (m - 1) + k;
  const ty = Math.floor(idx / 12), tm = idx % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
export function lastOfMonthYmd(ymd: string): string {
  const [y, m] = ymd.split('-').map(Number);
  return toYmd(new Date(y, m, 0));                                        // day 0 of next month = last day of this one
}
```

Tested with node (types stripped): `addMonthsClamped('2027-01-31', 1|2|3)` → `2027-02-28`, `2027-03-31`, `2027-04-30`; from `2028-01-31` + 1 → `2028-02-29`; `2027-03-31` − 1 → `2027-02-28`; `firstOfMonthYmd('2026-01-20', -1)` → `2025-12-01`; `lastOfMonthYmd('2028-02-10')` → `2028-02-29`. **Don't build a due date with `firstOfMonthYmd`**: it always lands on the 1st.

**Date picker:**
- Don't use `<input type="date">` / `type="month"` on an Arabic site: the browser's own picker follows the browser's language, not the page (English months, `mm/dd/yyyy`), and looks different on every phone. Use one shared date field built on the design system's calendar (shadcn `Calendar` / react-day-picker) and use it everywhere.
- Set it up for the page: `dir={locale === 'ar' ? 'rtl' : 'ltr'}`, the date-fns locale (`arEG` / `enGB`), `weekStartsOn={6}` (Saturday) for Egypt, month and day names from `Intl.DateTimeFormat` with the project's digits (`ar-EG-u-nu-latn` for Western digits, `ar-EG` for ١٢٣; §4 in i18n-rtl.md). Third-party range pickers need the same: a `locale` prop, RTL, the week start; check them in Arabic before choosing one.
- **Locale tags:** use the country of the business (`ar-EG`), not `ar-SA` copied from an example. `ar-SA` is Saudi: some browsers and older versions show Hijri dates for it, and it brings Arabic-Indic digits. If you need to be sure of the calendar, add `-u-ca-gregory`.
- A "Today" button uses `todayInTz()`, not the browser's date. `min`/`max` are `"YYYY-MM-DD"` strings too, so "to" can't be before "from". A clear (×) button only on optional fields, and it is its own button, not a clickable span inside the field's button (keyboard users can't reach that).
- Show the chosen date with `Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })`, never `toLocaleDateString()` with no fixed locale (the result changes per browser).

**Report and list date ranges:**
- Send `from` and `to` as `"YYYY-MM-DD"` (and keep them in the URL, `?from=2026-12-01&to=2026-12-20`). The **server** turns them into instants in the business time zone, with the end day included in full: `>= from 00:00 Cairo` and `< (to + 1 day) 00:00 Cairo`. A filter written as `created_at <= endDate` drops all of the last day.

```sql
-- $1 = from, $2 = to, both 'YYYY-MM-DD'; the whole "to" day is included
where created_at >= ($1::date::timestamp at time zone 'Africa/Cairo')
  and created_at <  (($2::date + 1)::timestamp at time zone 'Africa/Cairo')
```

- Validate on the server: both are real dates, `from <= to`, and the range is not longer than you allow (a year, say) so one request can't scan everything.
- Offer quick presets next to the two fields, computed from `todayInTz()`: this month (`firstOfMonthYmd(today)` → today), last month (`firstOfMonthYmd(today, -1)` → `lastOfMonthYmd(...)`), since the start of the year (`${today.slice(0, 4)}-01-01` → today). Highlight the preset that matches the current range.
- A "custom range" choice that the user cancels goes back to the previous filter; it never leaves the report on "custom" with no dates.
- Show the period above the results in words ("1–20 ديسمبر 2026") and in the export's file name.

**Long dropdowns:** a plain select is fine up to about 5–7 options. Longer lists (customers, products, branches, banks, car models) become a combobox with a search box (shadcn `Command` / cmdk), and very long ones (thousands of customers) search on the server with debounce and an `AbortController`. Search with the same Arabic normalization as the site search (أ/إ/آ = ا, ى = ي, ة = ه, no tashkeel, ٠-٩ = 0-9; `search-engineer`), and match the label in both languages, so typing "Toyota" finds تويوتا. An "all" choice in a filter is a real option with its own label ("كل الفروع"), not an empty value; the field's accessible name comes from its `<label>` or `aria-label`.

---

## 4. Showing errors (accessible)

```tsx
<div>
  <label htmlFor="phone">{t('fields.phone')}</label>
  <input
    id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel"
    defaultValue={state.values?.phone}
    aria-invalid={!!errors.phone}
    aria-describedby={errors.phone ? 'phone-error' : 'phone-hint'}
  />
  <p id="phone-hint" className="text-sm text-muted-foreground">{t('hints.phone')}</p>
  {errors.phone && <p id="phone-error" role="alert" className="text-sm text-destructive">{t(`errors.${errors.phone[0]}`)}</p>}
</div>
```

- Show the error **next to the field**, with an icon or text (not color alone).
- On submit with errors, focus the first invalid field (react-hook-form: `shouldFocusError`, default true). For long forms add a short summary at the top linking to each field.
- Validate on blur and on submit; once a field has shown an error, re-validate it on change so the error disappears as soon as it's fixed.
- Hints ("Egyptian mobile, 11 digits") go under the field **before** the user makes a mistake.
- Never clear the form on error. Never disable the submit button just because the form is invalid (`disabled={!isValid}`, `disabled={!formState.isValid}`, a common AI pattern): users can't tell why it's grey, screen readers skip it, and no field error ever shows. Keep it enabled, validate on submit and move focus to the first error. Disable it only while the request is pending or during a 429 countdown (ux-lint flags this as `submit-disabled-until-valid`).

---

## 5. Uploads

```tsx
const MAX_MB = 5;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

<label htmlFor="avatar">{t('upload.label')}</label>
<input id="avatar" type="file" accept={TYPES.join(',')} aria-describedby="avatar-hint" onChange={onPick} />
<p id="avatar-hint">{t('upload.hint', { types: 'JPG, PNG, WebP', size: MAX_MB })}</p>

function onPick(e: React.ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!TYPES.includes(file.type)) return setError(t('upload.wrongType', { name: file.name }));
  if (file.size > MAX_MB * 1024 * 1024) return setError(t('upload.tooBig', { name: file.name, size: MAX_MB }));
  startUpload(file); // with progress + cancel
}
```

- Show limits **before** picking; check them in the browser for an instant message; the server/bucket enforces the same limits (security-engineer). Keep the limits in one shared constant.
- **Progress** for files over ~1 MB (XHR `upload.onprogress`, or the storage SDK's progress callback); a **Cancel** button for long uploads; **retry** on network failure.
- **Preview** images with `URL.createObjectURL(file)` (revoke it afterwards).
- **iPhone photos:** may be HEIC (`image/heic`), which most browsers can't display. Decide on purpose: accept and convert to JPEG/WebP on the server, or exclude it and say "iPhone: choose 'Most Compatible' in camera settings, or upload a JPG". Test with a real iPhone photo; some browsers convert automatically, others don't.
- Phone photos are often 3–12 MB: if the limit is low, resize in the browser before upload (ask before adding a library) or raise the limit; don't just reject every phone photo.
- Multiple files: show each file's state separately (waiting / uploading % / done / failed + reason); one failure doesn't cancel the rest.
- Drag-and-drop is extra, never the only way: a normal button must work (keyboard and mobile). The same goes for any drag in the app (a11y-responsive.md §4b).
- Map server responses: 413 → size message; 415 → type message; 429 → rate-limit message; anything else → "Upload failed. Try again." + retry, and log the details.

---

## 6. Rate limits (429) and other expected errors

One small helper turns HTTP failures into a message the user can act on:

```ts
// lib/http-errors.ts
export type UiError =
  | { kind: 'rate_limited'; retryAfterSec: number }
  | { kind: 'unauthenticated' } | { kind: 'forbidden' } | { kind: 'too_large' }
  | { kind: 'validation'; fieldErrors: Record<string, string[]> }
  | { kind: 'offline' } | { kind: 'unknown' };

export async function toUiError(res: Response | null): Promise<UiError> {
  if (!res) return { kind: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'unknown' };
  if (res.status === 429) {
    const ra = res.headers.get('Retry-After');           // seconds or an HTTP date
    const sec = ra ? (isNaN(+ra) ? Math.max(0, (Date.parse(ra) - Date.now()) / 1000) : +ra) : 60;
    return { kind: 'rate_limited', retryAfterSec: Math.ceil(sec) };
  }
  if (res.status === 401) return { kind: 'unauthenticated' };
  if (res.status === 403) return { kind: 'forbidden' };
  if (res.status === 413) return { kind: 'too_large' };
  if (res.status === 400 || res.status === 422) {
    const body = await res.json().catch(() => ({}));
    return { kind: 'validation', fieldErrors: body.fieldErrors ?? {} };
  }
  return { kind: 'unknown' };
}
```

- **429:** "Too many attempts. Try again in {seconds} seconds." with a live countdown; the button stays disabled until it ends; the input stays. If the API sends no `Retry-After`, ask `security-engineer`'s side to add it (it's one header), and meanwhile use a sensible default.
- Server actions don't expose status codes: return a typed result (`{ ok: false, code: 'rate_limited', retryAfterSec }`) instead of throwing.
- Login lockout wording must not reveal whether the account exists.
- If a bot check (Turnstile/hCaptcha) is present, place it just before submit, label it, and show a clear message when it fails; never make it the only thing on the screen.
- **401:** "Your session expired. Log in again." → send to login with a safe relative `?next=` back to the same page; keep unsent form data if possible (sessionStorage for long forms).
- **403:** a real page: "You don't have access to this. Ask the owner/admin." Never a blank screen or a redirect loop.
- **Offline / network error:** "You're offline. We'll keep your changes." + retry; don't wipe the form.
- **5xx / unknown:** a short apology + retry + a reference ID if the backend logs one; details go to the server logs, not the screen.
- **409 / "changed since you opened it"** (two staff edit the same product; the version check itself is `admin-dashboard`'s and `system-designer`'s): never overwrite silently. Keep the user's edits in the form and show "This was changed by {name} at {time}. Review changes / Keep mine"; "Review" shows their value next to the saved one per changed field, "Keep mine" re-submits with the new version. If the server has no version check, say so rather than faking one in the UI.

**Optimistic updates** (a checkbox or toggle flips before the server answers, React 19 `useOptimistic`, TanStack Query `onMutate`):

**What goes wrong:** "mark as done" flips at once, the server rejects it (RLS, 403, 409), and the box stays checked, so the user thinks it saved.

- Use them only for cheap, reversible actions (toggle, like, reorder, rename). Never for payments, deletes, stock or anything that sends a message.
- Every optimistic change **rolls back on any error** and says what failed with Retry ("Couldn't mark 'Order 1042' as done. Retry"), using the same error mapping as above.
- No success toast until the server confirms. `useOptimistic` returns to the real state by itself when the action ends, so the real state must come from the server's answer (not from the optimistic value).
- Test it by blocking the request in DevTools (offline, or a 403): the UI must end up showing the server's state.

---

## 7. Review checklist for one form

- [ ] Every field: visible label, hint where useful, right type / inputMode / autoComplete
- [ ] Shared schema used by the form and the server; limits = DB columns
- [ ] Digits, spaces and direction characters normalized on both sides
- [ ] Phone field: "Egypt only" said in the hint, or a country picker (default EG) with E.164 storage
- [ ] Errors next to fields, translated, `aria-invalid` + `aria-describedby`, focus to first error
- [ ] Input kept after any error (client or server); unsaved-changes guard for reload and in-app links, draft autosave on long forms (§1b)
- [ ] Submit shows progress and blocks double submit; not disabled just because the form is invalid
- [ ] 409 keeps the user's edits and offers Review / Keep mine; optimistic changes roll back on error
- [ ] 429 / 401 / 403 / 413 / offline each produce a clear, translated message
- [ ] Auth messages don't reveal which accounts exist
