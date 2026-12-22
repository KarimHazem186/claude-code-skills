// PDF helpers shared by build.mjs and check.mjs (pdfjs-dist for reading; no dependency for writing metadata).
import { readFileSync, appendFileSync } from "node:fs";

export async function pdfjs() {
  try { return await import("pdfjs-dist/legacy/build/pdf.mjs"); } catch { return null; }
}

export async function openPdf(path) {
  const lib = await pdfjs();
  if (!lib) return null;
  const doc = await lib.getDocument({ data: new Uint8Array(readFileSync(path)), verbosity: 0 }).promise;
  return { lib, doc };
}

/** Page (1-based) of every named destination. Chromium writes one for each element id that a link points to. */
export async function destinationPages(doc) {
  const dests = await doc.getDestinations();
  const pages = {};
  for (const [name, d] of Object.entries(dests)) {
    try { pages[name] = (await doc.getPageIndex(d[0])) + 1; } catch { /* a destination to a missing page */ }
  }
  return pages;
}

/**
 * Page text, line by line, as a reader would search it. pdfjs returns Chromium's Arabic as single glyphs in visual
 * order and in presentation forms; this folds them back to letters (NFKC), orders each line right to left when it
 * has Arabic, and turns embedded left-to-right runs (numbers, Latin words) back around.
 * Rotated text (the DRAFT watermark) is left out. bodyOnly also drops the running header and footer (text in the
 * top and bottom 17 mm of the page).
 */
export async function pageText(doc, n, { bodyOnly = false } = {}) {
  const page = await doc.getPage(n);
  const h = page.view[3], edge = 48; // 17 mm in points: the page margins are 18–20 mm
  const items = (await page.getTextContent()).items
    .filter((x) => x.str && Math.abs(x.transform[1]) < 0.01) // rotated text is the DRAFT watermark
    .filter((x) => !bodyOnly || (x.transform[5] > edge && x.transform[5] < h - edge));
  const lines = [];
  for (const it of items) {
    const y = it.transform[5];
    let line = lines.find((l) => Math.abs(l.y - y) < 3);
    if (!line) lines.push((line = { y, items: [] }));
    line.items.push(it);
  }
  const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/, LATIN = /[A-Za-z0-9]/;
  const MIRROR = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "«": "»", "»": "«", "<": ">", ">": "<" };
  return lines.sort((a, b) => b.y - a.y).map((l) => {
    const rtl = l.items.some((x) => ARABIC.test(x.str));
    const its = l.items.sort((a, b) => (rtl ? b.transform[4] - a.transform[4] : a.transform[4] - b.transform[4])).map((x) => x.str);
    if (!rtl) return its.join("").normalize("NFKC");
    // Right-to-left line: put each left-to-right run (items without Arabic, from the first to the last Latin/digit
    // item) back in reading order, and un-mirror brackets and quotes in the Arabic parts.
    const out = [];
    for (let i = 0; i < its.length;) {
      if (!ARABIC.test(its[i]) && LATIN.test(its[i])) {
        let j = i, last = i;
        while (j < its.length && !ARABIC.test(its[j])) { if (LATIN.test(its[j])) last = j; j++; }
        out.push(its.slice(i, last + 1).reverse().join("")); i = last + 1;
      } else { out.push([...its[i]].map((c) => MIRROR[c] ?? c).join("")); i++; }
    }
    return out.join("").normalize("NFKC");
  }).join("\n");
}

const pdfString = (s) => {
  const v = String(s ?? "");
  if (/^[\x20-\x7e]*$/.test(v)) return `(${v.replace(/[\\()]/g, "\\$&")})`;
  let hex = "FEFF";
  for (let i = 0; i < v.length; i++) hex += v.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
};
const pdfDate = (d = new Date()) => `D:${d.toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z`;

/**
 * Sets Title, Author, Subject, Keywords and Creator by appending an incremental update (a new Info object and
 * trailer). Nothing before it is rewritten, so the outline, tags, links and named destinations stay as Chromium made them.
 * Returns false (and leaves the file alone) if the PDF uses a cross-reference stream this simple writer doesn't handle.
 */
export function setInfo(path, info) {
  const buf = readFileSync(path);
  const text = buf.toString("latin1");
  const sx = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text.slice(-1024));
  const tr = [...text.matchAll(/trailer\s*<<([\s\S]*?)>>\s*startxref/g)].pop();
  if (!sx || !tr) return false;
  const size = Number(/\/Size\s+(\d+)/.exec(tr[1])?.[1]);
  const rootRef = /\/Root\s+(\d+\s+\d+\s+R)/.exec(tr[1])?.[1];
  const id = /\/ID\s*(\[[^\]]*\])/.exec(tr[1])?.[1];
  if (!size || !rootRef) return false;
  const fields = Object.entries({ ...info, CreationDate: pdfDate(), ModDate: pdfDate() })
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `/${k} ${pdfString(v)}`).join(" ");
  const lead = buf[buf.length - 1] === 0x0a ? "" : "\n";
  const objOffset = buf.length + Buffer.byteLength(lead, "latin1");
  const obj = `${size} 0 obj\n<< ${fields} >>\nendobj\n`;
  const xrefOffset = objOffset + Buffer.byteLength(obj, "latin1");
  const xref = `xref\n${size} 1\n${String(objOffset).padStart(10, "0")} 00000 n \n`;
  const trailer = `trailer\n<< /Size ${size + 1} /Root ${rootRef} /Info ${size} 0 R /Prev ${sx[1]}${id ? ` /ID ${id}` : ""} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  appendFileSync(path, Buffer.from(lead + obj + xref + trailer, "latin1"));
  return true;
}
