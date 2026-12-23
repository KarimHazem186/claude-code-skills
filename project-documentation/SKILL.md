---
name: project-documentation
description: Produces formal, company-standard documentation for a finished software system as a polished PDF, the kind a software house hands to a client at project close — a user manual by role with real annotated screenshots, an administrator guide, a technical handover and a quick-start sheet, in formal Arabic (RTL), English, or both, with cover, document-control page, contents with page numbers, numbered chapters, figures, procedures, headers and footers. ALWAYS use it when a project is finished or delivered and the user wants documentation, a user guide, a manual, a handover file, training material or a PDF that explains the system, or wants a guide rewritten more formally or updated after changes. Not for an SRS, SDD or SE document (software-engineering-docs), code comments, API reference, developer READMEs or marketing pages. Triggers include "user manual", "handover", "دليل المستخدم", "توثيق", "دكيومنتيشن", "ملف تسليم", "شرح السيستم", "دليل تدريب".
---

# Project Documentation: a formal manual a client can sign off on

When a project ends, AI usually writes a long Markdown file: no cover, no version or approval page, no screenshots (or screenshots of fake screens), chatty or colloquial wording, invented features, button names that don't match the screen, and a PDF printed from the browser with broken Arabic and no page numbers. A client can't hand that to staff, and it can't be filed as a project deliverable.

This skill makes you produce what a professional software company delivers: **a formal, versioned PDF built from source files, with real screenshots of the real system, and every label and rule checked against the code**, which can be rebuilt in one command when the system changes.

Four principles drive every decision:

1. **The system is the source of truth.** Every screen, button label, field, rule and role comes from the code and the running app (menus, routes, i18n message files, permissions, validation, status flows), never from memory or assumption. Anything you can't confirm is marked `[[TBD: …]]` and listed for the user. The build refuses to finish quietly while one is left.
2. **Formal and consistent.** One register (formal Modern Standard Arabic or formal technical English), one term per concept, UI labels exactly as shown on screen, numbered chapters, figures and tables, and a document-control page. The tone is that of a company document, not a chat message.
3. **Show, then tell.** Each task is a procedure: purpose, who performs it, prerequisites, numbered steps, expected result, plus a screenshot whose numbered callouts match the step numbers.
4. **Rebuildable.** Content lives in small source files, screenshots come from scripts, and `node build.mjs` produces the PDF. When the UI changes, re-run the shot scripts, rebuild and add a revision row. Nobody re-edits a Word file by hand.

---

## Step 0: Pick the documents

| Document | Reader | When |
|---|---|---|
| **User Manual** | Staff who use the system daily, by role | Always, for any system with users |
| **Administrator Guide** | The person managing users, roles, settings, master data and backups from the UI | When there is an admin or settings area (it can be a part of the User Manual for small systems) |
| **Technical Handover** | The client's IT team or the next developer | When the client receives the code or runs the servers |
| **Quick Start Guide** | New staff on day one (2–6 pages) | Optional, on request or for large teams |
| **Training Guide** | Trainees in a session, with exercises on demo data | On request, when the client runs training |
| **Acceptance and Handover Certificate** | The client's signatories at project close | When the contract needs a signed acceptance (UAT results and open items) |
| **Release Notes** | Everyone, after an update | When updating an existing manual |

The outlines for each document are in [references/document-types.md](references/document-types.md). Read the outline before writing the chapters. A small project may need only the User Manual with an administration chapter. Say which documents you recommend and why in one line.

---

## Step 1: Map the system (read-only)

Spend a few tool calls in parallel. **Detect before you ask.**

- **What it is:** README, `docs/`, decision logs, `CLAUDE.md`, package names, and any business notes in the repo.
- **Modules and screens:** the navigation or menu config, the route tree (`app/`, `pages/`, router files), and page titles.
- **Exact UI wording:** the i18n message files (`messages/*.json`, `locales/`, `*.po`). This is where button, field and status names come from. Use them verbatim. Without i18n files, take the labels from the running screen, not from component or variable names. A label built at run time (`"Delete {name}"`) is written as the user sees it, with an example value.
- **Roles and permissions:** role enums, permission matrices and route guards. These drive "who performs this" and the roles appendix.
- **Rules worth explaining:** validation schemas (required fields, limits), status machines (draft → approved → closed), approvals, calculations users see (totals, balances), and notifications.
- **What is switched on:** feature flags, plan or tenant settings and env switches. A screen behind a flag that is off at the client is left out, or marked as optional with the setting that turns it on.
- **Running it:** how to start the app locally or on a test server, demo or seed data, and test accounts (where they live, **never their values**).
- **Existing docs:** an old guide or training notes. Reuse its structure and screenshots scripts if they exist, and keep its revision history.

From that, write a one-screen **module inventory** for yourself: module → screens → main tasks → roles. This becomes the outline.

---

## Step 2: Ask what the code can't tell you

Ask **once**, in **one round**, **max 4 questions** (use the multiple-choice question tool if available, otherwise a short numbered list), in the user's language. Skip what you already know.

1. **Language:** Formal Arabic · Formal English · Both (two separate PDFs) · Arabic with English terms in brackets
2. **Documents:** User Manual only · User Manual + Administrator Guide · Full handover set (+ Technical Handover) · Help me choose
3. **Document identity:** the client or company name on the cover, the logo file, the document number, and who appears as prepared, reviewed and approved by. Options: I'll give the details · Use the project's name and logo from the repo · Leave the approval fields blank to be signed on paper
4. **Screenshots from:** The app running locally with demo data (recommended) · A test/staging server · No screenshots (text only)

If the user doesn't answer, assume: **the language of the app's default locale, User Manual with an administration chapter, the project name and logo from the repo, blank approval fields, screenshots from a local run with demo data**. State this in one line and continue.

Then **show the outline** and get a quick OK before writing a long document. Changing an outline is cheap; rewriting 60 pages is not. The outline (15–30 lines) lists each chapter with **its tasks as procedures and who performs each** ("3.2 Confirming an appointment: Receptionist"), not just topics, and ends with **one sample procedure written in full** (purpose, performer, prerequisites, numbered one-action steps with the exact labels, expected result) so the user approves the shape as well as the contents.

---

## Step 3: Set up the documentation project

The engine is in this skill's `scripts/` folder. Copy it into the project (default `docs/manual/`, or `docs/manual-en/` for a second language):

```bash
node <skill-dir>/scripts/init.mjs docs/manual --lang ar      # or --lang en
cd docs/manual && npm install                                 # playwright-core, pdfjs-dist, @napi-rs/canvas (local to this folder)
node fonts.mjs http://localhost:3000                          # optional: use the app's own font (app must be running)
node build.mjs                                                # builds the sample → manual.pdf
```

`init.mjs` creates:

```
docs/manual/
├── doc.config.mjs      # title, organization, version, classification, approvals, revisions, chapter order, accent colour
├── chapters/           # one .mjs file per chapter (formal text + figures + procedures)
├── shoot/              # screenshot scripts (one per chapter) + login.mjs
├── shots/              # the screenshots (.jpg) + callout positions (.json), produced by shoot/
├── assets/             # logo
├── kit.mjs  build.mjs  check.mjs  pdf.mjs  shot.mjs  browser.mjs  fonts.mjs  style.css
└── README.md           # how to rebuild
```

Needs Node 18+. The browser comes from Google Chrome or Microsoft Edge if installed (or `CHROME_PATH`). Otherwise run `npx playwright-core install chromium`. Use a recent Chromium (131 or later): the running header and footer are CSS page margin boxes, which is also what keeps them off the cover. `init.mjs` refuses a folder that isn't empty; run again on an existing manual, it replaces only the engine files (add `--style` for `style.css`) and never touches the chapters, shots or config. Fill `doc.config.mjs` from Step 2 and delete the sample chapters you don't need.

**Status:** keep `status: "draft"` (a DRAFT watermark on every page, shown on the cover and document-control page) until the client approves. `status: "final"` refuses to build while a screenshot is missing, a `[[TBD]]` is open or a reference is broken.

Keep the manual's own `node_modules/` out of git (`init.mjs` writes a `.gitignore`). Ask before committing the PDF itself, because PDFs with screenshots are large.

---

## Step 4: Take the screenshots

Write one script per chapter in `shoot/` with the `shot()` helper. Details, the callout rules and a full example are in [references/screenshots.md](references/screenshots.md). Read it before the first script. The essentials:

- **Demo or test data only, never production personal data.** Run against a local or test copy. Before every capture `shot()` blanks emails and phone or ID numbers (spaced, dashed, `+20` and Arabic-Indic digits too) and anything in `config.mask`. Names, addresses and avatars can't be found by a pattern: list their selectors in `config.maskSelectors`. Hide chat widgets, cookie banners and toasts with `config.hide`.
- **Credentials from environment variables** (`DOCS_USER`, `DOCS_PASS`, or `DOCS_USER_ADMIN`/`DOCS_PASS_ADMIN` per role). Never write a password into any file, script, screenshot or chat message. With an OTP, SSO or a CAPTCHA, the user signs in once with `node shot.mjs --save-login <role>`. The saved session is a credential: it stays in `shoot/.auth/` (git-ignored) and is deleted with `node shot.mjs --forget-logins` when the shots are done.
- **Read-only by default:** open screens and dialogs, fill forms for the picture, but don't submit unless the database is a disposable test copy.
- **One look:** the same viewport (1280×800 at 1.5× for desktop, 390×844 at 2× for phone), light theme, the app's language, and the same demo records across chapters so the story is consistent.
- **Callouts match steps:** mark the elements with numbers in the order the procedure uses them. The figure's legend and the procedure's steps share those numbers.
- **Crop to what matters:** a dialog, a form or a table, not the whole screen, unless the chapter is about the layout.

Run `node shoot/03-sales.mjs` (and so on). Each shot writes `shots/<name>.jpg` and `shots/<name>.json` (the callout boxes) and warns about a mark it couldn't find, a mark outside the crop or a shot of the sign-in page. Read every warning, then look at every image before using it.

---

## Step 5: Write the chapters

Each chapter file exports its metadata and a `body(k)` function that uses the kit. The kit numbers sections, figures and tables, and fills the table of contents, so never type numbers by hand:

```js
export default {
  title: { ar: "إدارة أوامر البيع", en: "Managing Sales Orders" },
  summary: { ar: "يشرح هذا الفصل إنشاء أمر البيع واعتماده ومتابعة تحصيله.", en: "This chapter explains how to create, approve and track a sales order." },
  audience: { ar: "مندوب المبيعات، مدير المبيعات", en: "Sales representative, Sales manager" },
  body: (k) => [
    k.section({ ar: "إنشاء أمر بيع", en: "Creating a sales order" }),
    k.p(k.t({ ar: `يُستخدم ${k.ui("بيع جديد")} لتسجيل اتفاق البيع مع العميل.`, en: `Use ${k.ui("New sale")} to record a sale agreed with a customer.` })),
    k.procedure({
      prerequisites: [k.t({ ar: "أن يكون العميل مسجلًا في النظام.", en: "The customer is registered in the system." })],
      steps: [ /* step 1 … step n, matching the figure's callouts */ ],
      result: k.t({ ar: "يظهر الأمر بالحالة «بانتظار الاعتماد».", en: "The order appears with the status “Pending approval”." }),
    }),
    k.figure("sales-new", { caption: k.t({ ar: "شاشة إنشاء أمر بيع", en: "The New Sale screen" }), callouts: [[1, "…"], [2, "…"]] }),
  ],
};
```

The full kit (sections, procedures, figures, tables, field tables, messages and troubleshooting tables, checklists, signature blocks, notes and cautions, roles matrix, glossary, menu paths, UI labels) is listed at the top of `kit.mjs`. The writing rules are in [references/writing-style.md](references/writing-style.md). **Read them before writing any text**, because the formal register is the main thing that separates this from an ordinary AI write-up. The short version:

- **Formal register only.** Arabic: clear Modern Standard Arabic (فصحى معاصرة مبسطة), no colloquial words. English: plain formal technical English. In both: no emojis, no exclamation marks, no jokes, no marketing adjectives.
- **Procedures use the imperative** (اضغط، اختر، أدخل / Select, Enter, Choose). Descriptions use the present tense (تعرض الشاشة… / The screen shows…).
- **UI labels exactly as on screen**, wrapped in `k.ui()`, which shows «…» in Arabic and bold in English. Menu paths go through `k.path("السيارات", "إذن بيع سيارة")`.
- **One term per concept** across the whole document. Define terms in the glossary appendix.
- **Every figure and table is referenced in the text** ("كما يوضح الشكل 3-2" / "as shown in Figure 3-2"). Use `k.ref.figure("sales-new")` for the number (a link in the PDF; a wrong name is reported). In Arabic, wrap times, ranges and codes in `k.ltr()` so they don't flip.
- **Messages exactly as shown:** error and confirmation messages from the i18n files go in `k.messages()` with their cause and what to do.
- **Explain rules, not code.** "لا يمكن اعتماد الأمر قبل تحصيل المقدم" is right. Table names, API routes and enum values are wrong in a user manual (they belong in the Technical Handover).
- **Unknown facts** become `[[TBD: what is unknown]]`, never a guess.

---

## Step 6: Build and check

```bash
node build.mjs                      # renders until the TOC page numbers are stable → manual.pdf, manual.html, build-report.json
node check.mjs                      # metadata, bookmarks, blank pages, missing screenshots, [[TBD]], broken references, TOC pages vs PDF
node check.mjs --text 12            # the text of page 12 as a reader would copy or search it
node check.mjs --page 1 --page 3    # draws real PDF pages → check/page-1.png …, so you can look at them
node check.mjs --look 3.2           # section 3.2 from the HTML in print mode (when page drawing is unavailable)
```

Before you call it done, **look at it**: the cover, the document-control page, the table of contents, and every page with a figure. Draw them with `--page`, then read the PNGs. Fix overflowing tables, figures split across pages, orphan headings, wrong callout positions and, in Arabic, numbers that came out reversed. `build.mjs` prints the page count, missing figures, unresolved TBDs and broken references. Don't ignore them. If the PDF is open in a viewer, close it before rebuilding (Windows locks the file).

---

## Step 7: Deliver

- Send the PDF and give a short summary: the documents produced, the page count, the chapters, what was verified, and the open `[[TBD]]` items for the user to answer. It stays a DRAFT until the user confirms the approval; then fill the approval rows, set `status: "final"` and rebuild.
- For an update, add a row to `revisions` in `doc.config.mjs` (version, date, author, what changed), bump the version, re-shoot only the changed screens and rebuild.
- Offer the second language or the next document (for example, the Technical Handover) as a follow-up. Don't produce it unasked.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns formal documentation of a finished system: choosing the documents, user manuals by role, administrator guides, technical handover documents, quick-start sheets and release notes, the screenshots and callouts in them, the formal Arabic or English wording, and the PDF build and its checks. It documents what the system already does and never changes the app to make a page or a screenshot look better; developer READMEs, code comments and API reference generated from code stay with the project's own tooling, and legal pages (privacy policy, terms) with `privacy-legal`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; the Expo/React Native app, builds, store release, push notifications, deep links and offline behavior to `mobile-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; the selling logic of a store (catalog and variants, cart, server-side totals, stock and reservations, coupons, shipping fees and couriers, order states, cash on delivery, returns, VAT and invoice snapshots, product import) to `store-engineer`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never put secrets in the documents:** no passwords, API keys, tokens, connection strings or `.env` values, not even in the Technical Handover (name the variable and where it is kept, never its value).
- **Never use real personal data** in screenshots or examples (customers, phones, national IDs, salaries, bank accounts). Use demo data. Mask what you can't avoid, and look at every screenshot before it goes in.
- **Never document a feature you haven't confirmed** in the code or the running app, and never document what is behind a disabled feature flag as available.
- **Don't change the application** to make a screenshot look better. If the UI has a bug you notice, list it for the user separately.
- **Don't publish or send the documents to anyone but the user.** Sharing with the client is the user's decision.
- **Run screenshot scripts only against local or test environments**, unless the user explicitly allows read-only shots of production with non-personal screens.
- **A saved sign-in session is a credential.** Never copy `shoot/.auth/` into the documents, a commit or a message, and delete it with `--forget-logins` when the screenshots are done.
- **Never mark a document final yourself.** `status: "final"` and the approval names and dates come from the user.
- **Stay inside the request.** Produce the documents and the language that were asked for. The next document, the second language or a training deck go in a short "next steps" line, not into the files. Bugs or missing labels you notice in the app are listed for the user, not fixed.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead. The commands the user runs in their own `docs/manual/` folder (`node build.mjs`, `node check.mjs`) are fine.
- Explain each step to the user in one plain line, in their language. Code and commands stay in English.

---

## Self-check before you say "done"

- [ ] The document set and language match Step 2, and the outline was shown before writing
- [ ] Cover, document-control page (version, date, classification, status, prepared, reviewed and approved by), revision history and TOC with page numbers are present. It is a DRAFT unless the user confirmed the approval
- [ ] `node check.mjs` shows the title, author and language in the PDF metadata, and bookmarks for every chapter
- [ ] Every chapter has a summary and audience. Every task is a procedure with prerequisites, numbered steps and an expected result
- [ ] UI labels match the i18n files verbatim. One term per concept. A glossary and a roles appendix exist when there are roles or domain terms
- [ ] Formal register throughout (no colloquialisms, emojis, exclamations or marketing words), checked against the writing style rules
- [ ] Every figure is real, from the current UI, numbered, captioned, referenced in the text, with callouts matching the steps. You looked at every screenshot: no personal data, secrets or stray toasts are visible
- [ ] `node check.mjs` is clean (no missing figures, no blank pages, no TOC entry without a page), and open `[[TBD]]`s are listed to the user
- [ ] You looked at the cover, the TOC and a procedure page as rendered
- [ ] Saved sign-in sessions are deleted (`node shot.mjs --forget-logins`)
- [ ] The sources (chapters, shoot scripts, config) are kept, so the next update is a rebuild, not a rewrite
