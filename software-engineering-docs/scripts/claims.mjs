// node claims.mjs <lang> [--all] — does the built document claim practices the project does not have?
// Reads se-<lang>.html, drops text marked as theory, plan or recommendation (data-theory / data-plan, from _lib's
// theory() / plan() / asBuilt()), headings, captions and the contents lists, then looks for phrases that name a
// practice. A phrase whose PRACTICES key (data/model.mjs) is null or missing is a false claim: it is printed with its
// context and the script exits 1, so make.mjs stops. Fix it by writing the sentence with asBuilt()/plan(), marking a
// general explanation with theory(), or (when the project does have it) recording the evidence in PRACTICES.
// --all also lists phrases whose practice exists (to review the evidence). Arabic and English phrases are both checked.
import { existsSync, writeFileSync } from "node:fs";
import { launch } from "./browser.mjs";

const lang = process.argv[2] ?? "ar", all = process.argv.includes("--all");
const file = `se-${lang}.html`;
if (!existsSync(file)) { console.log(`claims: ${file} not found (run make.mjs first)`); process.exit(1); }
const M = await import(`${new URL("data/model.mjs", import.meta.url).href}?${Date.now()}`);
const PR = M.PRACTICES ?? {}, API = M.PROJECT?.api ?? {};
const present = (v) => v !== undefined && v !== null && v !== false && v !== "";

// key → phrases (regex sources, case-insensitive). Keep them specific: a phrase must mean "this project does X".
const RULES = {
  git: ["Git repository", String.raw`\bgit (?:history|log|tags?)\b`, "مستودع Git", "مستودع الكود", "سجل Git"],
  ci: [String.raw`\bCI\b(?!-\d)`, "continuous integration", String.raw`\bpipeline\b`, "GitHub Actions", "GitLab CI", "Jenkins", "التكامل المستمر", "خط التكامل"],
  cd: ["continuous (?:deployment|delivery)", String.raw`deploy(?:s|ed)? automatically`, "automatic(?:ally)? deploy", "النشر المستمر", "التسليم المستمر", "النشر التلقائي"],
  staging: [String.raw`\bstaging\b`, "pre-production", "بيئة التجهيز", "ما قبل الإنتاج"],
  branching: ["pull request", "merge request", String.raw`merged? into (?:the )?main`, "feature branch", "طلب دمج", "طلبات الدمج", "يُدمج في الفرع الرئيسي", "الدمج في الفرع الرئيسي"],
  codeReview: ["code review", String.raw`reviewed by (?:another|a second)`, "مراجعة الكود", "مراجعة الشيفرة", "مراجَع من"],
  lint: [String.raw`\blint(?:er|ers|ing)?\b`, "ESLint", "Pylint", "RuboCop", "أداة فحص", "أدوات الفحص"],
  format: ["Prettier", String.raw`\bformatter\b`, "Black formatter"],
  autoTests: [String.raw`automated (?:unit )?tests?`, "test suite", String.raw`npm (?:run )?test`, "اختبارات آلية", "الاختبارات الآلية", "تُشغَّل الاختبارات آليًا"],
  e2e: ["end-to-end", String.raw`\bE2E\b`, "Cypress", "من طرف إلى طرف"],
  coverage: ["code coverage", "coverage report", "تقرير التغطية", "تغطية الكود"],
  envExample: [String.raw`\.env\.example`],
  secretsStore: [String.raw`secrets? manager`, String.raw`\bvault\b`, "مدير الأسرار", "خزنة الأسرار"],
  monitoring: ["uptime monitor", "error monitoring", "Sentry", String.raw`\balert(?:s|ing)\b`, "مراقبة الإتاحة", "تنبيهات"],
  structuredLogs: [String.raw`structured logs?`, String.raw`JSON logs?`, String.raw`request id`, "سجلات منظمة", "بصيغة منظمة"],
  backups: [String.raw`automated backups?`, String.raw`nightly backups?`, "daily backup", "نسخ احتياطي آلي", "نسخة احتياطية ليلية", "نسخة ليلية"],
  inputValidation: [String.raw`\bzod\b`, String.raw`\bJoi\b`, "schema validation", "validated on the server", "التحقق من المدخلات في الخادم"],
  ownershipChecks: ["ownership check", "object-level authori[sz]ation", "التحقق من ملكية"],
  rateLimit: [String.raw`rate[- ]limit`, String.raw`\b429\b`, "Too Many Requests", "تحديد معدل", "حد أقصى للطلبات"],
  csrf: [String.raw`\bCSRF\b`],
  transactions: [String.raw`(?:database|one|a single|in a) transaction`, "داخل معاملة", "معاملة واحدة", "معاملة قاعدة البيانات"],
  auditLog: [String.raw`audit (?:log|trail)`, "سجل التدقيق", "سجل المراجعة"],
  privacyPolicy: ["privacy policy", "سياسة الخصوصية"],
  dataExport: [String.raw`(?:data|account) export`, String.raw`export (?:their|his|her|your) (?:own )?data`, "تصدير بيانات"],
  accountDeletion: ["account deletion", String.raw`delete (?:their|his|her|your) account`, "حذف الحساب"],
  marketingConsent: [String.raw`opt[- ]out`, "marketing consent", "unsubscribe", "إلغاء الاشتراك", "الموافقة التسويقية"],
  "api.pagination": [String.raw`\?page=`, String.raw`\bpagination\b`, "ترقيم الصفحات", "تقسيم النتائج إلى صفحات"],
  "api.errorFormat": ["error format", "error body", "صيغة الخطأ", "صيغة موحدة للأخطاء"],
  "api.versioning": [String.raw`/v1\b`, "API version", "إصدار الواجهة البرمجية"],
};
// Requirements, use cases, tests, risks and stories say what the system must do, not what exists: their own text is
// not a claim. Collect every string in those registries and blank it out of the blocks before matching.
const texts = new Set();
const collect = (x) => { if (typeof x === "string") { if (x.length > 12 && /\s/.test(x.trim())) texts.add(x.replace(/\s+/g, " ").trim()); } else if (Array.isArray(x)) x.forEach(collect); else if (x && typeof x === "object") Object.values(x).forEach(collect); };
["FR", "NFR", "UC", "TESTS", "RISKS", "STORIES", "TESTDESIGN"].forEach((n) => collect(M[n]));
// evidence recorded in the model is what backs a fact, and assumptions are stated as such: neither is a claim
collect(M.PRACTICES); collect(M.PROJECT?.api); collect(M.PROJECT?.assumptions);
const registry = [...texts].sort((a, b) => b.length - a.length);
const unregistered = (text) => { let s = text; for (const r of registry) if (s.includes(r)) s = s.split(r).join(" "); return s; };
// A planned environment named as a place («الاختبار» in quotes, "خادم الاختبار", "QA environment") is a staging claim too.
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const e of (M.PROJECT?.environments ?? []).filter((x) => x.planned)) {
  if (e.ar) RULES.staging.push(`خادم\\s*«?${esc(e.ar)}»?`, `«${esc(e.ar)}»`);
  if (e.en && !/^(?:test|testing|dev|development)$/i.test(e.en)) RULES.staging.push(`\\b${esc(e.en)} (?:environment|server)`);
}
const hasKey = (key) => (key.startsWith("api.") ? present(API[key.slice(4)]) : present(PR[key]));

const browser = await launch();
const page = await (await browser.newContext()).newPage();
await page.goto(new URL(file, import.meta.url).href);
const blocks = await page.evaluate(() => {
  document.querySelectorAll("[data-theory],[data-plan],h1,h2,h3,h4,h5,h6,figcaption,caption,th.tcap,.toc,.lof,.lot,.cover,.running,.wm,script,style,svg,pre.code").forEach((e) => e.remove());
  return [...document.querySelectorAll("p,li,td,th,.note,.tip,.tile")].filter((e) => !e.querySelector("p,li,td,th")).map((e) => e.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
});
await browser.close();

const hits = [];
for (const [key, phrases] of Object.entries(RULES)) {
  const re = new RegExp(phrases.join("|"), "i");
  for (const raw of blocks) {
    const text = unregistered(raw); const m = re.exec(text); if (!m) continue;
    const ok = hasKey(key); if (ok && !all) continue;
    const at = Math.max(0, m.index - 70);
    hits.push({ key, ok, phrase: m[0], context: `${at ? "…" : ""}${text.slice(at, m.index + m[0].length + 70)}${m.index + m[0].length + 70 < text.length ? "…" : ""}` });
  }
}
const bad = hits.filter((h) => !h.ok);
writeFileSync(`claims-${lang}.json`, JSON.stringify(hits, null, 1));
if (bad.length) {
  console.log(`CLAIMS ${lang}: ${bad.length} mention(s) of practices the project does not have (PRACTICES says null):`);
  bad.slice(0, 200).forEach((h) => console.log(`- [${h.key}] "${h.phrase}": ${h.context}`));
  console.log("Write each as asBuilt()/plan() (a recommendation), mark general explanations with theory(), or record the evidence in PRACTICES if it really exists.");
  process.exitCode = 1;
} else console.log(`claims ${lang}: OK${all ? ` (${hits.length} mentions of practices that exist)` : ""}`);
