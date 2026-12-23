# software-engineering-docs

A Claude skill that writes the complete Software Engineering Document of a real project, from requirements to maintenance, as a formal PDF in Arabic (RTL), English or both. It is fitted to that project: its users, its modules, its data, its plan and its brand colours. The PDF rebuilds in one command when the project changes.

Asked for "the SE document", AI usually writes a textbook chapter list with the project's name pasted in. The function points and COCOMO numbers are invented and don't add up. The Gantt chart ignores dependencies, the UML doesn't match the database, and no test checks any requirement. In Arabic, every ID and formula runs backwards.

This skill makes Claude:
- **read the project first**: code, schema, routes, roles, tests and the team's own report. It builds one **project model** from them and records every contradiction between the report and the code.
- **show the outline before writing**: the chapters this project needs, the ones it drops and why, the conditional sections (AI, payments, mobile, personal data) and the palette taken from the project's theme.
- **compute every number from the model**:
  - function points from the tables and endpoints
  - COCOMO basic, intermediate and reuse
  - CPM with dates and floats, PERT probabilities and earned value
  - V(G) checked two ways, Halstead, availability conventions and traceability coverage

  Assumed inputs are marked where they are printed.
- **say only what is built**: CI, staging, reviews, automated tests, backups, rate limits, privacy rights and API conventions are stated as fact only when the project has them (recorded with evidence in the model). Everything else is written as a recommendation, and a claims check fails the build on any false claim.
- **draw diagrams from the model** in the project's colours: context and DFD, use cases, class and ER, sequence, component and deployment, network, Gantt, risk heat map, flow graph.
- **write formally in both languages** with the same structure, keeping IDs and formulas left-to-right in Arabic.
- **check the result**: build reports, the as-built claims check, AR/EN parity, contact sheets of every page, bidi by text extraction, an independent audit against a syllabus when there is one.

## Profiles

| Profile | For |
|---|---|
| Full SE document | Graduation projects and complete project files (17 chapters + appendices) |
| SRS | Requirements only |
| SDD | Design only |
| Test plan | Testing only |
| Project-management pack | Process, estimates, schedule and risk |

## The flow

1. Read the project and run `palette.mjs` on it.
2. Ask one round of questions: language, profile, identity and approvals, sources and syllabus.
3. Show the outline and palette, and wait for the user's OK.
4. Run `init.mjs`, fill `data/model.mjs` and run `data/compute.mjs`.
5. Write the chapters (in parallel for a full document) and build them one by one.
6. Run `make.mjs`: all languages, page frame, verification and parity. Then go through the review checklist.
7. Set the status to final after the user approves it, and deliver.

## Install

Copy the `software-engineering-docs` folder into `~/.claude/skills/` (or a project's `.claude/skills/`). Each document project needs Node.js 18+ and a Chromium-based browser; `npm install` in the document folder adds playwright-core, pdfjs-dist, pdf-lib and @napi-rs/canvas.

## Related skills

- **project-documentation**: user manuals, admin guides and technical handovers with real screenshots. The engine is shared.
- **product-manager**: PRDs and MVP scope for a new idea.
- **system-designer**: architecture decisions.
