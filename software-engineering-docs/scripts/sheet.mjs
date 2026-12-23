// node sheet.mjs <pdf> [outDir=check/sheets] [perSheet=16] — contact sheets of every page (4 columns), for a fast visual
// review: empty half pages, orphaned captions, clipped diagrams, wrong direction. Then open single pages with:
// node sheet.mjs <pdf> --pages 12,57 [outDir] — full-size PNGs of chosen pages (Read them to check bidi and text).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const args = process.argv.slice(2);
const file = args[0]; if (!file) { console.log("usage: node sheet.mjs <pdf> [outDir] [perSheet] | --pages 3,14 [outDir]"); process.exit(1); }
const pi = args.indexOf("--pages");
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
const render = async (n, scale) => { const pg = await doc.getPage(n); const vp = pg.getViewport({ scale }); const cv = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height)); await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise; return cv; };
if (pi >= 0) {
  const out = args[pi + 2] ?? "check/pages"; mkdirSync(out, { recursive: true });
  for (const n of args[pi + 1].split(",").map(Number)) writeFileSync(`${out}/p${n}.png`, (await render(n, 1.0)).toBuffer("image/png"));
  console.log(`pages written to ${out}`);
} else {
  const out = args[1] ?? "check/sheets", per = Number(args[2] ?? 16), cols = 4; mkdirSync(out, { recursive: true });
  for (let s = 0; s * per < doc.numPages; s++) {
    const tiles = [];
    for (let n = s * per + 1; n <= Math.min(doc.numPages, (s + 1) * per); n++) tiles.push([n, await render(n, 0.42)]);
    const w = tiles[0][1].width, h = tiles[0][1].height, rows = Math.ceil(tiles.length / cols);
    const sheet = createCanvas(cols * (w + 8) + 8, rows * (h + 24) + 8); const c = sheet.getContext("2d");
    c.fillStyle = "#888"; c.fillRect(0, 0, sheet.width, sheet.height);
    tiles.forEach(([n, cv], i) => { const x = 8 + (i % cols) * (w + 8), y = 8 + Math.floor(i / cols) * (h + 24); c.drawImage(cv, x, y + 16); c.fillStyle = "#fff"; c.font = "bold 14px sans-serif"; c.fillText(String(n), x, y + 12); });
    writeFileSync(`${out}/s${String(s + 1).padStart(2, "0")}.png`, sheet.toBuffer("image/png"));
  }
  console.log(`${Math.ceil(doc.numPages / per)} sheets in ${out} (${doc.numPages} pages)`);
}
