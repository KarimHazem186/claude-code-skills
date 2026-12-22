# Screenshots: real screens, numbered callouts, no personal data

## Contents
1. Before the first shot
2. Writing a shoot script
3. Callouts
4. What makes a good documentation screenshot
5. Privacy checklist
6. Updating after a UI change

---

## 1. Before the first shot

- **Run the app against demo or test data**, never the production database. If the project has seed or demo scripts, use them. Otherwise create a small, realistic, consistent set (2–3 customers, a few records per module), named obviously as samples (for example «عميل تجريبي 1» or "Sample Customer").
- **Accounts:** one demo account per role that needs screenshots. The user sets the credentials as environment variables before running (`DOCS_USER`, `DOCS_PASS`, `DOCS_USER_ADMIN`, …). Never ask for them in chat, and never write them into a file or a command you print.
- **Sign-in:** `shoot/login.mjs` finds the password field, the user field next to it (by label, placeholder or type) and the submit button (Arabic or English wording) on `config.loginPath`, and checks that the page really moved on; on failure it prints the message the app showed. If the app's sign-in differs, adapt `findLoginFields` or use a login API call (`ctx.request.post("/api/auth/login", { data: { … } })`).
- **OTP, SSO, CAPTCHA:** don't automate them. The user runs `node shot.mjs --save-login admin`, signs in by hand in the window that opens, and the session is saved in `shoot/.auth/admin.json` (git-ignored); `start({ role: "admin" })` then uses it. The file is a credential: delete it with `node shot.mjs --forget-logins` when the screenshots are done.
- **Set `appUrl`** in `doc.config.mjs` (`start()` stops with a clear message when the app isn't running), and `timezone`, `colorScheme` and the language to match the document.
- **Anything else the app needs before a shot** (a language cookie, a theme in localStorage, a dismissed tour): `config.beforeShoot = async (ctx) => …`, which runs on every new browser context. Example: `ctx.addCookies([{ name: "lang", value: "en", url: "http://localhost:3000" }])`.

## 2. Writing a shoot script

One script per chapter, named like the chapter (`shoot/04-sales.mjs`). Each one is **read-only by default**: it opens screens and dialogs and may fill a form for the picture, but it does not submit unless the database is a disposable test copy.

```js
import { start, open, shot } from "../shot.mjs";

const { browser, page } = await start({ role: "sales" });            // logs in with DOCS_USER_SALES / DOCS_PASS_SALES
await open(page, "/sales/new");                                      // goes there and waits for data, fonts and images

// Fill the form with demo values so the screenshot shows a realistic state (no submit).
await page.getByLabel("العميل").click();
await page.getByRole("option", { name: "عميل تجريبي 1" }).click();
await page.getByLabel("سعر البيع").fill("750000");

const form = page.locator("form").first();
await shot(page, "sales-new", {
  area: form,                     // crop to the form (+ margin); "full" = whole page; omit = viewport
  marks: [                        // numbers in the order the procedure's steps use them
    { at: page.getByLabel("العميل"), n: 1 },
    { at: page.getByLabel("سعر البيع"), n: 2 },
    { at: page.getByRole("button", { name: "حفظ" }), n: 3 },
  ],
});

// A phone view, when the chapter covers phone use:
const phone = await start({ role: "sales", phone: true });
await open(phone.page, "/");
await shot(phone.page, "home-phone");                                 // use size: "phone" in k.figure
await phone.browser.close();

await browser.close();
```

Find elements the way a user sees them: `getByRole(…, { name })`, `getByLabel`, `getByText`. They follow the visible labels, and so does the manual. Run with `node shoot/04-sales.mjs`. Each shot prints its size and callout count, and warns when a callout element wasn't found, matched more than one element, is hidden or lies outside the crop, and when the page is still the sign-in page. A shot of the sign-in page itself uses `start({ login: false })`.

## 3. Callouts

- Number callouts **in the order of the procedure's steps**: step 3 says «اضغط على زر «حفظ»», so the Save button is callout 3. The figure legend (`callouts` in `k.figure`) repeats the same numbers with the element names.
- **3–7 callouts per figure.** More means the figure should be split or cropped.
- Mark the element itself (the field, the button), not its container.
- The number sits on the top corner of the box at the end of the reading direction (top-left in Arabic, top-right in English). When it covers something important, set `corner: "start"` on that mark.
- A callout that is only explained, not clicked (a total, a status badge), still gets a number and a legend line.

## 4. What makes a good documentation screenshot

- **Crop to the task:** the dialog, the form or the table. Use the whole screen only for orientation figures (the main screen, the menu).
- **Realistic state:** fields filled with demo values, lists with a few rows, not empty screens (unless the figure is about the empty state).
- **One look across the document:** the same viewport and scale (`start()` fixes 1280×800 @1.5 desktop, 390×844 @2 phone), light theme, the document's language, the same demo records from chapter to chapter.
- **No transient noise:** `shot()` stops animations and hides the caret, scrollbars, framework dev overlays (Next.js, Vite, webpack, Astro), progress bars and common toast libraries. Add the app's own chat widgets, cookie banners and toasts to `config.hide`.
- **Sizes in the document:** `full` for wide screens, `wide` (86%) for forms, `half` for small dialogs and sign-in, `phone` for phone views.

## 5. Privacy checklist

`shot()` blanks, in text, input values, placeholders and tooltips: email addresses; numbers of 10 or more digits, also with spaces or dashes, a leading `+` or Arabic-Indic digits (phones, national IDs, account numbers; dates, times and amounts are left alone); and every regex in `config.mask`. Names, addresses, avatars and photos can't be matched by a pattern: put their selectors in `config.maskSelectors` and they are painted over as grey boxes (inside the page, so a dialog on top still covers them). Still:

- [ ] Only demo data is visible. No real names, phones, IDs, salaries, bank accounts or addresses.
- [ ] No credentials, tokens, API keys or internal URLs with secrets.
- [ ] No other user's private information (notifications, inboxes) in the frame.
- [ ] Open the `.jpg` and look at it before using it in a chapter.

## 6. Updating after a UI change

1. Run the shoot script of each chapter whose screens changed.
2. Check the callout warnings (an element renamed or moved shows "callout N not found").
3. Update the procedure text if labels or steps changed (labels from the message files again).
4. Add a revision row, raise the version, rebuild, run `check.mjs`.
