// Shared helpers for the chapters: labels, number formatting and the small conventions every chapter follows.
// Chapters import what they need: import { fmt, PRI, assumed, byId, list2 } from "./_lib.mjs";
import * as MODEL from "../data/model.mjs";
import { ACTORS, FR, MODULES, NFR, UC } from "../data/model.mjs";

export const fmt = (x, d) => (x === undefined || x === null ? "—" : Number(x).toLocaleString("en-US", d === undefined ? {} : { minimumFractionDigits: d, maximumFractionDigits: d }));
export const PRI = { M: { ar: "يجب", en: "Must" }, S: { ar: "ينبغي", en: "Should" }, C: { ar: "يمكن", en: "Could" }, W: { ar: "ليس الآن", en: "Won't (now)" } };
export const CX = { L: { ar: "منخفض", en: "Low" }, A: { ar: "متوسط", en: "Average" }, H: { ar: "مرتفع", en: "High" } };
export const RATING = { VL: { ar: "منخفض جدًا", en: "Very low" }, L: { ar: "منخفض", en: "Low" }, N: { ar: "اسمي", en: "Nominal" }, H: { ar: "مرتفع", en: "High" }, VH: { ar: "مرتفع جدًا", en: "Very high" }, XH: { ar: "عالٍ للغاية", en: "Extra high" } };
export const NFRCAT = {
  performance: { ar: "كفاءة الأداء", en: "Performance efficiency" }, reliability: { ar: "الاعتمادية", en: "Reliability" }, availability: { ar: "الإتاحة", en: "Availability" },
  security: { ar: "الأمن", en: "Security" }, usability: { ar: "قابلية الاستخدام", en: "Usability" }, compatibility: { ar: "التوافق", en: "Compatibility" },
  maintainability: { ar: "قابلية الصيانة", en: "Maintainability" }, portability: { ar: "قابلية النقل", en: "Portability" }, scalability: { ar: "قابلية التوسع", en: "Scalability" },
  accessibility: { ar: "إتاحة الوصول", en: "Accessibility" }, legal: { ar: "الامتثال القانوني", en: "Legal compliance" },
};
export const RESP = { avoid: { ar: "تجنب", en: "Avoid" }, mitigate: { ar: "تخفيف", en: "Mitigate" }, transfer: { ar: "نقل", en: "Transfer" }, accept: { ar: "قبول", en: "Accept" } };
export const LEVEL = { unit: { ar: "وحدة", en: "Unit" }, integration: { ar: "تكامل", en: "Integration" }, system: { ar: "نظام", en: "System" }, acceptance: { ar: "قبول", en: "Acceptance" }, inspection: { ar: "فحص", en: "Inspection" } };
export const TECH = {
  EP: { ar: "تقسيم التكافؤ", en: "Equivalence partitioning" }, BVA: { ar: "تحليل القيم الحدية", en: "Boundary value analysis" }, DT: { ar: "جدول القرار", en: "Decision table" },
  ST: { ar: "انتقال الحالات", en: "State transition" }, UC: { ar: "سيناريو حالة استخدام", en: "Use-case scenario" }, WB: { ar: "الصندوق الأبيض", en: "White box" },
  PERF: { ar: "اختبار الأداء", en: "Performance test" }, SEC: { ar: "اختبار أمني", en: "Security test" }, USAB: { ar: "اختبار قابلية الاستخدام", en: "Usability test" },
  COMPAT: { ar: "اختبار التوافق", en: "Compatibility test" }, INSP: { ar: "فحص ومراجعة", en: "Inspection" },
};
/** "assumed" marker printed next to any number that is not measured or taken from a source. */
export const assumed = { ar: "افتراض", en: "assumed" };
export const illustrative = { ar: "قيم توضيحية", en: "illustrative values" };
export const byId = (arr, id) => arr.find((x) => x.id === id);
export const actor = (id) => byId(ACTORS, id), module = (id) => byId(MODULES, id), fr = (id) => byId(FR, id) ?? byId(NFR, id), uc = (id) => byId(UC, id);
/** A {ar,en} text from a registry row (rows keep ar/en at the top level). */
export const T = (row) => ({ ar: row.ar, en: row.en });
/** Joins a list in the reading language: "a، b و c" / "a, b and c". */
export const join = (k, items) => { const xs = items.map((x) => k.t(x)); if (xs.length < 2) return xs.join(""); return k.lang === "ar" ? `${xs.slice(0, -1).join("، ")} و${xs.at(-1)}` : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`; };
/** IDs (FR-01, UC-02 …) in a table cell or sentence: kept left-to-right and unbroken inside Arabic text. */
export const ids = (k, list) => (list ?? []).map((x) => `<span class="nw">${k.ltr(x)}</span>`).join(k.lang === "ar" ? "، " : ", ");

// ---------------------------------------------------------------- Cross-chapter references
// Chapters can be dropped per project (chapter-catalogue.md), so never type "Chapter 9": ask for it by file stem.
// Numbered chapters are files starting with a digit, appendices files starting with a letter, numbered in config order.
const APX = { ar: ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح"], en: "ABCDEFGH".split("") };
/** Number or appendix letter of a chapter ("9", "A"/"أ"), or null when the chapter is not in this document. */
export const chapNo = (k, stem) => {
  const files = (k.config?.chapters ?? []).map((f) => f.replace(/^.*\//, "").replace(/\.mjs$/, ""));
  const i = files.indexOf(stem); if (i < 0) return null;
  const isApx = /^[A-Za-z]/.test(stem);
  const pos = files.slice(0, i + 1).filter((f) => /^[A-Za-z]/.test(f) === isApx).length;
  return isApx ? APX[k.lang][pos - 1] : String(pos);
};
/** "Chapter 9" / "الفصل 9" / "Appendix A" / "الملحق أ" — or `fallback` (default "") when the chapter is not included. */
export const chap = (k, stem, fallback = "") => {
  const no = chapNo(k, stem); if (!no) return k.t(fallback);
  const apx = /^[A-Za-z]/.test(stem);
  return k.lang === "ar" ? `${apx ? "الملحق" : "الفصل"} ${no}` : `${apx ? "Appendix" : "Chapter"} ${no}`;
};
/** Comma list of chapter numbers for the chapters that are present ("3، 4، 7" / "3, 4, 7"). */
export const chaps = (k, stems) => stems.map((s) => chapNo(k, s)).filter(Boolean).join(k.lang === "ar" ? "، " : ", ") || "—";

// ---------------------------------------------------------------- Arabic counted nouns
// Arabic agreement after a number: 1–2 singular (dual written as singular after a digit), 3–10 plural,
// 11 and above accusative singular. arW returns the noun only (for tiles), arN the number and noun.
export const arW = (n, sing, pl, acc = sing) => (n >= 3 && n <= 10 ? pl : n >= 11 ? acc : sing);
export const arN = (n, sing, pl, acc = sing) => `${n} ${arW(n, sing, pl, acc)}`;

// ---------------------------------------------------------------- As built: say only what the project really has
// PRACTICES (data/model.mjs) records what exists today, each key with its evidence. A chapter states a practice as fact
// only through has()/asBuilt(); anything else is written as a recommendation or plan. claims.mjs checks the built
// document: a practice named outside a fact, plan or theory block, while PRACTICES says it is absent, fails the build.
const PR = MODEL.PRACTICES ?? {};
/** True when the project really has this practice (PRACTICES[key] holds its evidence). Unknown or null = false. */
/** "api.pagination" etc. read PROJECT.api (the API conventions as built). */
export const has = (key) => { const v = String(key).startsWith("api.") ? MODEL.PROJECT?.api?.[key.slice(4)] : PR[key]; return v !== undefined && v !== null && v !== false && v !== ""; };
/** The evidence of a practice as {ar,en} text (file, tool, setting), or null. */
export const evidenceOf = (key) => { const v = String(key).startsWith("api.") ? MODEL.PROJECT?.api?.[key.slice(4)] : PR[key]; if (!has(key) || v === true) return null; return typeof v === "object" ? v : { ar: String(v), en: String(v) }; };
const wrapT = (x, open, close) => (typeof x === "object" && x && !Array.isArray(x) ? { ar: open + x.ar + close, en: open + x.en + close } : open + x + close);
/** A statement about the project's own practice: present tense when it exists, the plan or recommendation otherwise.
 *  Both texts are {ar,en} (or strings); pass plan = null to print nothing when the practice is absent. */
export const asBuilt = (key, done, plan = null) => (has(key) ? wrapT(done, `<span data-fact="${key}">`, "</span>") : plan === null ? "" : wrapT(plan, "<span data-plan>", "</span>"));
/** Marks a recommendation or planned item (not a claim about what exists). */
export const plan = (x) => wrapT(x, "<span data-plan>", "</span>");
/** Marks general explanatory text (what CI is, what a staging environment is for): not a claim about this project. */
export const theory = (x) => (typeof x === "object" && x && !Array.isArray(x) ? { ar: `<span data-theory>${x.ar}</span>`, en: `<span data-theory>${x.en}</span>` } : `<div data-theory>${x}</div>`);
/** Picks the row of a table / list item by practice: [key, doneRow, planRow]. */
export const pick = (key, done, planned) => (has(key) ? done : planned);

// ---------------------------------------------------------------- Team roles
/** OWNERS key of the person who leads the project (OWNERS entry with lead: true), never a hard-coded "project manager". */
export const leadKey = () => { const O = MODEL.OWNERS ?? {}; return Object.keys(O).find((x) => O[x].lead) ?? (O.PM ? "PM" : Object.keys(O)[0]); };
export const leadRole = () => { const O = MODEL.OWNERS ?? {}; const x = O[leadKey()]; return x ? { ar: x.ar, en: x.en } : { ar: "قائد الفريق", en: "Team lead" }; };

// ---------------------------------------------------------------- Data keys and API ↔ table mapping
/** Reads a column's key string ("PK", "FK members.id", "UQ", "FK members.id UQ CASCADE", "NN") into flags; an FK may
 *  carry its ON DELETE rule as written in the migration (CASCADE | RESTRICT | SET NULL | NO ACTION). */
export const keyOf = (col) => {
  const s = String(col?.[2] ?? ""); const fk = /\bFK\s+([\w]+)\.([\w]+)/.exec(s);
  const del = /\b(CASCADE|RESTRICT|SET NULL|NO ACTION)\b/i.exec(s);
  return { pk: /\bPK\b/.test(s), uq: /\bUQ\b/.test(s), nn: /\bNN\b/.test(s), fk: fk ? { table: fk[1], col: fk[2], ref: `${fk[1]}.${fk[2]}`, onDelete: del ? del[1].toUpperCase() : null } : null };
};
/** Composite unique keys of a table: [["memberId","classId"], …] from TABLES[key].unique. */
export const uniquesOf = (table) => table?.unique ?? [];
const sing = (w) => { const x = w.toLowerCase().replace(/[_-]/g, ""); return /ies$/.test(x) ? x.slice(0, -3) + "y" : /(ss|us|x|ch|sh)es$/.test(x) ? x.slice(0, -2) : /(ss|us|is)$/.test(x) ? x : x.replace(/s$/, ""); };
/** Tables an endpoint reads or writes: API[].tables when given (always preferred), else matched from the path
 *  segments, case-insensitive and singular/plural-blind (books ↔ Book ↔ book_items is not matched: give tables). */
export const tablesOf = (api) => {
  const keys = Object.keys(MODEL.TABLES ?? {});
  if (api?.tables) return api.tables.filter((x) => keys.includes(x));
  const segs = String(api?.path ?? api ?? "").split(/[/?]/).filter((x) => x && x !== "api" && !/^[{:\[]/.test(x));
  return [...new Set(segs.flatMap((x) => keys.filter((key) => sing(key) === sing(x))))];
};
/** Roles allowed to call an endpoint, as an array (auth may be a string or an array). */
export const authOf = (api) => [].concat(api?.auth ?? []).flatMap((x) => String(x).split(/\s*[\/,|]\s*/)).filter(Boolean);

// ---------------------------------------------------------------- English list items inside a sentence
/** Lower-cases the first letter of an English phrase written in sentence case ("A mobile app" → "a mobile app"),
 *  leaving names and acronyms alone ("API keys", "Google sign-in", "iOS app"). Arabic is returned unchanged. */
const KEEP = /^(?:[A-Z]{2,}|[A-Z][a-z]*[A-Z]|I|Google|Apple|Android|Microsoft|Windows|Linux|Facebook|WhatsApp|Instagram|PayPal|Stripe|Paymob|Fawry|GitHub|Docker|React|Vue|Angular|Node|Next|Laravel|Django|Flutter|Excel|Arabic|English|Egypt|Egyptian|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/;
// a first word with a capital after its first letter (PostgreSQL, iOS, JavaScript) is a name: keep it
export const lcFirst = (s) => (typeof s !== "string" || !/^[A-Z](?:[a-z]|\s)/.test(s) || KEEP.test(s) || /[A-Z]/.test(s.split(/[\s,;:.()]/)[0].slice(1)) ? s : s[0].toLowerCase() + s.slice(1));
/** join() for items that sit inside an English sentence: lower-cases sentence-case items. */
export const joinIn = (k, items) => join(k, k.lang === "en" ? items.map((x) => (typeof x === "object" && x ? { ...x, en: lcFirst(x.en) } : lcFirst(x))) : items);

// ---------------------------------------------------------------- Tests and screens
/** A test counts as run only with a result or evidence and not marked planned; everything else is "planned". */
export const testRan = (x) => !!x && !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result);
/** The product has a user interface (SCREENS recorded); an API or service has none. */
export const hasScreens = () => (MODEL.SCREENS ?? []).length > 0;
