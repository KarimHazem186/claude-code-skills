// node parity.mjs ar en — the language editions must have the same structure: same headings in the same order,
// same figure and table counts. Run by make.mjs after a multi-language build.
import { readFileSync } from "node:fs";
const [a, b] = process.argv.slice(2);
if (!a || !b) { console.log("usage: node parity.mjs <lang1> <lang2>"); process.exit(1); }
const rep = (l) => JSON.parse(readFileSync(`build-report-${l}.json`, "utf8"));
const html = (l) => readFileSync(`se-${l}.html`, "utf8");
const count = (h, re) => (h.match(re) ?? []).length;
const A = rep(a), B = rep(b), ha = html(a), hb = html(b);
const norm = (no) => String(no).replace(/^[A-Zأبجدهوزحطيكلمن]+(?=[.\-]|$)/, "X"); // appendix letters differ by language
const problems = [];
if (A.toc.length !== B.toc.length) problems.push(`headings: ${a} ${A.toc.length}, ${b} ${B.toc.length}`);
A.toc.forEach((e, i) => { const f = B.toc[i]; if (f && norm(e.no) !== norm(f.no)) problems.push(`heading ${i + 1}: ${a} "${e.no}" vs ${b} "${f.no}"`); });
const figs = [count(ha, /<figure/g), count(hb, /<figure/g)], tabs = [count(ha, /class="tbl /g), count(hb, /class="tbl /g)];
if (figs[0] !== figs[1]) problems.push(`figures: ${a} ${figs[0]}, ${b} ${figs[1]}`);
if (tabs[0] !== tabs[1]) problems.push(`tables: ${a} ${tabs[0]}, ${b} ${tabs[1]}`);
for (const [l, r] of [[a, A], [b, B]]) for (const key of ["unresolved", "missing", "warnings"]) if ((r[key] ?? []).length) problems.push(`${l} ${key}: ${r[key].length}`);
// Open items (tbd) are allowed in a draft — the final build refuses them — but both languages must have the same ones.
if ((A.tbd ?? []).length !== (B.tbd ?? []).length) problems.push(`open items differ: ${a} ${(A.tbd ?? []).length}, ${b} ${(B.tbd ?? []).length}`);
else if ((A.tbd ?? []).length) console.log(`open items (tbd) in both languages: ${A.tbd.length} — fine for a draft, refused by the final build`);
console.log(`parity ${a}/${b}: ${A.pages}/${B.pages} pages, ${A.toc.length} headings, ${figs[0]} figures, ${tabs[0]} tables`);
if (problems.length) { console.log("PARITY PROBLEMS:\n- " + problems.slice(0, 40).join("\n- ")); process.exitCode = 1; } else console.log("parity: OK");
