// node frame.mjs <pdf> — draws the thin double page border on every page (8 mm inside the paper edge).
// Chromium clips position:fixed elements to the page content area, so the frame is added to the finished PDF instead.
// Colours follow doc.config: frame (outer line) or a soft shade of accent; the inner line is lighter still.
// Bookmarks, links and metadata survive (checked with verify.mjs before and after).
import { readFileSync, writeFileSync } from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import { hexRgb, mix } from "./diag.mjs";

const file = process.argv[2];
if (!file) { console.log("usage: node frame.mjs <pdf>"); process.exit(1); }
const config = (await import(`${new URL("doc.config.mjs", import.meta.url).href}?${Date.now()}`)).default;
if (config.frame === false) { console.log("frame: off (doc.config frame: false)"); process.exit(0); }
const outer = typeof config.frame === "string" ? config.frame : mix(config.accent ?? "#1f3a68", "#ffffff", 0.35);
const inner = mix(outer, "#ffffff", 0.55);
const c = (h) => { const [r, g, b] = hexRgb(h); return rgb(r / 255, g / 255, b / 255); };
const doc = await PDFDocument.load(readFileSync(file), { updateMetadata: false });
const mm = 72 / 25.4;
for (const p of doc.getPages()) {
  const { width: W, height: H } = p.getSize();
  const o = 8 * mm, i = 9.1 * mm;
  p.drawRectangle({ x: o, y: o, width: W - 2 * o, height: H - 2 * o, borderColor: c(outer), borderWidth: 0.8 });
  p.drawRectangle({ x: i, y: i, width: W - 2 * i, height: H - 2 * i, borderColor: c(inner), borderWidth: 0.35 });
}
writeFileSync(file, await doc.save({ updateFieldAppearances: false }));
console.log(`frame: ${doc.getPageCount()} pages`);
