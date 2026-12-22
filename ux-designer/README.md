# ux-designer

A Claude skill that makes Claude build and review screens the way a careful UI/UX designer would: for real people, in every language, on every screen size.

AI-built screens usually work in one language, on one laptop, with valid input typed by the developer. Real users type Arabic digits into a phone field, open the page on a 360px phone, use a keyboard or screen reader, hit a rate limit, upload a 12 MB iPhone photo, or press delete by mistake. This skill makes Claude design for them.

## What it covers

| Area | Examples of what it checks and fixes |
|---|---|
| **1. Screens and flows** | Useful empty, no-results and error states; error messages that say what to do; confirmation (or undo) for delete; never losing what the user typed (unsaved-changes guard, draft autosave); optimistic updates that roll back; "someone else changed this" on a 409; email/phone change screens; Facebook/Instagram in-app browsers; WhatsApp links |
| **2. Forms and validation** | One zod schema shared by the browser and the server; limits that match the database; Arabic digits (٠١٢) normalized; errors next to the field; the right input type and autocomplete |
| **3. Translation and RTL** | No hardcoded text; `lang`/`dir`; logical CSS (`ms-`/`me-` not `ml-`/`mr-`); Arabic plurals (6 forms); numbers, money and dates with `Intl`; mirrored arrows; Arabic fonts; Arabic search normalization; Arabic PDF invoices and print stylesheets |
| **4. Accessibility** | Real buttons and links, alt text, visible focus, contrast, 24px+ touch targets, no zoom blocking, announced errors (WCAG 2.2 AA) |
| **5. Responsive** | Checked at 360, 390, 768, 1024, 1280 and 1920 px in both directions; tables on phones; `dvh`; safe areas; the mobile keyboard |
| **6. Uploads and rate limits** | Limits shown before upload, progress, a clear reason for each rejected file, iPhone HEIC; 429 shown as "try again in 45 seconds" with a countdown; 401/403/413/offline messages |
| **7. Consistency** | Uses the project's design system and tokens; one voice and the same words everywhere |

It works with the other skills instead of repeating them: the **server-side** checks (validation, upload limits, rate limits) belong to `security-engineer`, and loading skeletons and image storage belong to `speed-engineer`. This skill owns what the user sees, and makes sure the server side exists.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Build** | "Add a profile page", "make a checkout form" | Builds with the 7 areas applied, checks every screen size |
| **Review** | "Review the UI/UX", "check accessibility before launch", "راجع التصميم" | Read-only report with a table and fix order, then asks what to fix first |
| **Fix** | "Users say the upload fails silently", "the page is broken on mobile" | Reproduces, fixes the cause, checks the same pattern elsewhere |
| **Localize** | "Add Arabic", "make the app RTL", "الموقع يبقى عربي" | Sets up translation and RTL properly, then checks every screen in both directions |

## The questions it asks first

One round, at most 4, each with options (plus "Other" for anything else). It skips what it can detect from the code:

- **Languages:** Arabic only · English only · Arabic + English · more languages
- **Screens:** phone first · desktop first · both equally · every size (all the browser DevTools sizes)
- **Design system** (if none found): Tailwind + shadcn/ui · a component library (MUI, Mantine, Ant Design, Chakra) · keep the current CSS · pick for me
- **Goal** (if unclear): review the whole app · build a feature · fix a screen · translate the app. Through "Other": accessibility check, before-launch check, redesign, mobile pass
- When useful: audience (general public, staff, older users), digits in Arabic (123 or ١٢٣), dark mode

The answers can be saved in `CLAUDE.md` as a `## UX profile` so nobody asks again.

## The checking script

[`scripts/ux-lint.mjs`](scripts/ux-lint.mjs) is read-only and needs only Node (no packages):

```powershell
node "$HOME\.claude\skills\ux-designer\scripts\ux-lint.mjs" .
```

It finds:
- images without `alt`
- fields without a label (or with only a placeholder)
- clickable `div`s, and widget roles (`role="button"`, `link`, `tab`, `menuitem`, `checkbox`...) without `tabIndex` and a key handler (React or Vue); containers like `dialog` or `menu` are not flagged
- submit buttons disabled until the form is valid
- removed focus outlines
- blocked zoom
- raw error text shown to users
- `type="number"` on phone fields
- `count === 1 ?` plurals
- `100vh`
- native `alert`/`confirm`
- hand-formatted money

In translated apps it also finds:
- hardcoded text
- keys missing from a language file
- empty translations
- Arabic plurals without all their forms

In RTL apps it finds `ml-`/`left`/`text-left` classes and CSS.

It finds patterns, not experience problems. Claude still reads the flows.

## Tests

[`evals/`](evals/) has 6 cases with 37 checks:
- a phone field with Arabic digits
- adding Arabic and RTL to a cart page
- a login rate-limit message
- a new page on an existing design system
- a UX review before launch
- an iPhone upload that fails silently

Each case ran with and without the skill and was graded blind:

| | With skill | Without |
|---|---|---|
| Checks passed | **37 / 37** | 33 / 37 |

Claude is already good at these tasks without the skill. The skill makes it consistent. With it, Claude:
- uses the same validation schema in the browser and on the server
- shows the upload limits before the user picks a file
- gives the exact screen sizes to check
- stops after a review and asks what to fix first
- picks the digits for Arabic numbers explicitly

In every case, the server-side checks were kept and never loosened.

## Files

```
ux-designer/
├── SKILL.md                       the rules, questions, modes and self-check
├── references/
│   ├── forms-inputs.md            shared schema, normalizing input, rules per input type, uploads, SMS code autofill (WebOTP), dates, date ranges and searchable dropdowns, keeping input after React 19 form actions, unsaved-changes guard and drafts, 429, 409 and other errors, optimistic updates
│   ├── i18n-rtl.md                library per framework, message files, plurals, Intl, RTL, Arabic fonts and search, gender-neutral copy, hydration and time zones, font/image/template licenses, global-error page, Arabic PDFs (Puppeteer), Arabic download file names and printing
│   ├── a11y-responsive.md         WCAG 2.2 AA numbers, WCAG 2.2 items AI misses (drag, redundant entry, consistent help, lang, captions), keyboard and focus (row menu opening a dialog, focus after SPA navigation), screen sizes, dark mode, how to verify
│   └── account-and-links.md       changing email or phone (screens and messages), Facebook/Instagram in-app browsers, WhatsApp links
└── scripts/
    └── ux-lint.mjs                read-only pattern checker
```

(`evals/` holds the test cases.)

## Install

Run these from the folder that *contains* the `ux-designer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\ux-designer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
