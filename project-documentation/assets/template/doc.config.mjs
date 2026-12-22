// Document identity and chapter order. Text fields take a plain string or { ar, en }.
export default {
  lang: "ar",                                   // "ar" (right-to-left) or "en"
  status: "draft",                              // "draft" (DRAFT watermark on every page) or "final" (only after approval;
                                                //  the build then refuses missing screenshots, [[TBD]] items and broken references)
  title: { ar: "دليل المستخدم", en: "User Manual" },
  subtitle: { ar: "نظام [اسم النظام]", en: "[System name]" },
  product: { ar: "[اسم النظام]", en: "[System name]" },
  organization: { ar: "[اسم الجهة]", en: "[Organization]" },
  author: "",                                   // PDF metadata "Author" (defaults to organization)
  keywords: "",                                 // PDF metadata, comma separated (optional)
  docNumber: "DOC-UM-001",
  version: "1.0",                               // must match the last row of revisions
  date: "2026-01-01",                           // the date this version was issued (YYYY-MM-DD)
  classification: { ar: "للاستخدام الداخلي", en: "Internal" },
  logo: "assets/logo.png",                      // optional; omit or leave the file out for no logo
  accent: "#1f3a68",                            // the main colour (cover band, headings, table headers)
  coverNote: "",                                // optional line at the bottom of the cover
  approvals: {                                  // leave name "" to sign on paper; role = job title
    preparedBy: { name: "", role: "", date: "" },
    reviewedBy: { name: "", role: "", date: "" },
    approvedBy: { name: "", role: "", date: "" },
  },
  revisions: [
    { version: "1.0", date: "2026-01-01", author: "", change: { ar: "الإصدار الأول", en: "First issue" } },
  ],
  distribution: [                               // who holds a controlled copy (optional)
    // { copy: 1, name: { ar: "مدير العمليات", en: "Operations Manager" }, holder: { ar: "[الجهة]", en: "[Organization]" } },
  ],
  references: [                                 // related documents (optional)
    // { number: "DOC-AG-001", title: { ar: "دليل مسؤول النظام", en: "Administrator Guide" } },
  ],
  lists: false,                                 // true = add a list of figures and a list of tables after the contents

  // Screenshots (shoot/ scripts)
  appUrl: "http://localhost:3000",              // a local or test copy with demo data, never production
  loginPath: "/login",                          // the sign-in page path
  timezone: "Africa/Cairo",
  colorScheme: "light",
  mask: [],                                     // extra regex sources to blank in screenshots (e.g. "EG\\d{20,}")
  maskSelectors: [],                            // elements painted over in every shot: names, addresses, avatars (e.g. ".customer-name")
  hide: [],                                     // elements hidden in every shot: chat widgets, cookie banners, toasts
  // beforeShoot: async (ctx) => ctx.addInitScript(() => localStorage.setItem("theme", "light")),

  output: "manual.pdf",
  chapters: [
    "chapters/01-introduction.mjs",
    "chapters/02-getting-started.mjs",
    "chapters/03-example-module.mjs",
    "chapters/90-roles-and-glossary.mjs",
  ],
};
