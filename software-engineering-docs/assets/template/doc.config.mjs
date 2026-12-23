// Software Engineering Document — identity, palette and chapter selection. One source builds every language:
// DOC_LANG=ar|en picks the language of a build; `node make.mjs` builds all of `languages`.
// Text fields take a plain string or { ar, en }. Replace every [bracketed] value; the final build refuses [[TBD]] items.
import { coverArt } from "./cover-art.mjs";
const LANGS = ["ar", "en"];                    // editions to build (init --lang sets this)
const lang = ["ar", "en"].includes(process.env.DOC_LANG) ? process.env.DOC_LANG : LANGS[0];

export default {
  lang,
  languages: LANGS,
  status: "draft",                              // "final" only after review: the build then refuses [[TBD]] and broken references

  title: { ar: "وثيقة هندسة البرمجيات", en: "Software Engineering Document" },
  subtitle: { ar: "[اسم النظام ووصفه في سطر]", en: "[System name — one-line description]" },
  product: { ar: "[اسم النظام]", en: "[System name]" },
  organization: { ar: "[الجهة أو فريق المشروع]", en: "[Organization or project team]" },
  author: { ar: "[فريق المشروع]", en: "[Project team]" },
  subject: { ar: "دورة حياة هندسة البرمجيات الكاملة للنظام", en: "Complete software engineering life cycle of the system" },
  keywords: "Software Engineering, SRS, SDD, Test Plan",
  docNumber: lang === "ar" ? "PRJ-SED-AR-001" : "PRJ-SED-EN-001",
  version: "1.0",
  date: "2026-01-01",                           // issue date of this version (YYYY-MM-DD)
  classification: { ar: "للاستخدام الداخلي", en: "Internal" },

  // Palette: run `node palette.mjs <project-folder>` and confirm with the user. accent = table headers, cover band,
  // headings (white text on it must reach 4.5:1); accent2 = critical path and highlights; frame = page border
  // (omit: a soft shade of accent; false: no border).
  accent: "#1f3a68",
  accent2: "#8a2d1f",

  // Cover: 3–6 badges for the system's main modules (icons: see diag.mjs ICON) and one line under them.
  coverModules: [
    // { icon: "cart", label: { ar: "المتجر", en: "Store" } },
  ],
  coverLine: "",                                // e.g. { ar: "جامعة … — كلية … · مشروع التخرج، يونيو 2026", en: "… University — Faculty of … · Graduation Project, June 2026" }
  get coverExtra() { return coverArt(this, this.lang); },
  coverNote: { ar: "[مصدر الوثيقة: ما بُنيت عليه (الكود، تقرير المشروع، …) ونطاقها]", en: "[Basis of this document (code, project report, …) and its scope]" },

  approvals: {                                  // names exactly as the people write them; leave date "" to sign on paper
    preparedBy: { name: "", role: "", date: "" },
    reviewedBy: { name: "", role: "", date: "" },
    approvedBy: { name: "", role: "", date: "" },
  },
  team: [                                       // optional: team members and supervisors (names as they spell them)
    // { name: { ar: "…", en: "…" }, role: { ar: "قائد الفريق", en: "Team Leader" } },
  ],
  revisions: [
    { version: "1.0", date: "2026-01-01", author: { ar: "فريق المشروع", en: "Project Team" }, change: { ar: "الإصدار الأول", en: "First issue" } },
  ],
  distribution: [],
  references: [
    // { number: "IEEE 29148", title: { ar: "هندسة المتطلبات", en: "Requirements engineering" } },
  ],
  lists: true,                                  // list of figures and list of tables after the contents

  output: `out/SE-Document-${lang.toUpperCase()}.pdf`,
  outputFor: (l) => `out/SE-Document-${l.toUpperCase()}.pdf`,

  // Chapters: keep only what this project needs (references/chapter-catalogue.md says when to drop or add one).
  // DOC_ONLY=chapters/03-requirements.mjs,… builds a subset while writing.
  chapters: process.env.DOC_ONLY ? process.env.DOC_ONLY.split(",") : [
    "chapters/01-introduction.mjs",
    "chapters/02-process-model.mjs",
    "chapters/03-requirements.mjs",
    "chapters/04-analysis-models.mjs",
    "chapters/05-architecture-design.mjs",
    "chapters/06-data-design.mjs",
    "chapters/07-interface-design.mjs",
    "chapters/08-estimation.mjs",
    "chapters/09-planning-scheduling.mjs",
    "chapters/10-risk-control.mjs",
    "chapters/11-quality.mjs",
    "chapters/12-testing.mjs",
    "chapters/13-deployment-devops.mjs",
    "chapters/14-maintenance-scm.mjs",
    "chapters/15-reliability-metrics.mjs",
    "chapters/16-security-ethics.mjs",
    "chapters/17-conclusion.mjs",
    "chapters/A-traceability.mjs",
    // "chapters/B-reconciliation.mjs",        // only when the document is built from an earlier report with contradictions
    // "chapters/C-syllabus-coverage.mjs",     // only when the user gives a syllabus / handbook to cover
    "chapters/D-glossary-formulas.mjs",
  ],
};
