// node findpage.mjs <pdf> "text" ["text" …] — first page that contains each text (Latin runs are the most reliable:
// Arabic is stored in shaped forms). Use it to find the page of a figure or table before rendering it.
import { readFileSync } from "node:fs";
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const [file, ...needles] = process.argv.slice(2);
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
const hits = {};
for (let n = 1; n <= doc.numPages && Object.keys(hits).length < needles.length; n++) {
  const t = (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(" ").replace(/\s+/g, " ");
  for (const s of needles) if (!hits[s] && t.includes(s)) hits[s] = n;
}
console.log(hits);
