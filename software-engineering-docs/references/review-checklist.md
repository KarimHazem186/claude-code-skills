# Review checklist (before `status: "final"`)

Run `node make.mjs`, then go through every item. Fix, rebuild, repeat. Report what you checked to the user.

## Build

- [ ] `build-report-<lang>.json` for each language: `warnings`, `unresolved`, `tbd`, `missing` all empty (the final build refuses otherwise).
- [ ] `parity.mjs`: same headings in the same order, same figure and table counts in both languages.
- [ ] `claims.mjs` (run by `make.mjs`): no practice named as built that `PRACTICES` records as absent. Also read `node claims.mjs <lang> --all` once: every practice stated as fact has real evidence in the code.
- [ ] `verify.mjs` before and after the frame: same page count, bookmarks (outline) and named destinations present, title and author set.
- [ ] `node data/compute.mjs` prints no warnings, or each remaining warning is explained in the document.

## Pages

- [ ] Contact sheets of every page in both languages (`node sheet.mjs out/<pdf> check/<lang>`), read sheet by sheet: no half-empty pages from a large figure, no caption alone at a page end, no table running off the page, no clipped diagram text, the frame on every page.
- [ ] Full-size look at the cover, the document-control page, the contents, and one page of each figure type.
- [ ] Arabic bidi checked by text extraction on IDs, formulas, ranges and mixed titles (`findpage.mjs`, pdfjs), not only by eye.

## Content

- [ ] Every number in the prose equals `numbers.json` (grep the chapters for digits typed by hand; computed values must come from `N`).
- [ ] Every cross-reference is generated (`chap()`, `k.ref.*`): grep for "Chapter \d", "الفصل \d", "Table \d", "الجدول \d" typed into strings.
- [ ] Every assumed or illustrative value is marked where it is printed (EV, defects, MTTF/MTTR, growth, cost per person-month, LOC per FP, GSC and driver ratings, PERT three-point estimates).
- [ ] Every Must requirement has a use case, a design element and a test (Appendix A); gaps are stated as findings.
- [ ] Conditional sections match the project (no payment section without payments; AI risks when there is AI).
- [ ] Patterns, API conventions, environments and screens are as built: no MVC/Repository/DTO, `?page`, 429, error format or staging unless the code has it; planned screens and environments say so.
- [ ] Source contradictions are in Appendix B with page numbers of the source as printed on the page.
- [ ] Facts that came from the report and facts that came from the code agree, or the difference is in Appendix B.

## Syllabus (when the user gave one)

- [ ] Appendix C maps every syllabus topic to the section that covers it; no topic resolves to nothing.
- [ ] An **independent audit**: give a subagent the syllabus and the built PDF text (not your mapping) and ask which topics are missing or only named without being applied. Add what it finds, then re-check the map.
- [ ] No syllabus or textbook wording copied into the document.

## Privacy and release

- [ ] No secrets, internal URLs, IPs or customer data in examples or screenshots.
- [ ] Team names spelled as the user gave them; transliterations listed for the user to confirm.
- [ ] Nothing from a private project goes into a public repository or the skill's template.
- [ ] Delete temporary HTML, test PDFs and check folders before handing over.
