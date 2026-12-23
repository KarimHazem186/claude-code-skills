# Software engineering document — sources

This folder builds the Software Engineering Document PDFs (one per language) from source files.

| Command | What it does |
|---|---|
| `npm install` | Installs the build tools, local to this folder |
| `node data/compute.mjs` | Recomputes every number (function points, COCOMO, CPM/PERT dates, earned value, V(G), Halstead, availability, coverage) from `data/model.mjs` into `data/numbers.json` |
| `node make.mjs` | Full build: numbers, then every language in `doc.config.mjs`, page frame, bookmark check, Arabic/English parity check |
| `node make.mjs ar` | Full build of one language |
| `DOC_LANG=ar DOC_ONLY=chapters/03-requirements.mjs node build.mjs --out out/t.pdf` | Quick build of some chapters while writing |
| `node sheet.mjs out/<file>.pdf check/ar` | Contact sheets of every page (16 per image) for review |
| `node sheet.mjs out/<file>.pdf --pages 12,30 check/p` | Full-size images of chosen pages |
| `node findpage.mjs out/<file>.pdf "FR-03"` | The page where a text appears |
| `node palette.mjs <project-folder>` | Proposes brand colours from the project's theme files |

- **The project model**: `data/model.mjs`. Every requirement, table, endpoint, activity, risk and test lives there once. Chapters read it; nobody copies a number into a chapter.
- **Identity, palette, approvals, revisions and chapter list**: `doc.config.mjs`.
- **Chapter text**: `chapters/`. Shared helpers: `chapters/_lib.mjs`. Diagrams: `diag.mjs`.
- **Output**: `out/`. Build reports: `build-report-<lang>.json`.
- **After a change in the project**: update the model, rerun `node make.mjs`, add a row to `revisions`, raise `version`, and set `status: "draft"` until it is approved again.
