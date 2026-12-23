---
name: software-engineering-docs
description: Produces a complete, formal Software Engineering Document for any software project as a PDF in formal Arabic (RTL), English or both, fitted to that project. Covers process model, SRS, analysis and UML models, architecture, data and interface design, estimation (FP, COCOMO), schedule (CPM, PERT, Gantt), risk and earned value, quality, testing (V(G), coverage, Halstead), deployment, maintenance, reliability, security and a traceability matrix, with diagrams in the project's colours and computed numbers. ALWAYS use it when the user wants a graduation-project document, an SRS, SDD, test plan, project plan or a full SE document for a system, or a formal rewrite. Not for end-user manuals or handover guides (project-documentation), PRDs for a new idea (product-manager) or architecture advice (system-designer). Triggers include "SRS", "SDD", "software engineering document", "وثيقة هندسة البرمجيات", "توثيق مشروع التخرج", "تقرير المشروع", "SE document".
---

# Software Engineering Docs: the whole life cycle of one system, as a formal document

Asked for "the SE document" of a project, AI usually writes a generic textbook chapter list with the project's name pasted in: invented function-point counts and COCOMO numbers that don't add up, a Gantt chart that ignores the dependencies, UML that doesn't match the database, requirements no test ever checks, theory copied from a syllabus, and an Arabic PDF where every ID and formula runs backwards. A supervisor or client spots that in minutes.

This skill makes you produce what a software house or a strong graduation team hands in: **one formal, versioned PDF per language, built from a single model of the real project, where every count, estimate, date and metric is computed, every diagram is generated from that model, and every requirement traces to its design and its tests**. It rebuilds in one command when the project changes.

Five principles drive every decision:

1. **The project is the source of truth.** Actors, modules, requirements, tables, endpoints, screens, plan and risks come from the code, the schema and the project's own report, never from imagination. A fact you can't confirm is a `k.tbd(...)`, listed for the user. The final build refuses to finish while one is left.
2. **One model, computed numbers.** Everything lives in `data/model.mjs`. `data/compute.mjs` derives function points, COCOMO, CPM/PERT dates, earned value, V(G), Halstead, availability and coverage from it. Chapters read the results; nobody types a computed number. Every assumed input carries its basis and is marked as assumed or illustrative where it is printed.
3. **Fitted, not generic.** The chapter set, the diagrams, the conditional sections (AI, payments, mobile, personal data, multi-tenant) and the colours follow this project. A clinic system does not get a payment chapter; a store with Stripe does.
4. **Formal and bilingual.** Formal Modern Standard Arabic or formal technical English (IEEE "The system shall…"). Both editions have the same structure, figure for figure and table for table, and Arabic text keeps IDs, formulas and code left-to-right.
5. **Theory in your own words, then applied.** Each section explains the concept briefly and correctly, then applies it to this project with its own IDs, numbers and diagrams. Never reproduce a textbook's, a course handbook's or a syllabus's wording, and never copy a user-supplied syllabus into the document or the repository.

---

## Step 0: Pick the profile

| Profile | Chapters | When |
|---|---|---|
| **Full SE document** | all of 1–17 + appendices A, D (+ B, C when they apply) | Graduation projects, full project files, "the whole SE document" |
| **SRS** | 1, 3, 4, 7 (external interfaces), A, D | The user asks for requirements only (IEEE 29148 style) |
| **SDD** | 1, 4 (models), 5, 6, 7, D | Design document only |
| **Test plan** | 1, 11, 12, A, D | Test plan or test report |
| **Project-management pack** | 1, 2, 8, 9, 10, D | Plan, estimates, schedule and risk only |

The chapter catalogue, with what each chapter contains and the conditions that add or drop sections, is in [references/chapter-catalogue.md](references/chapter-catalogue.md). Read it before you propose the outline.

---

## Step 1: Read the project (read-only, in parallel)

**Detect before you ask.** Spend a few parallel tool calls on:

- **What it is and who uses it:** README, the project report or proposal (PDF/DOCX), `docs/`, landing page text, roles and guards in the code. These become `PROJECT`, `ACTORS` and `MODULES`.
- **Requirements:** routes and pages, controllers, validation rules, status machines, jobs and notifications. These give `FR` (with the file or report page as `src`), `UC` and `NFR` (from configs: rate limits, caching, backups, hosting).
- **Data:** migrations, Prisma/Drizzle/Eloquent models, SQL dumps → `TABLES` with columns, keys and FKs.
- **Interfaces:** route files and controllers → `API` (method, path, auth); navigation and page files → `SCREENS`.
- **Plan and team:** the report's timeline, the git history (first and last commit, contributors as roles), sprint boards if any → `ACTIVITIES`, `DEPS`, `OWNERS`, `SPRINTS`, `STORIES`.
- **Tests:** test files and their names → `TESTS`; a real, short function for `ASSUMPTIONS.codeSample`.
- **Colours:** run `node <skill>/scripts/palette.mjs <project-folder>`. It reads Tailwind, CSS variables, theme files, Flutter/Android colours and the manifest, and proposes `accent` and `accent2` darkened until white header text reaches 4.5:1.
- **What really exists (as built):** CI files, branches and reviews, lint and test configs, `.env.example`, staging, monitoring, backups, validation, ownership checks, rate limits, transactions, privacy pages → `PRACTICES`, `PROJECT.api`, `architecture.patterns`. Only what you can point to; everything else stays `null` and the document recommends it instead of claiming it.
- **Contradictions:** where the report says one thing and the code another (a technology, a count, a table), record it for Appendix B instead of picking silently.

Then write a one-screen **project profile** for yourself: what it is, users, modules, data size, special features (AI, payments, mobile, multi-tenant, realtime, personal data, public API), sources and gaps.

---

## Step 2: Ask what the project can't tell you

Ask **once**, in **one round**, **at most 4 questions**, in the user's language (multiple choice where the tool exists). Skip anything already known.

1. **Language:** Arabic · English · Both (two PDFs, same structure)
2. **Profile:** Full SE document · SRS · SDD · Test plan · Project-management pack
3. **Identity:** organisation or university and faculty, team members and roles as they spell their names, supervisors, who prepares / reviews / approves, the date. Or: leave the approval names blank to sign on paper
4. **Sources and syllabus:** is there a project report to reconcile with (Appendix B)? A course syllabus or handbook the document must cover (Appendix C)? Anything confidential to leave out?

Then **show the outline before writing**: the chapters you will include and the ones you drop with a one-line reason each, the conditional sections that will appear, the palette (two swatches with their hex values) and the cover modules. Wait for the user's OK or corrections.

---

## Step 3: Set up and fill the model

```
node <skill>/scripts/init.mjs docs/se-document --lang both     # or ar / en
cd docs/se-document && npm install
```

- `doc.config.mjs`: title, product, organisation, team, approvals, revisions, `accent`/`accent2` (the confirmed palette), `coverModules` / `coverLine`, the chapter list for the profile, `status: "draft"`.
- `data/model.mjs`: **replace the whole fictional sample** with the project. [references/project-model.md](references/project-model.md) says what each registry holds, where to find it in a code base, and the ID rules.
- `node data/compute.mjs`: prints the key results and warns about gaps (unknown predecessors, untested requirements, a flow graph that disagrees with the code). Fix the model until the warnings are understood. [references/calculations.md](references/calculations.md) explains every method, its conventions and what to say about assumed inputs.

---

## Step 4: Write the chapters

The template chapters already generate their tables and diagrams from the model and explain each concept. Your job is to **make every chapter about this project**:

- Read each chapter in the outline and rewrite its application paragraphs with the project's real story: why this process model, why this architecture, which risks matter, what the test results mean. Replace every `k.tbd`.
- **Say only what is built.** A sentence about the project's own tools, workflow or controls goes through `asBuilt(key, fact, recommendation)` / `has(key)` from `_lib.mjs`; a textbook explanation goes inside `theory()`; a recommendation inside `plan()`. The template does this already: keep it when you rewrite, and never add "tests run in the CI pipeline" or "members can export their data" in plain prose.
- Keep the concept paragraphs short, correct and in your own words. Delete sections that don't apply instead of leaving them empty.
- Add project-specific sections where the project needs them (an AI pipeline, a payment state machine, an offline sync design), with their own diagrams ([references/diagrams.md](references/diagrams.md)).
- Arabic and English are written together, sentence for sentence. Follow [references/bilingual-and-layout.md](references/bilingual-and-layout.md): every RTL rule there comes from a real defect.
- For a full document, split the chapters across parallel writers with [references/writer-brief.md](references/writer-brief.md); the shared files stay with you.

Build one chapter while writing:

```
DOC_LANG=ar DOC_ONLY=chapters/01-introduction.mjs,chapters/05-architecture-design.mjs node build.mjs --out out/t-ar.pdf
```

---

## Step 5: Build, review, deliver

```
node make.mjs        # numbers → every language → as-built claims check → page frame → bookmarks check → AR/EN parity
```

`make.mjs` ends with `NOT READY` when `claims.mjs` finds a practice named as built that `PRACTICES` says is absent: fix the sentence (or, if the project does have it, record the evidence), never the check. Then work through [references/review-checklist.md](references/review-checklist.md): build reports clean, claims and parity OK, contact sheets of every page in both languages, bidi checked by text extraction (not by eye), numbers in the text equal to numbers.json, cross-references, assumptions marked, an independent audit against the syllabus when there is one, and the privacy check. Switch `status` to `"final"` only after that review and the user's OK; the final build refuses any `k.tbd`, broken reference or missing item.

Deliver the PDFs with a short summary in the user's language: page counts, what the document covers, every assumption the user should confirm (rates, team availability, illustrative metrics), names to check spelling of, and source contradictions found.

---

## Hard rules

- **Never invent** a requirement, table, endpoint, metric or result. Unknown → `k.tbd` in draft, a question to the user before final.
- **Never claim a practice the project lacks.** CI, staging, reviews, automated tests, rate limits, backups, privacy rights: fact only with evidence in `PRACTICES`, otherwise a recommendation.
- **Never type a computed number or a chapter number** into a chapter: read `N`, use `chap()`.
- **Mark every assumed or illustrative value** where it is printed (basis column, note or "(assumed)").
- **No personal names** for actors; team names only in document control and where the user supplied roles.
- **No syllabus or textbook text** copied into the document, the template or any repository. Coverage of a syllabus is shown by mapping topics to sections (Appendix C), in your own words.
- **Both editions match**: same headings, figures and tables; `parity.mjs` must pass.
- **Ask before** sharing the PDF anywhere outside the user's machine.

## Files

| Path | What |
|---|---|
| `scripts/init.mjs` | Creates a document project, or updates the engine of an existing one |
| `scripts/kit.mjs`, `build.mjs`, `check.mjs`, `pdf.mjs`, `fonts.mjs`, `browser.mjs` | The document engine (shared with project-documentation) |
| `scripts/diag.mjs` | Napkin-style diagrams: graph, flow, cards, mind, layers, gantt, heat, seq, line, formula, tiles; palette follows `accent` |
| `scripts/make.mjs`, `frame.mjs`, `parity.mjs`, `verify.mjs` | Full build, page border, AR/EN structure check, bookmarks and metadata check |
| `scripts/sheet.mjs`, `findpage.mjs` | Contact sheets and page renders for review; find the page of a text |
| `scripts/palette.mjs` | Brand colours from the project, contrast-checked |
| `assets/template/` | Config, style, cover art, `data/model.mjs` (fictional sample), `data/compute.mjs`, chapters 01–17 and appendices A–D |
| `references/` | Chapter catalogue, project model, calculations, diagrams, bilingual layout, review checklist, writer brief |
