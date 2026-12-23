// node build.mjs [--out manual.pdf] [--html-only]
// Renders the manual, reads each heading's page back from the PDF's named destinations, and renders again until the
// table of contents is stable (usually 2 passes). Then writes the PDF metadata and build-report.json (read by check.mjs).
import { writeFileSync, unlinkSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createKit, isDraft } from "./kit.mjs";
import { launch } from "./browser.mjs";
import { openPdf, destinationPages, setInfo } from "./pdf.mjs";

const root = new URL("./", import.meta.url);
const args = process.argv.slice(2);
const arg = (name, d) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : d; };
const config = (await import(`${new URL("doc.config.mjs", root).href}?${Date.now()}`)).default;
const out = arg("--out", config.output ?? "manual.pdf");
const outPath = isAbsolute(out) ? out : fileURLToPath(new URL(out, root));
const htmlUrl = new URL(process.env.DOC_HTML ?? "manual.html", root);
const lang = config.lang === "en" ? "en" : "ar";
const T = (v) => String(v && typeof v === "object" ? v[lang] ?? "" : v ?? "").replace(/<[^>]+>/g, "");

const modules = [];
for (const file of config.chapters ?? []) {
  try { modules.push((await import(`${new URL(file, root).href}?${Date.now()}`)).default); }
  catch (e) { console.error(`! cannot load ${file}: ${e.message}`); process.exit(1); }
}

function render(pages, known) {
  const k = createKit({ config, root, pages, known });
  const chapters = modules.map((m) => k.renderChapter(m)).join("\n");
  const front = [k.cover(), k.docControl(), k.toc()].join("\n"); // after the chapters: the TOC needs their entries
  writeFileSync(htmlUrl, k.page(front + "\n" + chapters));
  return k;
}

async function pdf(browser, path) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(htmlUrl.href, { waitUntil: "load" });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  try {
    // Headers and footers are CSS page margin boxes (style.css + kit.page), so the cover has none.
    await page.pdf({ path, format: "A4", printBackground: true, preferCSSPageSize: true, outline: true, tagged: true });
  } catch (e) {
    if (/EBUSY|EPERM|EACCES/.test(e.message)) { console.error(`! cannot write ${path}: close the PDF in your viewer and build again.`); process.exit(1); }
    throw e;
  }
  await page.close();
}

let k = render({}, { figs: {}, tabs: {} });
if (args.includes("--html-only")) { console.log("HTML:", fileURLToPath(htmlUrl)); process.exit(0); }
if (!isDraft(config) && (k.state.missing.length || k.state.tbd.length)) {
  // A final (approved) document is never produced with open items; nothing is written.
  console.log(`! status is "final" but ${k.state.missing.length} screenshot(s) are missing and ${k.state.tbd.length} item(s) are still to be confirmed:`);
  for (const x of [...k.state.missing.map((m) => `missing screenshot: ${m}`), ...k.state.tbd]) console.log(`  - ${x}`);
  console.log('Resolve them, or set status: "draft" to build a watermarked draft.');
  process.exit(2);
}
const browser = await launch();
let pages = null, numPages = 0, passes = 0, stable = false;
while (passes < 4) {
  passes += 1;
  await pdf(browser, outPath);
  const opened = await openPdf(outPath);
  if (!opened) break; // pdfjs-dist missing: one pass, no page numbers
  const found = await destinationPages(opened.doc);
  numPages = opened.doc.numPages;
  stable = pages !== null && k.state.toc.every((e) => found[e.id] === pages[e.id]);
  pages = found;
  if (stable) break;
  k = render(pages, { figs: k.state.figs, tabs: k.state.tabs });
}
await browser.close();

const draft = isDraft(config);
const metaOk = setInfo(outPath, {
  Title: T(config.title) + (config.subtitle ? ` — ${T(config.subtitle)}` : ""),
  Author: T(config.author || config.organization),
  Subject: T(config.subject || config.product || config.subtitle),
  Keywords: [config.docNumber, config.version && `v${config.version}`, draft ? "DRAFT" : "", ...[].concat(T(config.keywords) || [])].filter(Boolean).join(", "),
  Creator: "build.mjs (HTML to PDF with Chromium)",
});

const s = k.state;
const toc = s.toc.map((e) => ({ no: e.no, title: e.title, id: e.id, page: pages?.[e.id] ?? null }));
const warnings = [];
if (!pages) warnings.push("pdfjs-dist is not installed: the table of contents has no page numbers (npm install)");
if (pages && !stable) warnings.push("page numbers were still moving after 4 passes; check the table of contents");
const noPage = toc.filter((e) => !e.page).map((e) => e.no);
if (pages && noPage.length) warnings.push(`TOC entries without a page: ${noPage.join(", ")}`);
const lastRev = (config.revisions ?? []).at(-1);
if (lastRev && String(lastRev.version) !== String(config.version)) warnings.push(`the last revision row is ${lastRev.version} but version is ${config.version}`);
if (!metaOk) warnings.push("PDF metadata (author, subject) was not written: unexpected PDF structure");
if (s.unresolved.length) warnings.push(...s.unresolved);

writeFileSync(new URL("build-report.json", root), JSON.stringify({
  pdf: outPath, builtAt: new Date().toISOString(), pages: numPages, passes, status: draft ? "draft" : "final",
  version: config.version, toc, missing: s.missing, tbd: s.tbd, unresolved: s.unresolved, warnings,
}, null, 2));

console.log(`PDF: ${outPath}${numPages ? ` (${numPages} pages, ${passes} pass${passes > 1 ? "es" : ""})` : ""} — ${draft ? "DRAFT (watermarked)" : "final"}`);
if (s.missing.length) console.log(`! missing screenshots (${s.missing.length}): ${s.missing.join(", ")}`);
if (s.tbd.length) console.log(`! to be confirmed (${s.tbd.length}):\n  - ${s.tbd.join("\n  - ")}`);
for (const w of warnings) console.log(`! ${w}`);
if (!draft && s.unresolved.length) {
  // A final document with broken references is not kept: remove the PDF so it can't be sent by mistake.
  try { unlinkSync(outPath); } catch {}
  console.log("! status is \"final\" but the document has broken references or callouts (above). The PDF was not kept. Fix them, or set status: \"draft\".");
  process.exit(2);
}
