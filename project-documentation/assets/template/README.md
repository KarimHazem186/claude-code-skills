# System manual — sources

This folder builds the manual PDF from source files.

| Command | What it does |
|---|---|
| `npm install` | Installs the tools the build needs (local to this folder) |
| `node shoot/<file>.mjs` | Re-takes the screenshots of one chapter (the app must be running with demo data) |
| `node shot.mjs --save-login <role>` | For sign-in with a one-time code: sign in by hand once; the scripts reuse the session |
| `node shot.mjs --forget-logins` | Deletes the saved sign-in sessions (do this when the screenshots are done) |
| `node build.mjs` | Builds `manual.pdf` (repeats until the table of contents page numbers are stable) |
| `node check.mjs` | Checks the PDF: blank pages, missing screenshots, items still marked “to be confirmed”, TOC page numbers, metadata |
| `node check.mjs --page 5` | Saves a picture of page 5 of the PDF, in `check/` |
| `node check.mjs --text 5` | Prints the text of page 5 (to confirm it is searchable) |
| `node check.mjs --look 3.2` | Saves a picture of section 3.2 as printed (from the HTML), in `check/` |

- Document identity, status (draft or final), version, approvals, revision history, distribution and chapter order: `doc.config.mjs`.
- Chapter text: `chapters/`. Screenshots: `shots/` (made by `shoot/`).
- Screenshot logins read credentials from environment variables (`DOCS_USER`, `DOCS_PASS`, `DOCS_USER_<ROLE>`, `DOCS_PASS_<ROLE>`). No password is stored here. A saved session in `shoot/.auth/` is a credential: it is git-ignored and should be deleted after use.
- After a system update: re-shoot the changed screens, add a row to `revisions`, raise `version`, set `status: "draft"` until it is approved again, rebuild.
