# Changing email or phone, in-app browsers, WhatsApp links

Read this when building or reviewing the "change email / change phone" screens, a login or checkout page that visitors may open from a Facebook, Instagram or TikTok ad, or a "Contact us on WhatsApp" / "Share on WhatsApp" button.

---

## 1. Changing the email or phone number (screens and messages)

An attacker with a stolen session (or someone using a shared family phone) changes the account email or phone to their own. Every later password reset or OTP then goes to them, and the real owner can't get back in. The security rules for this flow belong to `security-engineer` (re-auth rules, sessions, how long the old value stays usable). This section covers only what the user sees.

**The flow, in short:** the change needs a fresh re-auth, a confirm code (or link) goes to the **new** email or number, and a notice goes to the **old** one. The old value stays the active one until the new one is confirmed. On Supabase with "Secure email change" on, **both** the old and the new address get a confirmation link and both must confirm: the pending screen must say so ("Confirm from both emails"), or users wait for a change that never happens.

Screens and copy:

1. **Re-auth first.** Before the "new email" field: "To change your email, enter your password" (or "We sent a code to +2010•••••678", masked with `privacy-legal`'s `maskPhone()`, inside `<bdi dir="ltr">`). Show the masked current value so the user knows where the code went. Never show the full old value to someone who just signed in.
2. **Enter the new value.** Same field rules as signup (normalize, validate, `type="email"` / `type="tel"`, see forms-inputs.md). If it's the same as the current one, say so instead of sending a code. If it's taken, the server's code maps to a field message; follow `security-engineer` on whether to reveal that.
3. **Pending state.** After submit: "We sent a code to name@example.com. Your current email stays active until you confirm." Put the new value in `<bdi>` inside Arabic text. Offer "Change it" (edit the new value) and "Resend code". Resend follows the 429 pattern (countdown from `Retry-After`, button disabled until then, see forms-inputs.md §6).
4. **Confirm.** With a link instead of a code, the link opens a page that says what happened ("Email confirmed" or "This link expired. Start again from Settings"). The OTP field follows the OTP row in forms-inputs.md (one field, `one-time-code`, digits normalized). Wrong or expired code: "This code is wrong or expired. Send a new code." Never lose the typed value on error.
5. **Success.** "Your email is now ahmed@example.com." Update every place that shows it (header, settings, checkout prefill) without a reload, and say what else changed if it did (for example, the user was signed out on other devices).
6. **Notice to the old address or number** (the sending belongs to `notifications-engineer`): short, in the user's language, with no link that signs anyone in.
   - EN: "The email on your myshop account was changed to a•••@example.com on 15 Dec, 9:40 PM. If this wasn't you, secure your account: example.com/help/account"
   - AR: "اتغيّر الإيميل بتاع حسابك على myshop لـ a•••@example.com يوم ١٥ ديسمبر الساعة ٩:٤٠ م. لو مش إنت، أمّن حسابك من هنا: example.com/help/account"
   - Mask the new value, show the time in `Africa/Cairo`, and point "this wasn't me" to a help or recovery page that `security-engineer` defines. The notice informs and points to help; it never asks for a password or code.
7. **Phone change for phone-only accounts:** the same steps with SMS or WhatsApp codes. If the user lost the old SIM, they can't do step 1 by themselves: show a "Lost access to your old number?" link to the support or recovery path `security-engineer` defines, instead of a dead end.

**Verify:** change the email end to end in Arabic and English. Leave it pending and log out and back in with the old email: it still works. Enter a wrong code, hit the resend limit, enter the current email as the new one. Each step gives a clear message and keeps what was typed.

---

## 2. Facebook, Instagram and TikTok in-app browsers

Many Egyptian visitors arrive from a social media ad or post, and the page opens **inside the app's own browser** (a webview), not Chrome or Safari. Known problems there:

- **"Sign in with Google" fails.** Google blocks OAuth in embedded webviews and shows a `disallowed_useragent` error.
- Payment and 3-D Secure redirects, file downloads, pop-ups and "open in new tab" may break or behave differently. Storage may not persist between visits. Verify each with the provider (`payments-engineer` for payment redirects).

**Detect it (a hint for the UI only):**

```ts
// lib/in-app-browser.ts — UX hint only, never a security decision (the user agent is easy to fake)
// Facebook (FBAN/FBAV/FB_IAB) and Instagram add these tokens. Check TikTok and others on a real phone.
const IN_APP_UA = /FBAN|FBAV|FB_IAB|Instagram/i;
export const isInAppBrowser = (ua: string) => IN_APP_UA.test(ua);
```

Read the user agent on the server (`headers().get('user-agent')` in Next.js) or with `navigator.userAgent` after mount. Don't change the HTML between server and client, or you get a hydration mismatch.

**What to do inside a webview:**
- **Hide or replace Google sign-in only inside the webview.** Offer phone or email login instead, and keep Google everywhere else.
- **Before login and checkout, show a short hint:** "For a smoother checkout, open this page in Chrome or Safari: tap ⋯ and then Open in browser." Translate it, keep it small and dismissible, and never make it a wall that blocks the page. Menu labels differ between apps and versions, so describe the button generally. Tricks to force-open another browser are unreliable; don't depend on them.
- Keep the cart and form data on the server (or in the URL) where you can, so a user who switches to Chrome doesn't start again.

**Verify:** send the page link to yourself in Messenger or an Instagram DM, open it inside the app on a real Android phone and an iPhone, and go through sign up, login and checkout. Every step either works or shows the "open in browser" hint before it fails.

---

## 3. WhatsApp contact and share links

WhatsApp is the main channel in Egypt. Hand-built links often have the number in local format (`010…`, which opens no chat) or broken Arabic text.

```ts
// lib/whatsapp.ts
// phoneE164: '+201012345678' (stored format). wa.me wants digits only: country code, no '+', no leading 0.
export function whatsappLink(phoneE164: string, text?: string) {
  const digits = phoneE164.replace(/\D/g, '');            // '+201012345678' -> '201012345678'
  return `https://wa.me/${digits}` + (text ? `?text=${encodeURIComponent(text)}` : '');
}
// Share a page with no fixed recipient: `https://wa.me/?text=${encodeURIComponent(title + '\n' + url)}`
```

- **Always `encodeURIComponent` the whole text.** It encodes Arabic, spaces, new lines, `#`, `&` and `،` correctly. Building the query by hand cuts the message at the first `#` or `&`.
- Prefill text comes from the message files (translated), with variables (`t('whatsapp.orderQuestion', { orderNumber })`). Keep it short, and never put personal data the user didn't type into it.
- The button says what happens: "Chat with us on WhatsApp". It's a real `<a href target="_blank" rel="noopener noreferrer">`, has a WhatsApp icon plus text (not the icon alone), and shows the number in `<bdi>` (`<bdi>+20 10 1234 5678</bdi>`) for people who'd rather call.
- Keep the contact button in the same place on every page (WCAG 3.2.6 consistent help).
- **The link preview** (title, image) comes from the page's Open Graph tags, which `seo-engineer` owns. WhatsApp often shows no image for large images; a limit of about 300 KB is often reported but not documented, so keep the OG image small (JPEG or WebP) and check the preview on a real phone.

**Verify:** tap the button on an Android phone and an iPhone: the right chat opens with the Arabic text intact, including line breaks and `#`. Paste the page link into a WhatsApp chat and check the preview.
