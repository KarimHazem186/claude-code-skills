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
    return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors, values: Object.fromEntries(formData) };
  }
  // ... save parsed.data (picked fields only) ...
  return { ok: true };
}
```

- Returning `values` lets the form refill itself after a server error, so nothing the user typed is lost (important with progressive enhancement / `useActionState`, where the page may re-render).
- Map error **codes** from the server, not sentences: `{ code: 'email_taken', field: 'email' }` → the UI shows the translated message next to the email field.
- With react-hook-form use `zodResolver(profileSchema)`; with plain forms run `profileSchema.safeParse` on submit and on blur.

**If the server has no validation at all:** add it with the same schema, in the same change. Tell the user it's a security fix, not just UX.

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
| Date | the design system's date picker, locale-aware | store ISO/UTC, display in the user's locale and time zone | `MM/DD` vs `DD/MM` confusion; showing UTC to users |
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
- Never clear the form on error. Never disable the submit button just because the form is invalid (users can't tell why); let them submit and show what's wrong.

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

---

## 7. Review checklist for one form

- [ ] Every field: visible label, hint where useful, right type / inputMode / autoComplete
- [ ] Shared schema used by the form and the server; limits = DB columns
- [ ] Digits, spaces and direction characters normalized on both sides
- [ ] Phone field: "Egypt only" said in the hint, or a country picker (default EG) with E.164 storage
- [ ] Errors next to fields, translated, `aria-invalid` + `aria-describedby`, focus to first error
- [ ] Input kept after any error (client or server); unsaved-changes warning on long forms
- [ ] Submit shows progress and blocks double submit
- [ ] 429 / 401 / 403 / 413 / offline each produce a clear, translated message
- [ ] Auth messages don't reveal which accounts exist
