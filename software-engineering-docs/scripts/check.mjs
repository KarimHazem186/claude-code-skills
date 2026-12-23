// node check.mjs [manual.pdf]          → pages, size, metadata, outline, draft or final, near-blank pages,
//                                        [[TBD]] and missing screenshots left, TOC page numbers checked against the PDF
// node check.mjs --page 1 --page 5     → draws real PDF pages → check/page-<n>.png (pdfjs-dist + @napi-rs/canvas)
// node check.mjs --text 5              → prints the text of page 5 as a reader would search it
// node check.mjs --look 3.2 [--look 4] [--look أ] [--look cover|control|toc]
//                                      → that section / chapter / appendix from manual.html in print mode → check/<n>.png
//                                        (a fallback when page drawing is unavailable; page breaks are not shown)
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";
import { openPdf, destinationPages, pageText } from "./pdf.mjs";

const root = new URL("./", import.meta.url);
const args = process.argv.slice(2);
const many = (flag) => args.flatMap((a, i) => (a === flag ? [args[i + 1]] : []));
const looks = many("--look"), pageNos = many("--page").map(Number), textNos = many("--text").map(Number);
const config = (await import(new URL("doc.config.mjs", root).href)).default;
const checkDir = () => { const d = fileURLToPath(new URL("check/", root)); mkdirSync(d, { recursive: true }); return d; };

if (looks.length) {
  const html = new URL("manual.html", root);
  if (!existsSync(html)) { console.log("! manual.html not found: run node build.mjs first"); process.exit(1); }
  const dir = checkDir();
  const b = await launch();
  // A4 width (210 mm) minus the 16 mm side margins in style.css → 178 mm ≈ 673 px of text width at 96 dpi.
  const p = await (await b.newContext({ viewport: { width: 673, height: 1123 }, deviceScaleFactor: 1.4 })).newPage();
  await p.emulateMedia({ media: "print" });
  await p.goto(html.href, { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready);
  for (const id of looks) {
    const sel = { cover: ".cover", toc: ".toc", control: ".control" }[id] ?? `[data-no="${id}"]`;
    const el = p.locator(sel).first();
    if (!(await el.count())) { console.log(`! ${id}: not found (use a section number like 3.2, a chapter number, or cover / control / toc)`); continue; }
    const y = await el.evaluate((e) => e.getBoundingClientRect().top + scrollY);
    const file = `${dir}${id.replace(/[^\w.-]/g, "_")}.png`;
    await p.screenshot({ path: file, fullPage: true, clip: { x: 0, y: Math.max(0, y - 20), width: 673, height: 980 } });
    console.log("look:", file);
  }
  await b.close();
  process.exit(0);
}

const pdfPath = (args[0] && !args[0].startsWith("--") ? args[0] : null) ?? fileURLToPath(new URL(config.output ?? "manual.pdf", root));
if (!existsSync(pdfPath)) { console.log(`! ${pdfPath} not found: run node build.mjs first`); process.exit(1); }
const opened = await openPdf(pdfPath);
if (!opened) { console.log("! pdfjs-dist is not installed here: run npm install"); process.exit(1); }
const { lib, doc } = opened;

if (textNos.length) {
  for (const n of textNos) console.log(`--- page ${n}\n${n >= 1 && n <= doc.numPages ? await pageText(doc, n) : "(out of range)"}`);
  process.exit(0);
}

if (pageNos.length) {
  let canvas;
  try { canvas = await import("@napi-rs/canvas"); } catch { console.log("! @napi-rs/canvas is not installed (npm install), or use --look"); process.exit(1); }
  const dir = checkDir();
  for (const n of pageNos) {
    if (!(n >= 1 && n <= doc.numPages)) { console.log(`! page ${n}: out of range (1–${doc.numPages})`); continue; }
    const pg = await doc.getPage(n); const vp = pg.getViewport({ scale: 1.6 });
    const cv = canvas.createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
    await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp, canvas: cv }).promise;
    const file = `${dir}page-${n}.png`; writeFileSync(file, await cv.encode("png")); console.log("page:", file);
  }
  process.exit(0);
}

const problems = [], notes = [];
let images = 0;
for (let i = 1; i <= doc.numPages; i++) {
  const pg = await doc.getPage(i);
  const all = await pageText(doc, i);
  const text = (await pageText(doc, i, { bodyOnly: true })).replace(/\s+/g, "");
  const ops = await pg.getOperatorList();
  const imgs = ops.fnArray.filter((f) => f === lib.OPS.paintImageXObject || f === lib.OPS.paintJpegXObject).length;
  images += imgs;
  if (i > 1 && text.length < 30 && imgs === 0) problems.push(`page ${i} is nearly blank`);
  if (/TBD/.test(all)) problems.push(`page ${i} has a [[TBD]] item`);
  if (/MISSING/.test(all)) problems.push(`page ${i} has a missing screenshot`);
}

// Metadata, bookmarks, tags.
const { info } = await doc.getMetadata();
const outline = await doc.getOutline();
const count = (o) => (o ?? []).reduce((n, x) => n + 1 + count(x.items), 0);
const mark = await doc.getMarkInfo().catch(() => null);
const mb = statSync(pdfPath).size / 1048576;
notes.push(`title: ${info.Title || "—"} | author: ${info.Author || "—"} | subject: ${info.Subject || "—"} | language: ${info.Language || "—"}`);
notes.push(`bookmarks: ${count(outline)} | tagged: ${mark?.Marked ? "yes" : "no"} | size: ${mb.toFixed(1)} MB`);
if (!info.Author) problems.push("no Author in the PDF metadata (set author or organization in doc.config.mjs and rebuild)");
if (mb > 25) problems.push(`the PDF is ${mb.toFixed(0)} MB: crop screenshots to the task, or lower the JPEG quality in shot.mjs`);

// TOC page numbers against where the headings really are.
const reportUrl = new URL("build-report.json", root);
let draft = null;
if (existsSync(reportUrl)) {
  const r = JSON.parse(readFileSync(reportUrl, "utf8"));
  draft = r.status === "draft";
  if (statSync(pdfPath).mtimeMs + 5000 < Date.parse(r.builtAt)) notes.push("build-report.json is newer than this PDF");
  const real = await destinationPages(doc);
  const wrong = r.toc.filter((e) => e.page !== real[e.id]).map((e) => `${e.no} (TOC ${e.page ?? "—"}, actual ${real[e.id] ?? "—"})`);
  if (wrong.length) problems.push(`TOC page numbers that don't match the PDF: ${wrong.join(", ")}`);
  for (const u of r.unresolved ?? []) problems.push(u);
} else notes.push("no build-report.json: TOC page numbers not verified (run node build.mjs)");

console.log(`${pdfPath}: ${doc.numPages} pages, ${images} images${draft === null ? "" : draft ? ", DRAFT (watermarked)" : ", final"}`);
for (const n of notes) console.log(`  ${n}`);
console.log(problems.length ? `! ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}` : "OK: no blank pages, no missing screenshots, no [[TBD]] left, TOC pages match");
process.exit(problems.length ? 2 : 0);
