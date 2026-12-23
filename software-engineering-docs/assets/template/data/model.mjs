// The project model: the single source every chapter and every number reads. Fill it from the real project
// (code, schema, routes, the project report) — never invent: a fact you could not confirm goes in as k.tbd in a
// chapter, not here. Text is { ar, en } (or a plain string for codes and names). IDs are stable: chapters, the
// traceability matrix and the test catalogue refer to them.
//
// The sample below describes a small, fictional library loan system so the template builds end to end.
// Replace ALL of it — references/project-model.md explains each registry and where to find it in a code base.

// ---------------------------------------------------------------- The project in words
// The narrative facts the chapters build their prose around. Write them from the project (report, README, interviews);
// each is short — chapters add the explanation around them.
export const PROJECT = {
  name: { ar: "نظام إعارة المكتبة", en: "Library Loan System" },
  kind: { ar: "تطبيق ويب لإدارة إعارة الكتب", en: "web application for managing book loans" },
  context: { ar: "مكتبة جامعية صغيرة تدير الإعارة اليوم بدفاتر ورقية وجداول منفصلة.", en: "A small university library that runs its loans today on paper ledgers and separate spreadsheets." },
  // pains → the problems the system solves (3–5); each maps to what solves it
  problems: [
    { icon: "search", ar: "لا يعرف العضو إن كان الكتاب متاحًا", en: "Members cannot tell whether a book is available", fix: { ar: "فهرس وبحث مباشر بحالة التوفر", en: "Live catalogue and search with availability" } },
    { icon: "calendar", ar: "تتأخر الكتب دون تذكير", en: "Books come back late with no reminder", fix: { ar: "تذكير تلقائي قبل موعد الإرجاع", en: "Automatic reminder before the due date" } },
    { icon: "chart", ar: "لا توجد تقارير موثوقة", en: "No reliable reports", fix: { ar: "سجل إعارات واحد وتقارير المتأخرات", en: "One loan record and overdue reports" } },
  ],
  // SMART objectives; measure is how acceptance checks it; fr lists the requirements that achieve it;
  // status (optional): met | partial | open, with evidence — printed in the conclusion
  objectives: [
    { id: "OBJ-1", ar: "تمكين العضو من معرفة توفر أي كتاب خلال ثوانٍ", en: "Let a member see any book's availability within seconds", measure: { ar: "زمن البحث ≤ 1 ثانية (NFR-01)", en: "search time ≤ 1 s (NFR-01)" }, fr: ["FR-01", "FR-02"],
      status: "met", evidence: { ar: "زمن البحث 0.6 ثانية في اختبار الحمل TC-09", en: "search 0.6 s in load test TC-09" } },
    { id: "OBJ-2", ar: "خفض الإعارات المتأخرة", en: "Reduce overdue loans", measure: { ar: "تذكير لكل إعارة قبل موعدها بيومين", en: "a reminder for every loan two days before it is due" }, fr: ["FR-05"] },
    { id: "OBJ-3", ar: "سجل إعارات واحد يغني عن الدفاتر", en: "One loan record replacing the ledgers", measure: { ar: "تسجيل 100% من الإعارات والإرجاع في النظام", en: "100% of loans and returns recorded in the system" }, fr: ["FR-03", "FR-04", "FR-08"] },
  ],
  // how the requirements were gathered: technique interview | questionnaire | observation | workshop | document | prototype
  // | benchmark | brainstorming | code; who, how many (n), and what was learned
  elicitation: [
    { technique: "interview", who: { ar: "أمناء المكتبة", en: "Librarians" }, n: 3, findings: [{ ar: "الدفاتر لا تبيّن الكتب المتأخرة", en: "Ledgers do not show overdue books" }] },
    { technique: "questionnaire", who: { ar: "الأعضاء", en: "Members" }, n: 40, findings: [{ ar: "معظم الأعضاء يسألون عن التوفر قبل الحضور", en: "Most members ask about availability before visiting" }] },
  ],
  scopeIn: [{ ar: "الفهرس والبحث", en: "Catalogue and search" }, { ar: "الإعارة والإرجاع والتذكير", en: "Loans, returns and reminders" }, { ar: "إدارة الكتب وتقرير المتأخرات", en: "Book management and overdue report" }],
  scopeOut: [{ ar: "الغرامات والدفع الإلكتروني", en: "Fines and online payment" }, { ar: "تطبيق جوال أصلي", en: "A native mobile app" }],
  constraints: [{ ar: "فريق من أربعة أفراد بدوام جزئي", en: "A part-time team of four" }, { ar: "استضافة على خادم واحد", en: "Hosting on one server" }],
  // lessons learned (conclusion) with how to apply them next time; limitations and future (optional: derived otherwise)
  lessons: [{ ar: "تثبيت نموذج البيانات مبكرًا وفّر إعادة العمل", en: "Fixing the data model early saved rework", apply: { ar: "مراجعة المخطط قبل أول سباق", en: "Review the schema before the first sprint" } }],
  // domain terms for the glossary (Appendix D)
  glossary: [{ term: { ar: "الإعارة", en: "Loan" }, def: { ar: "تسليم نسخة من كتاب إلى عضو حتى موعد إرجاع محدد.", en: "Handing a copy of a book to a member until a set due date." } }],
  // the earlier project report this document reconciles with (Appendix B); pageOffset = PDF page − printed page
  source: null, // e.g. { title: { ar: "تقرير المشروع", en: "Project report" }, pageOffset: 6 }
  // process: waterfall | v-model | incremental | spiral | prototyping | scrum | kanban | hybrid — and why it fits
  process: { model: "scrum", sprintWeeks: 2, why: { ar: "المتطلبات واضحة في جوهرها لكن تفاصيل الشاشات تتضح بالتجربة، والفريق صغير ويسلّم على دفعات.", en: "The core requirements are clear but screen details emerge from use, and a small team delivers in increments." } },
  // the technology stack by layer; why = the reason in one line
  stack: [
    { layer: { ar: "الواجهة", en: "Front end" }, tech: "React + Vite", why: { ar: "واجهة تفاعلية سريعة", en: "fast interactive UI" } },
    { layer: { ar: "الخادم", en: "Back end" }, tech: "Node.js (Express)", why: { ar: "لغة واحدة مع الواجهة", en: "one language with the front end" } },
    { layer: { ar: "قاعدة البيانات", en: "Database" }, tech: "PostgreSQL", why: { ar: "بيانات علائقية وقيود سلامة", en: "relational data and integrity constraints" } },
    { layer: { ar: "الاستضافة", en: "Hosting" }, tech: "Docker on a VPS", why: { ar: "تكلفة منخفضة وبيئة مطابقة", en: "low cost and a matching environment" } },
  ],
  // architecture style: layered | client-server | mvc | microservices | event-driven | serverless — components in order
  architecture: { style: "layered",
    why: { ar: "نظام متوسط الحجم يبنيه فريق صغير وينشر على خادم واحد؛ الطبقات تفصل الواجهة عن المنطق والبيانات دون تعقيد تشغيلي.", en: "A mid-sized system built by a small team and deployed on one server; layers separate UI, logic and data without operational overhead." },
    components: [
    { id: "web", icon: "globe", ar: "واجهة الويب", en: "Web client" },
    { id: "api", icon: "server", ar: "خادم الواجهة البرمجية", en: "API server" },
    { id: "db", icon: "db", ar: "قاعدة البيانات", en: "Database" },
    { id: "mail", icon: "mail", ar: "خدمة البريد", en: "Email service", external: true },
  ], links: [["web", "api", "HTTPS/JSON"], ["api", "db", "SQL"], ["api", "mail", "SMTP"]],
    // design patterns the code really uses, with where (empty = the design chapter recommends patterns instead)
    patterns: [
      { name: "Layered (routes → services → data access)", where: { ar: "مجلدات routes وservices وdb في الخادم", en: "routes/, services/ and db/ folders in the server" } },
      { name: "Middleware", where: { ar: "التحقق من الجلسة والصلاحية قبل كل مسار محمي", en: "session and role checks before every protected route" } },
    ] },
  // API conventions as built (null = none; the interface chapter then recommends one rather than claiming it)
  api: { naming: "camelCase", auth: { ar: "رمز JWT في ترويسة Authorization", en: "JWT in the Authorization header" }, pagination: "?page=&limit=", errorFormat: null, versioning: null },
  environments: [
    { id: "dev", ar: "التطوير", en: "Development", where: { ar: "أجهزة المطورين", en: "developer machines" } },
    { id: "staging", ar: "الاختبار", en: "Staging", where: { ar: "خادم الاختبار", en: "staging server" }, planned: true }, // planned: not built yet
    { id: "prod", ar: "الإنتاج", en: "Production", where: { ar: "الخادم الرئيسي", en: "main server" } },
  ],
  // names of the top-level WBS packages, by the first digit of ACTIVITIES.wbs (default phase names otherwise)
  wbs: { 1: { ar: "البدء والتخطيط", en: "Initiation and planning" }, 2: { ar: "المتطلبات والتحليل", en: "Requirements and analysis" }, 3: { ar: "التصميم", en: "Design" }, 4: { ar: "التنفيذ", en: "Construction" }, 5: { ar: "الاختبار", en: "Testing" }, 6: { ar: "النشر والتسليم", en: "Deployment and handover" } },
  // features the chapter catalogue reacts to: ai, payments, mobile, multiTenant, realtime, personalData, publicApi
  // optional lists the chapters use when present: assumptions, feasibility, testTools, tools, limitations, future
  // (see references/project-model.md); missing ones fall back to neutral defaults or an open item
  features: { ai: false, payments: false, mobile: false, multiTenant: false, realtime: false, personalData: true, publicApi: false },
};


// ---------------------------------------------------------------- As built: what the project really has today
// The chapters state a practice as fact ONLY when its key here holds evidence (a file, tool or setting: a string or
// { ar, en }, or true). null / missing = the project does not have it: the chapter writes it as a recommendation or
// plan instead. Fill this from the code, never from what a "normal" project would have. claims.mjs fails the build if
// the document names an absent practice as if it existed.
export const PRACTICES = {
  // source control and workflow
  git: ".git — GitHub repository",            // version control
  branching: "feature branches + pull requests into main", // branch / pull-request flow
  codeReview: "1 approval required on pull requests", // peer review before merge
  ci: null,                                   // automated pipeline on every push, e.g. ".github/workflows/ci.yml: lint, test, build"
  cd: null,                                   // automatic deploy after the pipeline
  staging: null,                              // a separate pre-production environment
  // code quality and tests
  lint: "ESLint (eslint.config.js)",
  format: "Prettier (.prettierrc)",
  autoTests: "Vitest — npm test (12 unit tests)", // automated tests run by one command
  e2e: null,                                  // end-to-end tests (Playwright, Cypress)
  coverage: null,                             // coverage measured
  // configuration and operations
  envExample: ".env.example",
  secretsStore: null,                         // a secrets manager rather than an .env file on the server
  docker: "Dockerfile + docker-compose.yml",
  monitoring: null,                           // uptime / error monitoring with alerts
  structuredLogs: null,                       // JSON logs with request ids
  backups: null,                              // automated database backups (ASSUMPTIONS.backup is then the plan)
  https: "Caddy with automatic TLS",
  // security controls in the code
  passwordHashing: "bcrypt (cost 12)",
  inputValidation: "zod schema on every write route",
  ownershipChecks: "loans filtered by the signed-in member's id", // object-level authorization (no IDOR)
  rateLimit: null,                            // request limits (429 Too Many Requests)
  csrf: null,                                 // CSRF protection for cookie sessions
  transactions: "borrowing runs in one database transaction",
  auditLog: null,                             // who changed what, when
  // personal data (only when features.personalData)
  privacyPolicy: null,
  accountEdit: "members edit their name and phone",
  dataExport: null,
  accountDeletion: null,
  marketingConsent: null,
};


// ---------------------------------------------------------------- Who uses the system, and what it is made of
// kind: "primary" (human, uses it to reach a goal) | "secondary" (human, supports it) | "system" (external system)
export const ACTORS = [
  { id: "ACT-1", kind: "primary", icon: "user", ar: "العضو", en: "Member", desc: { ar: "يبحث عن الكتب ويستعيرها ويتابع إعاراته.", en: "Searches for books, borrows them and follows the loans." } },
  { id: "ACT-2", kind: "secondary", icon: "users", ar: "أمين المكتبة", en: "Librarian", desc: { ar: "يدير الكتب والإعارات والإرجاع.", en: "Manages books, loans and returns." } },
  { id: "ACT-3", kind: "system", icon: "mail", ar: "خدمة البريد", en: "Email service", desc: { ar: "ترسل تذكيرات موعد الإرجاع.", en: "Sends due-date reminders." } },
];

export const MODULES = [
  { id: "M1", icon: "search", ar: "الفهرس والبحث", en: "Catalogue and search", desc: { ar: "عرض الكتب والبحث فيها.", en: "Browse and search books." } },
  { id: "M2", icon: "calendar", ar: "الإعارة والإرجاع", en: "Loans and returns", desc: { ar: "طلب الإعارة وتسجيل الإرجاع والتذكير.", en: "Borrow, return and reminders." } },
  { id: "M3", icon: "shield", ar: "الإدارة", en: "Administration", desc: { ar: "إدارة الكتب والأعضاء والتقارير.", en: "Books, members and reports." } },
];

// ---------------------------------------------------------------- Requirements
// pri: MoSCoW — "M" must, "S" should, "C" could, "W" won't (this release). src: where the requirement comes from
// (file path, report page, interview). uc / screens / api: the links that feed the traceability matrix (Appendix A).
const fr = (id, module, pri, ar, en, src, uc = [], screens = [], api = []) => ({ id, module, pri, ar, en, src, uc, screens, api });
export const FR = [
  fr("FR-01", "M1", "M", "يبحث العضو عن الكتب بالعنوان أو المؤلف.", "A member searches books by title or author.", "routes/books.ts", ["UC-01"], ["S1"], ["GET /api/books"]),
  fr("FR-02", "M1", "M", "يعرض النظام تفاصيل الكتاب وحالة توفره.", "The system shows a book's details and availability.", "routes/books.ts", ["UC-01"], ["S2"], ["GET /api/books/{id}"]),
  fr("FR-03", "M2", "M", "يطلب العضو إعارة كتاب متاح.", "A member requests a loan of an available book.", "routes/loans.ts", ["UC-02"], ["S2"], ["POST /api/loans"]),
  fr("FR-04", "M2", "M", "يسجل أمين المكتبة إرجاع الكتاب.", "The librarian records a book's return.", "routes/loans.ts", ["UC-03"], ["S4"], ["PATCH /api/loans/{id}/return"]),
  fr("FR-05", "M2", "S", "يرسل النظام تذكيرًا قبل موعد الإرجاع بيومين.", "The system sends a reminder two days before the due date.", "jobs/reminders.ts", ["UC-04"], [], []),
  fr("FR-06", "M2", "M", "يعرض العضو إعاراته الحالية والسابقة.", "A member views current and past loans.", "routes/loans.ts", ["UC-02"], ["S3"], ["GET /api/loans/mine"]),
  fr("FR-07", "M3", "M", "يضيف أمين المكتبة الكتب ويعدلها.", "The librarian adds and edits books.", "routes/admin/books.ts", ["UC-03"], ["S5"], ["POST /api/admin/books"]),
  fr("FR-08", "M3", "C", "يصدّر أمين المكتبة تقرير الإعارات المتأخرة.", "The librarian exports an overdue-loans report.", "routes/admin/reports.ts", ["UC-03"], ["S4"], ["GET /api/admin/reports/overdue"]),
];

// cat: an ISO/IEC 25010 characteristic key — performance, reliability, availability, security, usability,
// compatibility, maintainability, portability, scalability, accessibility, legal. measure: how it is verified.
export const NFR = [
  { id: "NFR-01", cat: "performance", ar: "زمن استجابة البحث", en: "Search response time", measure: { ar: "لا يزيد على ثانية واحدة للنسبة المئوية 95 عند 50 مستخدمًا متزامنًا.", en: "≤ 1 s at the 95th percentile with 50 concurrent users." }, src: "assumed" },
  { id: "NFR-02", cat: "availability", ar: "الإتاحة", en: "Availability", measure: { ar: "99.5% شهريًا خارج نوافذ الصيانة المعلنة.", en: "99.5% per month outside announced maintenance windows." }, src: "assumed" },
  { id: "NFR-03", cat: "security", ar: "حماية الحسابات", en: "Account protection", measure: { ar: "كلمات مرور مجزأة وتقييد محاولات الدخول.", en: "Hashed passwords and rate-limited sign-in." }, src: "lib/auth.ts" },
  { id: "NFR-04", cat: "usability", ar: "سهولة الاستخدام", en: "Usability", measure: { ar: "ينجز عضو جديد إعارة خلال 3 دقائق دون مساعدة.", en: "A new member completes a loan within 3 minutes unaided." }, src: "assumed" },
  { id: "NFR-05", cat: "compatibility", ar: "التوافق", en: "Compatibility", measure: { ar: "آخر إصدارين من Chrome وFirefox وSafari وEdge، وعرض من 360 بكسل.", en: "Last two versions of Chrome, Firefox, Safari and Edge; widths from 360 px." }, src: "assumed" },
];

// includes / extends: use-case relationships for the diagram.
export const UC = [
  { id: "UC-01", ar: "البحث عن كتاب", en: "Search for a book", actors: ["ACT-1"], fr: ["FR-01", "FR-02"] },
  { id: "UC-02", ar: "استعارة كتاب", en: "Borrow a book", actors: ["ACT-1"], fr: ["FR-03", "FR-06"], includes: ["UC-01"] },
  { id: "UC-03", ar: "إدارة الإعارات والكتب", en: "Manage loans and books", actors: ["ACT-2"], fr: ["FR-04", "FR-07", "FR-08"] },
  { id: "UC-04", ar: "التذكير بموعد الإرجاع", en: "Remind of due date", actors: ["ACT-3"], fr: ["FR-05"] },
];

// ---------------------------------------------------------------- Interface
// status: "built" (default) | "planned"; source (optional): the file that renders it
export const SCREENS = [
  { id: "S1", app: { ar: "تطبيق الأعضاء", en: "Member app" }, ar: "نتائج البحث", en: "Search results" },
  { id: "S2", app: { ar: "تطبيق الأعضاء", en: "Member app" }, ar: "تفاصيل الكتاب", en: "Book details" },
  { id: "S3", app: { ar: "تطبيق الأعضاء", en: "Member app" }, ar: "إعاراتي", en: "My loans" },
  { id: "S4", app: { ar: "لوحة الإدارة", en: "Admin panel" }, ar: "الإعارات", en: "Loans" },
  { id: "S5", app: { ar: "لوحة الإدارة", en: "Admin panel" }, ar: "الكتب", en: "Books", status: "planned" },
];

// kind for function points: "input" (EI: changes data), "output" (EO: computed/derived output, report, export),
// "query" (EQ: plain retrieval). Default: GET → query, otherwise input. cx: "L" | "A" | "H" (default "A").
// fp: false leaves an endpoint out of the count (a second route for the same transaction).
// auth: "public" or a role, or an array of roles. tables (optional): the tables it reads or writes; give it whenever the
// path does not name the table ("/api/classes/{id}/book" writes Booking), otherwise it is matched from the path.
export const API = [
  { method: "GET", path: "/api/books", ar: "بحث الكتب", en: "Search books", auth: "public", cx: "A" },
  { method: "GET", path: "/api/books/{id}", ar: "تفاصيل كتاب", en: "Book details", auth: "public", cx: "L" },
  { method: "POST", path: "/api/loans", ar: "طلب إعارة", en: "Request a loan", auth: "member", cx: "H" },
  { method: "GET", path: "/api/loans/mine", ar: "إعاراتي", en: "My loans", auth: "member", cx: "L" },
  { method: "PATCH", path: "/api/loans/{id}/return", ar: "تسجيل إرجاع", en: "Record a return", auth: ["librarian", "admin"], tables: ["loans", "books"], cx: "A" },
  { method: "POST", path: "/api/admin/books", ar: "إضافة كتاب", en: "Add a book", auth: "librarian", cx: "A" },
  { method: "GET", path: "/api/admin/reports/overdue", ar: "تقرير المتأخرات", en: "Overdue report", auth: "librarian", kind: "output", cx: "A" },
];

// ---------------------------------------------------------------- Data
// cols: [name, type, key, note]. key: "PK", "FK table.col", "UQ", "NN" or several ("FK members.id UQ"), or "".
// An FK may end with its ON DELETE rule as the migration states it: "FK members.id CASCADE" (RESTRICT, SET NULL, NO ACTION).
// unique (optional, per table): composite unique keys, e.g. unique: [["member_id", "book_id"]]. assoc: true marks a pure link table (not its own
// logical file). x / y (optional) place the entity in the ER diagram; omit to lay out automatically.
// A 4th column element is its data-dictionary description (string or { ar, en }). volume (optional): expected rows
// { initial, perYear } for the growth estimate in the data chapter.
export const TABLES = {
  members: { ar: "الأعضاء", en: "Members", volume: { initial: 500, perYear: 300 }, cols: [["id", "BIGINT", "PK"], ["name", "VARCHAR(120)", ""], ["email", "VARCHAR(190)", "UQ"], ["password_hash", "VARCHAR(255)", ""], ["created_at", "TIMESTAMP", ""]] },
  books: { ar: "الكتب", en: "Books", volume: { initial: 3000, perYear: 400 }, cols: [["id", "BIGINT", "PK"], ["title", "VARCHAR(200)", ""], ["author", "VARCHAR(160)", "", { ar: "المؤلف", en: "Author" }], ["isbn", "VARCHAR(20)", "UQ", { ar: "الرقم الدولي المعياري للكتاب", en: "International Standard Book Number" }], ["copies", "INT", "", { ar: "عدد النسخ المتاحة", en: "Copies available" }]] },
  loans: { ar: "الإعارات", en: "Loans", volume: { initial: 0, perYear: 6000 }, cols: [["id", "BIGINT", "PK"], ["member_id", "BIGINT", "FK members.id"], ["book_id", "BIGINT", "FK books.id"], ["due_at", "DATE", "", { ar: "تاريخ الاستحقاق", en: "Due date" }], ["returned_at", "TIMESTAMP", ""]] },
  staff: { ar: "الموظفون", en: "Staff", cols: [["id", "BIGINT", "PK"], ["name", "VARCHAR(120)", ""], ["role", "VARCHAR(30)", ""]] },
};
// Optional grouping of tables into logical files for function points (IFPUG ILF). Omit to count each non-link table.
export const FILES = null;
// External interface files (EIF): data the system reads from systems it does not maintain. ret / det: counts.
export const EXTERNAL = [
  { id: "EXT-1", ar: "خدمة البريد (حالة الإرسال)", en: "Email service (delivery status)", ret: 1, det: 4 },
];

// State machines of entities with a status (chapter 4): states, the initial and final ones, transitions with their event.
export const STATES = [
  { entity: "loans", ar: "الإعارة", en: "Loan", initial: "req", final: ["ret"],
    states: [{ id: "req", ar: "مطلوبة", en: "Requested" }, { id: "act", ar: "نشطة", en: "Active" }, { id: "ovd", ar: "متأخرة", en: "Overdue" }, { id: "ret", ar: "مُرجعة", en: "Returned" }],
    transitions: [["req", "act", { ar: "تسليم الكتاب", en: "book handed over" }], ["act", "ovd", { ar: "تجاوز الموعد", en: "due date passed" }], ["act", "ret", { ar: "إرجاع", en: "returned" }], ["ovd", "ret", { ar: "إرجاع متأخر", en: "late return" }]] },
];

// ---------------------------------------------------------------- Plan
// d: most-likely duration in working days (calendar days if ASSUMPTIONS.calendarDays). o / p: optimistic / pessimistic
// (omit → 0.75 d and 1.5 d, reported as assumed). wbs: the work-breakdown code. owner: a key of OWNERS.
export const ACTIVITIES = [
  { id: "A", wbs: "1.1", d: 5, owner: "PM", ar: "دراسة الجدوى وخطة المشروع", en: "Feasibility study and project plan" },
  { id: "B", wbs: "2.1", d: 8, owner: "BA", ar: "جمع المتطلبات وتوثيقها", en: "Requirements elicitation and SRS" },
  { id: "C", wbs: "2.2", d: 6, owner: "BA", ar: "نماذج التحليل", en: "Analysis models" },
  { id: "D", wbs: "3.1", d: 7, owner: "BE", ar: "تصميم المعمارية والبيانات", en: "Architecture and data design" },
  { id: "E", wbs: "3.2", d: 5, owner: "FE", ar: "تصميم الواجهات", en: "Interface design" },
  { id: "F", wbs: "4.1", d: 15, owner: "BE", ar: "تطوير الخادم", en: "Back-end development", o: 12, p: 25 },
  { id: "G", wbs: "4.2", d: 12, owner: "FE", ar: "تطوير الواجهات", en: "Front-end development" },
  { id: "H", wbs: "5.1", d: 6, owner: "QA", ar: "الاختبار والتكامل", en: "Testing and integration" },
  { id: "I", wbs: "6.1", d: 3, owner: "PM", ar: "النشر والتسليم", en: "Deployment and handover" },
];
// Predecessors (finish-to-start) of each activity, and the basis of each link.
export const DEPS = { A: [], B: ["A"], C: ["B"], D: ["C"], E: ["C"], F: ["D"], G: ["E", "D"], H: ["F", "G"], I: ["H"] };
export const OWNERS = {
  // lead: true marks the role accountable for the plan (RACI "A", reports, approvals)
  PM: { ar: "مدير المشروع", en: "Project manager", lead: true },
  BA: { ar: "محلل الأعمال", en: "Business analyst" },
  BE: { ar: "مطور الخادم", en: "Back-end developer" }, FE: { ar: "مطور الواجهات", en: "Front-end developer" }, QA: { ar: "مهندس الجودة", en: "QA engineer" },
};

// p, i: probability and impact 1–5 (score = p × i). resp: avoid | mitigate | transfer | accept. trigger (optional): early warning.
export const RISKS = [
  { id: "R-01", cat: { ar: "تقني", en: "Technical" }, p: 3, i: 4, resp: "mitigate", owner: "BE", trigger: { ar: "تأخر النشاط F أكثر من 3 أيام", en: "Activity F more than 3 days late" }, ar: "تأخر تطوير الخادم عن التقدير", en: "Back-end development overruns its estimate", act: { ar: "تقسيم العمل إلى زيادات أسبوعية ومراجعة التقدم.", en: "Split the work into weekly increments and review progress." } },
  { id: "R-02", cat: { ar: "بشري", en: "People" }, p: 2, i: 4, resp: "mitigate", owner: "PM", ar: "غياب عضو رئيسي في الفريق", en: "A key team member becomes unavailable", act: { ar: "توثيق الكود والمراجعة المتبادلة.", en: "Documented code and peer review." } },
  { id: "R-03", cat: { ar: "أمني", en: "Security" }, p: 2, i: 5, resp: "avoid", owner: "BE", ar: "تسرب بيانات الأعضاء", en: "Member data leak", act: { ar: "صلاحيات على كل مسار واختبار أمني قبل الإطلاق.", en: "Authorization on every route and a security test before launch." } },
  { id: "R-04", cat: { ar: "خارجي", en: "External" }, p: 3, i: 2, resp: "accept", owner: "PM", ar: "تعطل خدمة البريد", en: "Email service outage", act: { ar: "إعادة المحاولة وتسجيل الإخفاق.", en: "Retry and log the failure." } },
];

// ---------------------------------------------------------------- Agile delivery and tests
export const STORIES = [
  { id: "US-01", fr: ["FR-01", "FR-02"], pts: 3, ar: "بصفتي عضوًا أريد البحث عن كتاب لأعرف إن كان متاحًا.", en: "As a member I want to search for a book so that I know whether it is available." },
  { id: "US-02", fr: ["FR-03", "FR-06"], pts: 5, ar: "بصفتي عضوًا أريد استعارة كتاب متاح ومتابعة إعاراتي.", en: "As a member I want to borrow an available book and follow my loans." },
  { id: "US-03", fr: ["FR-04", "FR-07"], pts: 5, ar: "بصفتي أمين مكتبة أريد تسجيل الإرجاع وإدارة الكتب.", en: "As a librarian I want to record returns and manage books." },
  { id: "US-04", fr: ["FR-05"], pts: 3, ar: "بصفتي عضوًا أريد تذكيرًا قبل موعد الإرجاع.", en: "As a member I want a reminder before the due date." },
  { id: "US-05", fr: ["FR-08"], pts: 2, ar: "بصفتي أمين مكتبة أريد تقرير المتأخرات.", en: "As a librarian I want an overdue report." },
];
export const SPRINTS = [
  { id: "S1", ar: "البحث والفهرس", en: "Catalogue and search", stories: ["US-01"] },
  { id: "S2", ar: "الإعارة", en: "Loans", stories: ["US-02", "US-04"] },
  { id: "S3", ar: "الإدارة والتقارير", en: "Administration and reports", stories: ["US-03", "US-05"] },
];
// level: unit | integration | system | acceptance | inspection. technique: EP, BVA, DT, ST (state transition),
// UC (use-case scenario), WB (white box), PERF, SEC, USAB, COMPAT, INSP. fr / nfr: what it verifies.
export const TESTS = [
  { id: "TC-01", level: "system", technique: "EP", fr: ["FR-01"], ar: "البحث بعنوان موجود وغير موجود وفارغ.", en: "Search with an existing, a missing and an empty title." },
  { id: "TC-02", level: "system", technique: "UC", fr: ["FR-02"], ar: "عرض تفاصيل كتاب متاح وغير متاح.", en: "Show an available and an unavailable book." },
  { id: "TC-03", level: "integration", technique: "DT", fr: ["FR-03"], ar: "قواعد قبول الإعارة: التوفر والحد الأقصى والمتأخرات.", en: "Loan acceptance rules: availability, limit, overdue items." },
  { id: "TC-04", level: "integration", technique: "ST", fr: ["FR-04"], ar: "انتقالات حالة الإعارة حتى الإرجاع.", en: "Loan state transitions up to return." },
  { id: "TC-05", level: "unit", technique: "BVA", fr: ["FR-05"], ar: "حساب موعد التذكير عند حدود اليومين.", en: "Reminder date at the two-day boundary." },
  { id: "TC-06", level: "system", technique: "UC", fr: ["FR-06"], ar: "عرض الإعارات الحالية والسابقة.", en: "List current and past loans." },
  { id: "TC-07", level: "system", technique: "EP", fr: ["FR-07"], ar: "إضافة كتاب ببيانات صحيحة وناقصة.", en: "Add a book with valid and incomplete data." },
  { id: "TC-08", level: "acceptance", technique: "UC", fr: ["FR-08"], ar: "تصدير تقرير المتأخرات ومطابقته.", en: "Export the overdue report and reconcile it." },
  { id: "TC-09", level: "system", technique: "PERF", nfr: ["NFR-01"], ar: "اختبار حمل البحث بخمسين مستخدمًا.", en: "Search load test with 50 users.", result: { ar: "ناجح: متوسط 0.6 ثانية", en: "passed: 0.6 s average" }, evidence: "k6 run 2026-03-20" },
  { id: "TC-10", level: "system", technique: "SEC", nfr: ["NFR-03"], ar: "تقييد محاولات الدخول ومحاولة الوصول لإعارات عضو آخر.", en: "Sign-in rate limit and access to another member's loans." },
  { id: "TC-11", level: "acceptance", technique: "USAB", nfr: ["NFR-04"], ar: "عضو جديد يستعير كتابًا دون مساعدة.", en: "A new member borrows a book unaided." },
  { id: "TC-12", level: "system", technique: "COMPAT", nfr: ["NFR-05"], ar: "مصفوفة المتصفحات والأجهزة.", en: "Browser and device matrix." },
  { id: "TC-13", level: "inspection", technique: "INSP", nfr: ["NFR-02"], ar: "مراجعة إعداد المراقبة وخطة النسخ الاحتياطي.", en: "Review of monitoring set-up and backup plan." },
];

// Worked black-box examples for the testing chapter: input ranges (equivalence classes and boundaries), one decision
// table from a real business rule (rules: [condition values true/false/null = any, action index]). The state-transition
// example uses TESTDESIGN.states when given, otherwise the first machine in STATES.
export const TESTDESIGN = {
  ranges: [
    { fr: "FR-03", var: { ar: "عدد الإعارات المفتوحة قبل الطلب", en: "Open loans before the request" }, min: 0, max: 2 },
    { fr: "FR-01", var: { ar: "طول نص البحث بالحروف", en: "Search text length (characters)" }, min: 2, max: 100 },
  ],
  decision: {
    fr: "FR-03", tc: "TC-03", title: { ar: "جدول قرار قبول الإعارة", en: "Decision table: loan acceptance" },
    conditions: [{ ar: "العضوية نشطة", en: "Membership active" }, { ar: "توجد نسخة متاحة", en: "A copy is available" }, { ar: "الإعارات المفتوحة أقل من 3", en: "Open loans below 3" }, { ar: "لا توجد إعارة متأخرة", en: "No overdue loan" }],
    actions: [{ ar: "قبول الإعارة", en: "Accept the loan" }, { ar: "رفض مع ذكر السبب", en: "Reject with the reason" }],
    rules: [[[true, true, true, true], 0], [[false, null, null, null], 1], [[true, false, null, null], 1], [[true, true, false, null], 1], [[true, true, true, false], 1]],
  },
};

// ---------------------------------------------------------------- Inputs the calculations need
// Every value carries its basis: where it comes from, or "assumed: why". Chapters print the basis next to the number.
export const ASSUMPTIONS = {
  projectStart: "2026-02-01",                    // first day of activity A
  calendarDays: false,                           // false: durations are working days, weekends below are skipped when dating the plan
  weekend: [5, 6],                               // days off (0 = Sunday … 6 = Saturday); Egypt: Friday + Saturday
  locPerFp: { v: 53, basis: { ar: "افتراض: متوسط لغات الويب (JavaScript/TypeScript)", en: "assumed: web-language average (JavaScript/TypeScript)" } },
  gsc: { v: [3, 1, 3, 2, 2, 5, 4, 3, 1, 2, 2, 3, 1, 3], basis: { ar: "تقدير الفريق لكل خاصية من 0 إلى 5", en: "team rating of each characteristic, 0–5" } },
  cocomoMode: "organic",                         // organic | semidetached | embedded
  // reuse (optional): share of new vs adapted code and the adaptation factors (COCOMO AAF)
  reuse: { newShare: 0.6, adaptedShare: 0.4, DM: 0.1, CM: 0.2, IM: 0.3, basis: { ar: "افتراض: مكتبات وقوالب جاهزة", en: "assumed: frameworks and scaffolding" } },
  drivers: { RELY: "N", DATA: "N", CPLX: "N", TIME: "N", STOR: "N", VIRT: "L", TURN: "L", ACAP: "N", AEXP: "L", PCAP: "N", VEXP: "N", LEXP: "N", MODP: "H", TOOL: "H", SCED: "N" },
  costPerPM: { v: 1500, currency: "USD", basis: { ar: "افتراض: تكلفة شهر العمل للفرد", en: "assumed: loaded cost of one person-month" } },
  team: { size: 4, availability: 0.6, basis: { ar: "افتراض: نسبة الوقت المخصص للمشروع", en: "assumed: share of time spent on the project" } },
  ev: { bac: 12000, statusDay: 30, pct: { A: 1, B: 1, C: 1, D: 0.9, E: 0.7 }, acFactor: 1.08, basis: { ar: "قيم توضيحية لحالة المشروع في اليوم 30", en: "illustrative status on day 30" } },
  availabilityTarget: 99.5,
  backup: { rpoHours: 24, rtoHours: 4, keepDays: 30, basis: { ar: "افتراض: نسخة ليلية", en: "assumed: nightly backup" } },
  reliability: { mttf: 720, mttr: 1, basis: { ar: "افتراض توضيحي (ساعات)", en: "assumed, illustrative (hours)" } },
  defects: null,                                 // { pre: 40, post: 3, basis: … } from the defect log; null → the metrics are defined with targets, "not measured yet"
  growth: { a: 60, b: 0.2, weeks: 12, basis: { ar: "معاملات توضيحية لنموذج Goel–Okumoto", en: "illustrative Goel–Okumoto parameters" } },
  // A real function from the project for cyclomatic complexity and Halstead (keep it 10–30 lines). null → skipped.
  codeSample: {
    name: "canBorrow",
    file: "lib/loans.ts",
    // cfg: the flow graph drawn in the testing chapter — V(G) is checked both ways (E − N + 2 and P + 1).
    cfg: {
      nodes: ["D1", "N2", "D2", "N3", "N4", "D3", "N5", "D4", "N6", "N7", "X"],
      edges: [["D1", "N2"], ["D1", "D2"], ["N2", "X"], ["D2", "N3"], ["D2", "N4"], ["N3", "X"], ["N4", "D3"], ["D3", "N5"], ["D3", "D4"], ["N5", "X"], ["D4", "N6"], ["D4", "N7"], ["N6", "X"], ["N7", "X"]],
    },
    code: `function canBorrow(member, book, today) {
  if (!member.active) return "INACTIVE";
  if (book.copies === 0) return "UNAVAILABLE";
  const open = member.loans.filter((l) => !l.returnedAt);
  if (open.length >= 3) return "LIMIT";
  if (open.some((l) => l.dueAt < today)) return "OVERDUE";
  return "OK";
}`,
  },
};

// ---------------------------------------------------------------- Source contradictions (Appendix B; optional)
// When the document is built from an earlier report, every conflict between parts of it (or between it and the code)
// is recorded here with the decision taken. Page numbers are the PRINTED page numbers of the source. Row:
// { id: "RC-01", kind: "conflict" | "gap" | "excluded", source: { ar, en }, page: "14, 38", conflict: { ar, en }, decision: { ar, en } }
export const RECON = [];

// ---------------------------------------------------------------- Computed numbers
// `node data/compute.mjs` (run by make.mjs) derives every number from the registries above and writes numbers.json.
// Chapters read the results here — never type a computed number into a chapter.
import { existsSync as _ex, readFileSync as _rf } from "node:fs";
const _nf = new URL("./numbers.json", import.meta.url);
export const N = _ex(_nf) ? JSON.parse(_rf(_nf, "utf8")) : null;
