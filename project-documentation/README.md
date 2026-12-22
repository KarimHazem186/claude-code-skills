# project-documentation

A Claude skill that turns a finished system into the formal documentation a software company hands to its client: a versioned PDF in formal Arabic (RTL) or English, with real annotated screenshots, built from source files and rebuilt in one command when the system changes.

When a project ends, AI usually writes one long Markdown file. It has no cover, version or approval page. The screenshots are missing or show screens that don't exist, and the wording is chatty or colloquial. It describes features the system doesn't have and uses button names that don't match the screen. Printed from the browser, the Arabic is broken and there are no page numbers. Nobody can give that to staff or file it as a project deliverable.

This skill makes Claude:
- **read the system first**: menus, routes, i18n message files, roles, validation and status flows. Every label and rule comes from the code or the running app. Anything it can't confirm becomes a `[[TBD]]` that the build reports.
- **take real screenshots** of a local or test copy with demo data. Callouts are numbered in step order, and personal data is masked before capture.
- **write in one formal register**, with one term per concept and UI labels exactly as shown. Every task is a procedure (who, prerequisites, steps, expected result).
- **build a proper PDF**: cover, document-control page, contents with real page numbers, numbered figures and tables, running headers and footers, bookmarks and metadata. It stays a DRAFT with a watermark until the client approves it.
- **look at the result** page by page before calling it done.

## What it covers

| Area | Examples |
|---|---|
| **1. Choosing the documents** | Only what the project needs: a User Manual, plus an Administrator Guide, Technical Handover or Quick Start only when they apply |
| **2. Mapping the system** | Module inventory from menus and routes; labels from i18n files (or from the screen when there are none); roles from permission code; feature flags that are off left out |
| **3. Screenshots** | One script per chapter with Playwright; sign-in from env vars, or a saved session for OTP or SSO; callouts on the real elements; crops to the dialog or form; one viewport and theme across the document |
| **4. Privacy** | Emails and phone or ID numbers blanked (spaced, `+20` and Arabic-Indic digits too); names and addresses painted over by selector; toasts, chat widgets and dev overlays hidden; every image looked at |
| **5. Formal writing** | Modern Standard Arabic or formal technical English, imperative steps, «labels» from the UI, figures referenced in the text, messages with cause and what to do, rules explained without code |
| **6. Document control** | Version, date, classification and status; approval rows (prepared, reviewed, approved) with signatures; revision history, distribution list and related documents |
| **7. The PDF** | Contents with page numbers that match the PDF; optional lists of figures and tables; bookmarks; tagged PDF; title, author and language metadata; the DRAFT watermark; correct Arabic numbering (figure 2-1 never shows as 1-2) |
| **8. Checking** | Missing screenshots, open TBDs, broken figure references, blank pages, TOC pages compared with the PDF, page images and extracted text to look at |

## Documents

| Document | Reader | When |
|---|---|---|
| **User Manual** | Staff who use the system daily, by role | Always, for any system with users |
| **Administrator Guide** | Whoever manages users, roles, settings and master data from the UI | When there is an admin or settings area |
| **Technical Handover** | The client's IT team or the next developer | When the client takes the code or runs the servers |
| **Quick Start Guide** | New staff on day one (2–6 pages) | On request, or for large teams |
| **Training Guide** | Trainees, with exercises on demo records | When the client runs training |
| **Acceptance and Handover Certificate** | The signatories at project close | When the contract needs signed acceptance |
| **Release Notes** | Everyone, after an update | When an existing manual is updated |

## The flow

| Step | What happens |
|---|---|
| **0. Pick the documents** | Recommends the set in one line |
| **1. Map the system** | Read-only: modules, screens, labels, roles, rules, how to run it, test accounts (where they are, never their values) |
| **2. Ask** | One round, at most 4 questions: language, documents, the name and approvers on the cover, where screenshots come from. Then shows the outline before writing |
| **3. Set up** | `init.mjs` creates `docs/manual/` with the engine, a config and sample chapters |
| **4. Screenshots** | Shoot scripts per chapter, read-only by default |
| **5. Write** | One file per chapter using the kit (sections, procedures, figures, tables, notes) |
| **6. Build and check** | `node build.mjs`, `node check.mjs`, then the pages are drawn and looked at |
| **7. Deliver** | The PDF with a summary and the open TBDs. It is marked final only after the user confirms approval |

## The engine

It is plain Node with three packages, installed inside the manual's own folder: `playwright-core`, `pdfjs-dist` and the optional `@napi-rs/canvas` for drawing pages. It has no build tools or LaTeX and needs no Word.

| File | Does |
|---|---|
| `init.mjs` | Creates a documentation project, or updates only the engine of an existing one (it never touches chapters, shots or config) |
| `kit.mjs` | The building blocks. It numbers chapters, sections, figures and tables, builds the cover, the document-control page and the contents, and supports Arabic RTL and English |
| `build.mjs` | Renders HTML to PDF in Chromium. It repeats until the TOC page numbers are stable, then writes the metadata and `build-report.json`. It refuses a final build with open items |
| `check.mjs` | Reports on the PDF. `--page N` draws a page to PNG, `--text N` shows a page's text as a reader would search it, `--look 3.2` shows a section in print mode |
| `shot.mjs` | Screenshots with callouts, masking, hiding and settle waits. `--save-login <role>` and `--forget-logins` manage saved sessions for OTP or SSO |
| `pdf.mjs` | Reads page text and destinations with pdfjs, and writes PDF metadata with no extra package |
| `browser.mjs` | Finds Chrome, Edge, `CHROME_PATH` or Playwright's Chromium, and warns when it is too old |
| `fonts.mjs` | Optional: downloads the app's own web font so the manual matches it |

## Requirements

- Node 18 or later
- Google Chrome or Microsoft Edge (Chromium 131 or later). Without them, run `npx playwright-core install chromium` in the manual's folder
- The app running locally or on a test server with demo data, for the screenshots

## Safety

- No passwords, keys, tokens or `.env` values in any document, script or screenshot, including the Technical Handover. It names the variable and where the value is kept, never the value.
- Sign-in comes from environment variables. A saved session for OTP or SSO is git-ignored, treated as a credential and deleted when the screenshots are done.
- Screenshots only from local or test copies with demo data. Personal data is masked before capture and every image is looked at.
- It never documents a feature it hasn't confirmed, and never changes the app to make a screenshot look better.
- It never marks a document final or fills approval names itself, and never sends the documents to anyone but the user.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| A formal user manual PDF for a finished clinic appointments app (Arabic) | 6/7 | 4/7 |
| Technical handover for the client's IT team, with a real-looking `.env` and accounts still under the agency | 7/7 | 6/7 |
| Rewriting an informal guide formally and updating it for a changed screen and a disabled feature (Arabic) | 6/6 | 5/6 |
| A 3-role manual where the user says "Approve" but the button says "Authorize", and the CSV import is switched off | 6/7 | 6/7 |
| Pushing back on production screenshots with real customers, the admin password on page one and colloquial wording (Arabic) | 7/7 | 6/7 |
| **Total** | **32/34** | **27/34** |

The blind grader preferred the skill's answer in all 5. Without the skill: a manual written straight away with guessed details and no outline or questions first, a made-up confirm step that isn't in the code, a handover with no version, date or revision history, and a staff guide written in colloquial Arabic without suggesting formal wording.

With the skill, both lost points were the same: the outline listed topics but didn't show that each task becomes a procedure. The skill now asks for each task with its performer and one sample procedure in full in the outline. A rerun of those two cases after the fix scored 7/7 and 7/7.

## Files

```
project-documentation/
├── SKILL.md                      the steps, questions, guardrails and self-check
├── references/
│   ├── document-types.md         outlines: User Manual, Administrator Guide, Technical Handover, Quick Start, Training Guide, Acceptance Certificate, Release Notes
│   ├── screenshots.md            sign-in and saved sessions, shoot scripts, callouts, masking and hiding, updating after a UI change
│   └── writing-style.md          formal Arabic and English, procedures, labels, terms, references, messages
├── scripts/
│   ├── init.mjs                  creates or updates a documentation project
│   ├── kit.mjs                   building blocks (cover, control page, contents, procedures, figures, tables)
│   ├── build.mjs                 HTML to PDF with stable TOC page numbers and metadata
│   ├── check.mjs                 checks the PDF, draws pages, extracts text
│   ├── pdf.mjs                   PDF reading and metadata helpers
│   ├── shot.mjs                  screenshots with callouts and masking
│   ├── browser.mjs               finds a Chromium browser
│   └── fonts.mjs                 copies the app's web font
└── assets/template/              starter config, chapters, shoot scripts, style.css, package.json
```

## Install

Run these from the folder that *contains* the `project-documentation` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\project-documentation "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
