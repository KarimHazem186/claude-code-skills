// node verify.mjs <pdf> — outline and named-destination counts (to confirm they survive the frame post-process).
import { openPdf } from "./pdf.mjs";
const { doc } = await openPdf(process.argv[2]);
const ol = await doc.getOutline(); const count = (a) => (a ?? []).reduce((s, x) => s + 1 + count(x.items), 0);
const d = await doc.getDestinations(); const info = (await doc.getMetadata()).info;
console.log(JSON.stringify({ pages: doc.numPages, outline: count(ol), dests: Object.keys(d).length, title: info.Title, author: info.Author }));
