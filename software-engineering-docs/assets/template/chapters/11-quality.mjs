// Chapter 11 — Software quality management. Built from NFR (ISO/IEC 25010 targets), PROJECT.stack (coding standards),
// N.quality (defect density, DRE), N.trace (requirement test coverage) and N.reliability (availability) for the composite
// quality index. A writer customises the NFRs and ASSUMPTIONS.defects (real defect counts replace the illustrative ones).
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { ASSUMPTIONS as AS, FR, N, NFR, OWNERS, PROJECT as P, TESTS } from "../data/model.mjs";
import { asBuilt, chap, evidenceOf, has, ids, illustrative, lcFirst, leadKey, leadRole, plan, theory } from "./_lib.mjs";

// ISO/IEC 25010 product quality characteristics and the NFR categories that belong to each.
const ISO = [
  { key: "functional", icon: "check", cats: [], ar: "الملاءمة الوظيفية", en: "Functional suitability", what: { ar: "اكتمال الوظائف وصحتها وملاءمتها", en: "Completeness, correctness and appropriateness of functions" } },
  { key: "performance", icon: "rocket", cats: ["performance", "scalability"], ar: "كفاءة الأداء", en: "Performance efficiency", what: { ar: "زمن الاستجابة واستهلاك الموارد والسعة", en: "Response time, resource use and capacity" } },
  { key: "compatibility", icon: "link", cats: ["compatibility"], ar: "التوافق", en: "Compatibility", what: { ar: "التعايش والتشغيل البيني مع الأنظمة الأخرى", en: "Co-existence and interoperability with other systems" } },
  { key: "usability", icon: "user", cats: ["usability", "accessibility"], ar: "قابلية الاستخدام", en: "Usability", what: { ar: "سهولة التعلم والتشغيل والحماية من الأخطاء وإتاحة الوصول", en: "Learnability, operability, error protection and accessibility" } },
  { key: "reliability", icon: "shield", cats: ["reliability", "availability"], ar: "الاعتمادية", en: "Reliability", what: { ar: "النضج والإتاحة وتحمل الأعطال وقابلية الاستعادة", en: "Maturity, availability, fault tolerance and recoverability" } },
  { key: "security", icon: "lock", cats: ["security", "legal"], ar: "الأمن", en: "Security", what: { ar: "السرية والسلامة وعدم الإنكار والمساءلة والموثوقية", en: "Confidentiality, integrity, non-repudiation, accountability, authenticity" } },
  { key: "maintainability", icon: "wrench", cats: ["maintainability"], ar: "قابلية الصيانة", en: "Maintainability", what: { ar: "النمطية وإعادة الاستخدام وقابلية التحليل والتعديل والاختبار", en: "Modularity, reusability, analysability, modifiability, testability" } },
  { key: "portability", icon: "globe", cats: ["portability"], ar: "قابلية النقل", en: "Portability", what: { ar: "التكيّف وسهولة التثبيت والاستبدال", en: "Adaptability, installability and replaceability" } },
];

export default {
  title: { ar: "إدارة جودة البرمجيات", en: "Software Quality Management" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr;
    const q = N.quality;
    const nfrOf = (c) => NFR.filter((n) => c.cats.includes(n.cat)).map((n) => n.id);
    const attrRows = ISO.map((c) => [t({ ar: c.ar, en: c.en }), t(c.what), c.key === "functional"
      ? t({ ar: `${FR.length} متطلبًا وظيفيًا`, en: `${FR.length} functional requirements` }) : (nfrOf(c).length ? ids(k, nfrOf(c)) : "—")]);
    const uncovered = ISO.filter((c) => c.key !== "functional" && !nfrOf(c).length);
    // defect metrics: real counts (ASSUMPTIONS.defects), or illustrative counts only when a size estimate (KLOC) exists to
    // relate them to; otherwise the metrics are defined with their targets and "not measured yet", never an invented value
    const hasDD = q?.DD !== null && q?.DD !== undefined;
    const defectsShown = !!AS.defects || hasDD;
    // planned versus run: a test counts as run only with evidence and not marked planned
    const ran = (x) => !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result);
    const anyRun = TESTS.some(ran);
    // composite quality index: equal weights of defect removal, requirement test coverage and availability
    const covered = (N.trace?.frTested ?? 0) + (N.trace?.nfrTested ?? 0), totalReq = FR.length + NFR.length;
    const covPct = Math.round((covered / Math.max(1, totalReq)) * 100);
    const plannedTag = anyRun ? { ar: "", en: "" } : { ar: "، وكلها مخططة لم تُنفَّذ بعد", en: "; all of them planned, none run yet" };
    const S = [
      ...(defectsShown ? [{ id: "S_DD", ar: "كفاءة إزالة العيوب", en: "Defect removal efficiency", v: q.DRE / 100, src: { ar: `${L(`DRE = ${q.DRE}%`)}${q.illustrative ? ` (${t(illustrative)})` : ""}`, en: `DRE = ${q.DRE}%${q.illustrative ? ` (${t(illustrative)})` : ""}` } }] : []),
      { id: "S_cov", ar: "تغطية المتطلبات بحالات الاختبار", en: "Requirement coverage by test cases", v: totalReq ? covered / totalReq : 0, src: { ar: `${covered} من ${totalReq} متطلبًا لها حالة اختبار${plannedTag.ar}`, en: `${covered} of ${totalReq} requirements have a test case${plannedTag.en}` } },
      ...(N.reliability ? [{ id: "S_rel", ar: "الإتاحة المتوقعة", en: "Expected availability", v: N.reliability.A / 100, src: { ar: `${L(`A = MTTF / (MTTF + MTTR) = ${N.reliability.A}%`)} (${t(illustrative)})`, en: `A = MTTF / (MTTF + MTTR) = ${N.reliability.A}% (${t(illustrative)})` } }] : []),
    ];
    // CMMI level-2 process areas this project shows evidence of (the rest are recommended)
    const L2 = [
      [{ ar: "إدارة المتطلبات", en: "requirements management" }, FR.length > 0 && (!!chap(k, "03-requirements") || !!chap(k, "A-traceability"))],
      [{ ar: "تخطيط المشروع ومتابعته", en: "project planning and monitoring" }, !!N.cpm],
      [{ ar: "إدارة الإعدادات", en: "configuration management" }, has("git")],
      [{ ar: "ضمان الجودة", en: "quality assurance" }, has("codeReview") || has("lint") || has("autoTests")],
      [{ ar: "القياس والتحليل", en: "measurement and analysis" }, !!AS.defects],
    ];
    const l2in = L2.filter(([, ok]) => ok).map(([n]) => n), l2out = L2.filter(([, ok]) => !ok).map(([n]) => n);
    const jn = (xs, lang) => (xs.length < 2 ? xs.map((x) => x[lang]).join("") : lang === "ar" ? `${xs.slice(0, -1).map((x) => x.ar).join("، ")} و${xs.at(-1).ar}` : `${xs.slice(0, -1).map((x) => x.en).join(", ")} and ${xs.at(-1).en}`);
    const hasStandards = has("lint") || has("format") || has("codeReview");
    const notYet = t({ ar: "لم يُقس بعد", en: "not measured yet" });
    const policy = plan({ ar: "وسياسة الجودة المقترحة لهذا المشروع: لا يُعد أي متطلب منجزًا إلا إذا كان له اختبار ناجح، ولا يُطلق إصدار إلا بعد اجتياز بوابة الجودة الخاصة به.", en: "The quality policy proposed for this project: no requirement is done until it has a passing test, and no release ships until it passes its quality gate." });
    const scrum = ["scrum", "hybrid"].includes(P.process?.model);
    const extSystems = (P.architecture?.components ?? []).some((c) => c.external);
    const QI = S.reduce((s, x) => s + x.v, 0) / S.length;
    const r2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
    // as built: tools and processes are stated only when PRACTICES has them, with their evidence
    const isLatin = (x) => /^[\x00-\x7F]*$/.test(String(x));
    const evd = (key) => { const e = evidenceOf(key); return e ? { ar: isLatin(e.ar) ? L(e.ar) : e.ar, en: e.en } : null; };
    const evIn = (key) => { const e = evd(key); return e ? { ar: ` (${e.ar})`, en: ` (${e.en})` } : { ar: "", en: "" }; };
    const status = (ok) => (ok ? `<span class="pill lo">${t({ ar: "قائم", en: "In place" })}</span>` : `<span class="pill md">${t({ ar: "موصى به", en: "Recommended" })}</span>`);
    const lead = leadRole();
    const qaKey = Object.keys(OWNERS ?? {}).find((x) => x !== leadKey() && /\b(qa|quality|test)/i.test(`${x} ${OWNERS[x].en}`));
    const qa = qaKey ? OWNERS[qaKey] : null;
    const leadQa = qa ? { ar: `${lead.ar} و${qa.ar}`, en: `${lead.en} and ${lcFirst(qa.en)}` } : lead;
    const baKey = Object.keys(OWNERS ?? {}).find((x) => /\b(ba|analyst)/i.test(`${x} ${OWNERS[x].en}`));
    const analystQa = baKey ? (qa ? { ar: `${OWNERS[baKey].ar} و${qa.ar}`, en: `${OWNERS[baKey].en} and ${lcFirst(qa.en)}` } : { ar: OWNERS[baKey].ar, en: OWNERS[baKey].en }) : leadQa;
    const tester = qa ? { ar: qa.ar, en: qa.en } : { ar: "الفريق", en: "Team" };
    const tools = [has("lint") && "lint", has("format") && "format"].filter(Boolean);
    const toolNames = tools.map((x) => evd(x)).filter(Boolean);
    const ciAdvice = plan({ ar: "ويُوصى بتشغيلها في مسار تكامل مستمر حتى لا تعتمد على الذاكرة.", en: "Recommended: run them in a continuous-integration pipeline so they do not depend on memory." });
    const enforce = tools.length
      ? { ar: `ويُفحص جزء منها آليًا ${toolNames.length > 1 ? "بالأداتين" : "بالأداة"} ${toolNames.map((x) => x.ar).join(" و")} ${toolNames.length > 1 ? "المعدّتين" : "المعدّة"} في المشروع${has("ci") ? ` في مسار التكامل المستمر${evIn("ci").ar}.` : `. ${ciAdvice.ar}`}`,
          en: `Part of them is checked automatically by ${toolNames.map((x) => x.en).join(" and ")}, configured in the project${has("ci") ? `, in the continuous-integration pipeline${evIn("ci").en}.` : `. ${ciAdvice.en}`}` }
      : plan({ ar: "ويُوصى بفرض أغلبها آليًا بأداة تحليل وأداة تنسيق في مسار تكامل مستمر حتى لا تعتمد على الذاكرة؛ ولا توجد أي منها في المشروع بعد.", en: "Recommended: enforce most of them automatically with a linter and a formatter in a continuous-integration pipeline so they do not depend on memory; the project has neither yet." });
    const reviewPolicy = asBuilt("codeReview",
      { ar: "ولا يُعتمد أي تغيير في الكود إلا بعد مراجعته من عضو آخر في الفريق.", en: "No code change is accepted until another team member has reviewed it." },
      { ar: "ويُوصى بألا يُعتمد أي تغيير في الكود إلا بعد مراجعته من عضو آخر في الفريق.", en: "Recommended: no code change is accepted until another team member has reviewed it." });
    const reviewAct = asBuilt("codeReview", { ar: `مراجعة كل تغيير في الكود${evIn("codeReview").ar}`, en: `Review of every code change${evIn("codeReview").en}` }, { ar: "يُوصى بمراجعة كل تغيير في الكود", en: "Recommended: review of every code change" });
    const lintAct = asBuilt("lint", { ar: `التحليل الآلي للكود${evIn("lint").ar}`, en: `static code analysis${evIn("lint").en}` }, { ar: "ويُوصى بالتحليل الآلي للكود", en: "recommended: static code analysis" });

    return [
      k.p({
        ar: "يحدد هذا الفصل كيف تُضمن جودة النظام: مفهوم الجودة وسياستها، والخصائص المستهدفة وفق المواصفة ISO/IEC 25010، وخطة ضمان الجودة، والمراجعات الفنية ومعايير كتابة الكود، ونماذج نضج العمليات، ومقاييس الجودة، ومعايير الاكتمال وبوابات الجودة.",
        en: "This chapter sets out how the quality of the system is assured: the quality concept and policy, the target characteristics according to ISO/IEC 25010, the quality assurance plan, technical reviews and coding standards, process maturity models, quality metrics, the definition of done and the quality gates.",
      }),

      k.section({ ar: "مفاهيم الجودة وسياستها", en: "Quality concepts and policy" }),
      k.p({
        ar: `جودة البرمجيات هي مدى مطابقة المنتج لمتطلباته الصريحة وتوقعات مستخدميه الضمنية. ${t(policy)} ${t(reviewPolicy)}`,
        en: `Software quality is the degree to which a product meets its stated requirements and its users' implicit expectations. ${t(policy)} ${t(reviewPolicy)}`,
      }),
      k.table({
        caption: { ar: "مصطلحات الجودة الأساسية", en: "Key quality terms" }, id: "c11-terms", cls: "small", widths: ["26%", "74%"],
        head: [{ ar: "المصطلح", en: "Term" }, { ar: "المعنى", en: "Meaning" }],
        rows: [
          [{ ar: "التحقق (Verification)", en: "Verification" }, { ar: "هل نبني المنتج بطريقة صحيحة؟ مطابقة كل مخرج لمواصفته (مراجعات، فحوص، اختبار وحدات).", en: "Are we building the product right? Each output matches its specification (reviews, inspections, unit tests)." }],
          [{ ar: "المصادقة (Validation)", en: "Validation" }, { ar: "هل نبني المنتج الصحيح؟ تلبية المنتج لحاجة المستخدم الفعلية (اختبار القبول).", en: "Are we building the right product? The product meets the user's real need (acceptance testing)." }],
          [{ ar: "الخطأ (Error)", en: "Error" }, { ar: "فعل بشري خاطئ ينتج عنه عيب.", en: "A human mistake that introduces a defect." }],
          [{ ar: "العيب (Defect)", en: "Defect / fault" }, { ar: "خلل في الكود أو المستند قد يسبب إخفاقًا.", en: "A flaw in code or a document that may cause a failure." }],
          [{ ar: "الإخفاق (Failure)", en: "Failure" }, { ar: "انحراف سلوك النظام أثناء التشغيل عن المتوقع.", en: "The running system behaves differently from what is expected." }],
          [{ ar: "تكلفة الجودة", en: "Cost of quality" }, { ar: "تكلفة الوقاية والتقييم مضافًا إليها تكلفة الإخفاق الداخلي والخارجي؛ وكلما اكتُشف العيب مبكرًا قلت تكلفته.", en: "Prevention and appraisal cost plus internal and external failure cost; the earlier a defect is found, the cheaper it is." }],
        ],
      }),

      k.sub({ ar: "ضمان الجودة مقابل ضبط الجودة", en: "Quality assurance versus quality control" }),
      k.table({
        caption: { ar: "مقارنة ضمان الجودة وضبط الجودة", en: "Quality assurance compared with quality control" }, id: "c11-qaqc", cls: "small", widths: ["22%", "39%", "39%"],
        head: [{ ar: "الجانب", en: "Aspect" }, { ar: "ضمان الجودة (QA)", en: "Quality assurance (QA)" }, { ar: "ضبط الجودة (QC)", en: "Quality control (QC)" }],
        rows: [
          [{ ar: "التركيز", en: "Focus" }, { ar: "العملية", en: "The process" }, { ar: "المنتج", en: "The product" }],
          [{ ar: "الهدف", en: "Goal" }, { ar: "منع العيوب", en: "Prevent defects" }, { ar: "اكتشاف العيوب", en: "Find defects" }],
          [{ ar: "التوقيت", en: "Timing" }, { ar: "طوال دورة الحياة", en: "Throughout the life cycle" }, { ar: "بعد إنتاج المخرج", en: "After an output is produced" }],
          [{ ar: "أمثلة", en: "Examples" }, { ar: "المعايير والمراجعات والتدقيق وتحسين العملية", en: "Standards, reviews, audits, process improvement" }, { ar: "الاختبار والفحص وقياس العيوب", en: "Testing, inspection, defect measurement" }],
        ],
      }),

      k.section({ ar: "خصائص الجودة المستهدفة", en: "Target quality attributes" }),
      k.p({
        ar: `يعتمد المشروع نموذج جودة المنتج في المواصفة ISO/IEC 25010 بخصائصه الثماني، ويربط كل خاصية بالمتطلبات غير الوظيفية التي تحدد هدفها القابل للقياس${chap(k, "03-requirements") ? ` (${chap(k, "03-requirements")})` : ""}.`,
        en: `The project adopts the ISO/IEC 25010 product quality model and its eight characteristics, and links each one to the non-functional requirements that set its measurable target${chap(k, "03-requirements") ? ` (${chap(k, "03-requirements")})` : ""}.`,
      }),
      D.fig("c11-attr-cards", D.cards(ISO.map((c) => { const n = c.key === "functional" ? FR.length : nfrOf(c).length;
        return { icon: c.icon, title: { ar: c.ar, en: c.en }, text: n ? { ar: `المتطلبات المرتبطة: ${n}`, en: `linked requirements: ${n}` } : { ar: "لا هدف قابلًا للقياس بعد", en: "no measurable target yet" } }; }), { cols: 4, compact: true }),
        { caption: { ar: "خصائص الجودة وفق ISO/IEC 25010 وعدد المتطلبات المرتبطة", en: "ISO/IEC 25010 characteristics and the number of linked requirements" } }),
      k.table({
        caption: { ar: "خصائص الجودة والمتطلبات التي تحدد أهدافها", en: "Quality characteristics and the requirements that set their targets" }, id: "c11-attrs", cls: "small", widths: ["22%", "46%", "32%"],
        head: [{ ar: "الخاصية", en: "Characteristic" }, { ar: "ما تقيسه", en: "What it covers" }, { ar: "المتطلبات", en: "Requirements" }],
        rows: attrRows,
      }),
      uncovered.length ? k.note({
        ar: `لا يحدد نموذج المتطلبات هدفًا قابلًا للقياس للخصائص التالية: ${uncovered.map((c) => c.ar).join("، ")}؛ فإما أن يُضاف لها متطلب غير وظيفي أو يُسجَّل أنها غير جوهرية لهذا النظام.`,
        en: `The requirements set no measurable target for: ${uncovered.map((c) => c.en).join(", ")}. Either a non-functional requirement is added for each, or it is recorded that it is not significant for this system.`,
      }) : "",

      k.section({ ar: "خطة ضمان جودة البرمجيات", en: "Software quality assurance plan" }),
      k.p({
        ar: "تحدد خطة ضمان الجودة (SQA) أنشطة الجودة في كل مرحلة، ومن ينفذها، والمخرج الذي يثبت تنفيذها.",
        en: "The software quality assurance (SQA) plan states the quality activities of each phase, who performs them and the record that proves they were done.",
      }),
      D.fig("c11-sqa", D.flow([
        { title: { ar: "المتطلبات", en: "Requirements" }, text: { ar: "مراجعة المواصفة", en: "Specification review" }, icon: "doc" },
        { title: { ar: "التصميم", en: "Design" }, text: { ar: "مراجعة التصميم", en: "Design review" }, icon: "layers" },
        { title: { ar: "التنفيذ", en: "Construction" }, text: { ar: "مراجعة الكود والتحليل الآلي", en: "Code review and static analysis" }, icon: "code" },
        { title: { ar: "الاختبار", en: "Testing" }, text: { ar: "اختبارات على كل المستويات", en: "Tests at every level" }, icon: "test" },
        { title: { ar: "الإطلاق", en: "Release" }, text: { ar: "بوابة الجودة والتدقيق", en: "Quality gate and audit" }, icon: "rocket" },
      ], { boxH: 74 }), { caption: { ar: "أنشطة ضمان الجودة عبر دورة الحياة", en: "Quality assurance activities across the life cycle" } }),
      k.table({
        caption: { ar: "أنشطة ضمان الجودة ومخرجاتها", en: "Quality assurance activities and their records" }, id: "c11-activities", cls: "small", widths: ["20%", "40%", "20%", "20%"],
        head: [{ ar: "المرحلة", en: "Phase" }, { ar: "النشاط", en: "Activity" }, { ar: "المنفذ", en: "Performed by" }, { ar: "المخرج", en: "Record" }],
        rows: [
          [{ ar: "المتطلبات", en: "Requirements" }, { ar: "مراجعة الوضوح والاتساق وقابلية الاختبار لكل متطلب", en: "Review each requirement for clarity, consistency and testability" }, analystQa, { ar: "محضر المراجعة", en: "Review minutes" }],
          [{ ar: "التصميم", en: "Design" }, { ar: "مراجعة المعمارية ونموذج البيانات مقابل المتطلبات غير الوظيفية", en: "Review the architecture and data model against the non-functional requirements" }, { ar: "الفريق التقني", en: "Technical team" }, { ar: "قائمة ملاحظات التصميم", en: "Design findings list" }],
          [{ ar: "التنفيذ", en: "Construction" }, { ar: `${t(reviewAct)}؛ ${t(lintAct)}`, en: `${t(reviewAct)}; ${t(lintAct)}` }, { ar: "المطورون", en: "Developers" }, has("branching") ? { ar: "سجل طلبات الدمج", en: "Pull-request history" } : { ar: "ملاحظات المراجعة", en: "Review notes" }],
          [{ ar: "الاختبار", en: "Testing" }, { ar: "تنفيذ خطة الاختبار وتسجيل العيوب", en: "Run the test plan and log defects" }, tester, { ar: "تقرير الاختبار", en: "Test report" }],
          [{ ar: "الإطلاق", en: "Release" }, { ar: "التحقق من معايير الخروج وتدقيق الإعدادات", en: "Check exit criteria and audit the configuration" }, leadQa, { ar: "قرار الإطلاق", en: "Release decision" }],
        ],
      }),

      k.section({ ar: "المراجعات الفنية", en: "Technical reviews" }),
      k.p({
        ar: "المراجعة الفنية فحص منظم لمخرج عمل بهدف اكتشاف العيوب قبل انتقالها إلى المرحلة التالية؛ وهي أرخص وسائل إزالة العيوب لأنها تعمل قبل التنفيذ والاختبار. وتختلف أنواعها في درجة الرسمية.",
        en: "A technical review is a structured examination of a work product to find defects before they pass to the next phase; it is the cheapest way to remove defects because it works before construction and testing. Review types differ in formality.",
      }),
      k.table({
        caption: { ar: "أنواع المراجعات الفنية", en: "Types of technical review" }, id: "c11-reviews", cls: "small", widths: ["20%", "16%", "40%", "24%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "الرسمية", en: "Formality" }, { ar: "الوصف", en: "Description" }, { ar: "موضع الاستخدام", en: "Where it applies" }],
        rows: [
          [{ ar: "المراجعة غير الرسمية", en: "Informal review" }, { ar: "منخفضة", en: "Low" }, { ar: "زميل يقرأ المخرج ويعلّق دون إجراءات محددة", en: "A colleague reads the work and comments, with no set procedure" }, { ar: "المسودات الأولى", en: "Early drafts" }],
          [{ ar: "الجولة التوضيحية (Walkthrough)", en: "Walkthrough" }, { ar: "متوسطة", en: "Medium" }, { ar: "يشرح المؤلف مخرجه للفريق لجمع الملاحظات", en: "The author walks the team through the work to collect feedback" }, { ar: "التصميم والواجهات", en: "Design and interfaces" }],
          [{ ar: "مراجعة الأقران", en: "Peer review" }, { ar: "متوسطة", en: "Medium" }, { ar: "زميل يراجع تغيير الكود قبل اعتماده وفق قائمة فحص", en: "A colleague reviews a code change against a checklist before it is accepted" }, asBuilt("codeReview", { ar: `كل تغيير في الكود${evIn("codeReview").ar}`, en: `Every code change${evIn("codeReview").en}` }, { ar: "موصى بها لكل تغيير في الكود", en: "Recommended for every code change" })],
          [{ ar: "الفحص (Inspection)", en: "Inspection" }, { ar: "مرتفعة", en: "High" }, { ar: "عملية بأدوار ومراحل محددة ومقاييس للعيوب", en: "A process with defined roles, stages and defect metrics" }, { ar: "المتطلبات والأجزاء الحرجة", en: "Requirements and critical parts" }],
          [{ ar: "التدقيق (Audit)", en: "Audit" }, { ar: "مرتفعة", en: "High" }, { ar: "تحقق مستقل من الالتزام بالعمليات والمعايير", en: "Independent check of compliance with processes and standards" }, { ar: "قبل الإطلاق", en: "Before release" }],
        ].map(([a, b, c, d], i) => [a, b, theory(t(c)), i === 2 ? d : plan(d)]), // only peer review can be in place (asBuilt); the rest is the recommended use
      }),
      D.fig("c11-inspection", D.flow([
        { title: { ar: "التخطيط", en: "Planning" }, icon: "calendar" }, { title: { ar: "العرض التمهيدي", en: "Overview" }, icon: "eye" },
        { title: { ar: "التحضير الفردي", en: "Preparation" }, icon: "doc" }, { title: { ar: "اجتماع الفحص", en: "Inspection meeting" }, icon: "users" },
        { title: { ar: "إعادة العمل", en: "Rework" }, icon: "wrench" }, { title: { ar: "المتابعة", en: "Follow-up" }, icon: "check" },
      ], { perRow: 6, boxH: 60, fs: 11.5 }), { caption: { ar: "مراحل الفحص الرسمي", en: "Stages of a formal inspection" } }),

      k.section({ ar: "معايير كتابة الكود", en: "Coding standards" }),
      k.p({
        ar: `${hasStandards ? "تُطبَّق معايير موحدة على كل كود المشروع" : t(plan({ ar: "يُوصى بمعايير موحدة لكل كود المشروع", en: "" }))}${P.stack?.length ? ` بتقنياته (${P.stack.map((s) => L(s.tech)).join("، ")})` : ""}. ${t(enforce)}`,
        en: `${hasStandards ? "Uniform standards apply to all of the project's code" : t(plan({ ar: "", en: "Recommended: uniform standards for all of the project's code" }))}${P.stack?.length ? ` across its technologies (${P.stack.map((s) => s.tech).join(", ")})` : ""}. ${t(enforce)}`,
      }),
      k.table({
        caption: { ar: "معايير كتابة الكود وطريقة فرضها", en: "Coding standards and how they are enforced" }, id: "c11-standards", cls: "small", widths: ["17%", "37%", "30%", "16%"],
        head: [{ ar: "المجال", en: "Area" }, { ar: "القاعدة", en: "Rule" }, { ar: "الفرض", en: "Enforcement" }, { ar: "الحالة", en: "Status" }],
        rows: [
          [{ ar: "التسمية", en: "Naming" }, { ar: "أسماء وصفية بنمط ثابت لكل لغة؛ لا اختصارات غامضة", en: "Descriptive names in one style per language; no cryptic abbreviations" },
            asBuilt("codeReview", { ar: `مراجعة الأقران${evIn("codeReview").ar}`, en: `Peer review${evIn("codeReview").en}` }, { ar: "مراجعة الأقران قبل اعتماد التغيير", en: "Peer review before a change is accepted" }), has("codeReview")],
          [{ ar: "التنسيق", en: "Formatting" }, { ar: "منسّق آلي واحد بإعدادات مشتركة", en: "One automatic formatter with shared settings" },
            asBuilt("format", { ar: `أداة آلية${evIn("format").ar}`, en: `Automated${evIn("format").en}` }, { ar: "أداة تنسيق آلية بإعدادات مشتركة", en: "An automatic formatting tool with shared settings" }), has("format")],
          [{ ar: "التحليل الساكن", en: "Static analysis" }, { ar: "لا تحذيرات جديدة من أداة التحليل", en: "No new warnings from static analysis" },
            asBuilt("lint", { ar: `أداة تحليل${evIn("lint").ar}${has("ci") ? " في مسار التكامل المستمر" : ""}`, en: `Analysis tool${evIn("lint").en}${has("ci") ? " in the CI pipeline" : ""}` },
              { ar: "أداة تحليل ساكن، ويُفضَّل تشغيلها في مسار تكامل مستمر", en: "A static-analysis tool, preferably run in a continuous-integration pipeline" }), has("lint")],
          [{ ar: "التعقيد", en: "Complexity" }, { ar: `التعقيد الدوري لكل دالة لا يتجاوز ${L("10")}`, en: "Cyclomatic complexity of each function at most 10" },
            plan({ ar: "قياس آلي للتعقيد (قاعدة في أداة التحليل)", en: "An automated complexity check (a static-analysis rule)" }), false],
          [{ ar: "الأسرار", en: "Secrets" }, { ar: "لا مفاتيح أو كلمات مرور في الكود؛ متغيرات بيئة فقط", en: "No keys or passwords in code; environment variables only" },
            plan({ ar: "فحص آلي للأسرار قبل اعتماد التغيير", en: "An automated secret scan before a change is accepted" }), false],
          [{ ar: "الاختبارات", en: "Tests" }, { ar: "كل دالة منطق أعمال لها اختبار وحدة", en: "Every business-logic function has a unit test" },
            asBuilt("coverage", { ar: `قياس التغطية${evIn("coverage").ar}`, en: `Coverage measured${evIn("coverage").en}` }, { ar: "تقرير التغطية بعد كل تشغيل للاختبارات", en: "A coverage report after every test run" }), has("coverage")],
        ].map(([a, b, c, ok]) => [t(a), ok ? t(b) : t(plan(b)), t(c), status(ok)]), // nothing enforces a recommended rule yet
      }),

      k.section({ ar: "مبادئ إدارة الجودة في ISO 9001", en: "ISO 9001 quality-management principles" }),
      k.p({
        ar: "تقوم المواصفة ISO 9001 على سبعة مبادئ لإدارة الجودة؛ ويوضح الجدول كيف يطبقها المشروع.",
        en: "ISO 9001 rests on seven quality-management principles; the table shows how the project applies them.",
      }),
      k.table({
        caption: { ar: "مبادئ إدارة الجودة وتطبيقها", en: "Quality-management principles and their application" }, id: "c11-iso", cls: "small", widths: ["30%", "70%"],
        head: [{ ar: "المبدأ", en: "Principle" }, { ar: "التطبيق في المشروع", en: "Application in the project" }],
        rows: [
          [{ ar: "التركيز على العميل", en: "Customer focus" }, (M.STORIES ?? []).some((s) => (s.ac ?? []).length)
            ? { ar: "متطلبات مستمدة من المستخدمين ومعايير قبول قابلة للقياس", en: "Requirements drawn from users, with measurable acceptance criteria" }
            : plan({ ar: "يُوصى بمعايير قبول قابلة للقياس لكل متطلب، مستمدة من المستخدمين", en: "Recommended: measurable acceptance criteria for every requirement, drawn from users" })],
          [{ ar: "القيادة", en: "Leadership" }, { ar: `مسؤول واضح عن الجودة (${lead.ar})، ${t(plan({ ar: "ويُوصى بإعلان سياسة الجودة المقترحة في هذا الفصل", en: "" }))}`, en: `A clear owner of quality (${lcFirst(lead.en)}); ${t(plan({ ar: "", en: "adopting the quality policy proposed in this chapter is recommended" }))}` }],
          [{ ar: "إشراك الأفراد", en: "Engagement of people" }, scrum
            ? asBuilt("codeReview", { ar: "مراجعات الأقران والاستعادة في نهاية كل سباق", en: "Peer reviews and a retrospective at the end of each sprint" }, { ar: "الاستعادة في نهاية كل سباق، ويُوصى بمراجعات الأقران للكود", en: "A retrospective at the end of each sprint; peer review of code is recommended" })
            : asBuilt("codeReview", { ar: "مراجعات الأقران لكل تغيير في الكود", en: "Peer review of every code change" }, { ar: "يُوصى بمراجعات الأقران للكود واجتماع استعادة دوري", en: "Recommended: peer review of code and a regular retrospective" })],
          [{ ar: "منهج العمليات", en: "Process approach" }, P.process?.model
            ? { ar: "نموذج عملية موثق ومخرجات محددة لكل مرحلة", en: "A documented process model with defined outputs per phase" }
            : plan({ ar: "يُوصى باختيار نموذج عملية وتوثيقه بمخرجات محددة لكل مرحلة", en: "Recommended: choose and document a process model with defined outputs per phase" })],
          [{ ar: "التحسين", en: "Improvement" }, plan({ ar: "يُوصى بدورة التخطيط والتنفيذ والتحقق والتصحيح على مقاييس الجودة", en: "Recommended: plan–do–check–act on the quality metrics" })],
          [{ ar: "اتخاذ القرار بناءً على الأدلة", en: "Evidence-based decisions" }, plan({ ar: "يُوصى ببناء قرارات الإطلاق على مقاييس العيوب والتغطية", en: "Recommended: base release decisions on defect and coverage metrics" })],
          [{ ar: "إدارة العلاقات", en: "Relationship management" }, extSystems
            ? plan({ ar: "يُوصى بمتابعة مزودي الخدمات الخارجية ومستوى خدمتهم", en: "Recommended: track the external service providers and their service levels" })
            : plan({ ar: "يُوصى بمتابعة مزودي الاستضافة والخدمات التي يعتمد عليها النظام", en: "Recommended: track the hosting and service providers the system depends on" })],
        ],
      }),

      k.section({ ar: "نضج العمليات: CMM وCMMI", en: "Process maturity: CMM and CMMI" }),
      k.p({
        ar: `يصنّف نموذج تكامل نضج القدرات (CMMI) نضج عمليات المؤسسة في خمسة مستويات؛ وكل مستوى يبني على ما قبله. ${l2in.length ? `ومن مجالات عمليات المستوى الثاني الخمسة يُظهر المشروع دليلًا على ${jn(l2in, "ar")}` : "ولا يُظهر المشروع بعد دليلًا على أي من مجالات عمليات المستوى الثاني"}${l2out.length ? `؛ ${t(plan({ ar: `ويُوصى باستكمال ${jn(l2out, "ar")} قبل استهداف المستوى الثالث.`, en: "" }))}` : "."}`,
        en: `Capability Maturity Model Integration (CMMI) ranks an organisation's process maturity in five levels, each building on the one before. ${l2in.length ? `Of the five level-2 process areas, the project shows evidence of ${jn(l2in, "en")}` : "The project shows no evidence yet of any level-2 process area"}${l2out.length ? `; ${t(plan({ ar: "", en: `completing ${jn(l2out, "en")} is recommended before aiming at level 3.` }))}` : "."}`,
      }),
      D.fig("c11-cmm", D.graph({ w: 800, h: 230, maxH: 95,
        nodes: [
          ["1", { ar: "البدائي", en: "Initial" }, { ar: "عمليات غير متوقعة", en: "Unpredictable process" }, "rose"],
          ["2", { ar: "المُدار", en: "Managed" }, { ar: "إدارة على مستوى المشروع", en: "Project-level management" }, "sand"],
          ["3", { ar: "المُعرَّف", en: "Defined" }, { ar: "عملية موحدة للمؤسسة", en: "Organisation-wide standard" }, "sky"],
          ["4", { ar: "المُدار كميًا", en: "Quantitatively managed" }, { ar: "قياس وضبط إحصائي", en: "Measured and controlled" }, "lav"],
          ["5", { ar: "المُحسِّن", en: "Optimising" }, { ar: "تحسين مستمر", en: "Continuous improvement" }, "mint"],
        ].map(([n, title, text, color], i) => ({ id: `l${n}`, x: 10 + i * 156, y: 170 - i * 40, w: 150, h: 56, title: { ar: `${n}. ${title.ar}`, en: `${n}. ${title.en}` }, text, color, bold: n === "2" || n === "3" })),
        edges: [1, 2, 3, 4].map((i) => ({ from: `l${i}`, to: `l${i + 1}`, route: "vh" })),
        mirror: true,
      }), { caption: { ar: "مستويات النضج الخمسة في CMMI", en: "The five CMMI maturity levels" } }),
      k.table({
        caption: { ar: "مستويات CMMI ومجالات العمليات الأساسية", en: "CMMI levels and key process areas" }, id: "c11-cmmi", cls: "small", widths: ["22%", "52%", "26%"],
        head: [{ ar: "المستوى", en: "Level" }, { ar: "مجالات العمليات الأساسية", en: "Key process areas" }, { ar: "الوضع في المشروع", en: "Status in the project" }],
        rows: [
          [{ ar: "2. المُدار", en: "2. Managed" }, { ar: "إدارة المتطلبات، تخطيط المشروع ومتابعته، إدارة الإعدادات، ضمان الجودة، القياس والتحليل", en: "Requirements management, project planning and monitoring, configuration management, quality assurance, measurement and analysis" },
            !l2out.length ? { ar: "مطبق", en: "In place" } : l2in.length ? { ar: `مطبق جزئيًا (${l2in.length} من ${L2.length})`, en: `Partly in place (${l2in.length} of ${L2.length})` } : plan({ ar: "غير مطبق بعد", en: "Not in place yet" })],
          [{ ar: "3. المُعرَّف", en: "3. Defined" }, { ar: "تطوير المتطلبات، الحل التقني، التكامل، التحقق، المصادقة، إدارة المخاطر", en: "Requirements development, technical solution, integration, verification, validation, risk management" }, plan({ ar: "خطوة تالية موصى بها", en: "Recommended next step" })],
          [{ ar: "4. المُدار كميًا", en: "4. Quantitatively managed" }, { ar: "أداء العمليات التنظيمية، الإدارة الكمية للمشروع", en: "Organisational process performance, quantitative project management" }, { ar: "خارج النطاق الحالي", en: "Beyond the current scope" }],
          [{ ar: "5. المُحسِّن", en: "5. Optimising" }, { ar: "الابتكار التنظيمي، تحليل الأسباب الجذرية وحلها", en: "Organisational innovation, causal analysis and resolution" }, { ar: "خارج النطاق الحالي", en: "Beyond the current scope" }],
        ],
      }),

      k.section({ ar: "تحسين عملية البرمجيات", en: "Software process improvement" }),
      k.p({
        ar: "يتبع تحسين العملية دورة «خطط، نفّذ، تحقّق، صحّح» (PDCA): يُختار مقياس، ويُطبَّق تغيير صغير، ويُقاس أثره، ثم يُعتمد التغيير أو يُتراجَع عنه.",
        en: "Process improvement follows the plan–do–check–act (PDCA) cycle: pick a metric, apply a small change, measure its effect, then adopt or roll back the change.",
      }),
      D.fig("c11-pdca", D.flow([
        { title: { ar: "خطط", en: "Plan" }, text: { ar: "اختيار المشكلة والمقياس", en: "Choose the problem and metric" }, icon: "target" },
        { title: { ar: "نفّذ", en: "Do" }, text: { ar: "تجربة التغيير على نطاق صغير", en: "Try the change on a small scale" }, icon: "wrench" },
        { title: { ar: "تحقّق", en: "Check" }, text: { ar: "مقارنة المقياس قبل وبعد", en: "Compare the metric before and after" }, icon: "chart" },
        { title: { ar: "صحّح", en: "Act" }, text: { ar: "اعتماد التغيير أو التراجع", en: "Adopt or roll back" }, icon: "check" },
      ], { loop: true, boxH: 72 }), { caption: { ar: "دورة التحسين المستمر", en: "Continuous improvement cycle" } }),
      k.table({
        caption: { ar: "أمثلة على تحسينات العملية", en: "Examples of process improvements" }, id: "c11-spi", cls: "small", widths: ["34%", "33%", "33%"],
        head: [{ ar: "المشكلة", en: "Problem" }, { ar: "التغيير", en: "Change" }, { ar: "المقياس", en: "Metric" }],
        rows: [
          [{ ar: "عيوب تُكتشف متأخرة", en: "Defects found late" }, { ar: "مراجعة المتطلبات بقائمة فحص", en: "Checklist-based requirements review" }, { ar: "كفاءة إزالة العيوب (DRE)", en: "Defect removal efficiency (DRE)" }],
          has("branching") ? [{ ar: "طلبات دمج تنتظر طويلًا", en: "Pull requests wait too long" }, { ar: "حد أقصى لحجم الطلب ومراجع مناوب", en: "Size limit and an on-duty reviewer" }, { ar: "زمن المراجعة", en: "Review lead time" }]
            : [{ ar: "عيوب تعود بعد إصلاحها", en: "Defects return after a fix" }, { ar: "اختبار انحدار مع كل إصلاح", en: "A regression test with every fix" }, { ar: "نسبة العيوب المعاد فتحها", en: "Reopened-defect rate" }],
          [{ ar: "تقديرات غير دقيقة", en: "Inaccurate estimates" }, { ar: "تسجيل الجهد الفعلي ومعايرة الإنتاجية", en: "Record actual effort and calibrate productivity" }, { ar: "نسبة خطأ التقدير", en: "Estimation error" }],
        ],
      }),

      k.section({ ar: "مقاييس الجودة", en: "Quality metrics" }),
      k.p(defectsShown ? {
        ar: `تُتابَع الجودة بمقياسين رئيسيين: ${hasDD ? "كثافة العيوب (DD) وهي عدد العيوب لكل ألف سطر كود، و" : ""}كفاءة إزالة العيوب (DRE) وهي نسبة العيوب المكتشفة قبل الإطلاق إلى كل العيوب. ${q.illustrative ? `ولعدم توفر أعداد عيوب فعلية بعد، تُستخدم ${t(illustrative)} (${q.preRelease} عيبًا قبل الإطلاق و${q.postRelease} بعده) لإيضاح الحساب، وتُستبدل بالأعداد الفعلية من سجل العيوب.` : `وأعداد العيوب من سجل العيوب: ${q.preRelease} قبل الإطلاق و${q.postRelease} بعده.`}`,
        en: `Quality is tracked with ${hasDD ? "two main metrics: defect density (DD), the number of defects per thousand lines of code, and" : "the main metric"} defect removal efficiency (DRE), the share of all defects found before release. ${q.illustrative ? `As no actual defect counts exist yet, ${t(illustrative)} (${q.preRelease} defects before release and ${q.postRelease} after) illustrate the calculation; they are replaced by actual counts from the defect log.` : `Defect counts come from the defect log: ${q.preRelease} before release and ${q.postRelease} after.`}`,
      } : {
        ar: "تُتابَع الجودة بمقياسين رئيسيين: كثافة العيوب (DD) وهي عدد العيوب لكل ألف سطر كود، وكفاءة إزالة العيوب (DRE) وهي نسبة العيوب المكتشفة قبل الإطلاق إلى كل العيوب. ولم يُقس أي منهما بعد: لا يوجد سجل عيوب ولا تقدير لحجم الكود، فيبين الجدول المعادلة والهدف لكل مقياس، وتُحسب القيم حين تتوفر أعداد العيوب الفعلية.",
        en: "Quality is tracked with two main metrics: defect density (DD), the number of defects per thousand lines of code, and defect removal efficiency (DRE), the share of all defects found before release. Neither is measured yet: there is no defect log and no code-size estimate, so the table gives each metric's formula and target, and the values are computed once actual defect counts exist.",
      }),
      defectsShown ? D.fig("c11-dd-f", D.formula(`${hasDD ? `DD = (${q.preRelease} + ${q.postRelease}) / ${q.KLOC} = <b>${q.DD}</b> &nbsp;·&nbsp; ` : ""}DRE = ${q.preRelease} / (${q.preRelease} + ${q.postRelease}) = <b>${q.DRE}%</b>`,
        hasDD ? { ar: "تُقاس كثافة العيوب بعدد العيوب لكل ألف سطر كود، وحجم الكود من تقدير الحجم", en: "DD in defects per KLOC; code size from the size estimate" } : { ar: "تُحسب الكفاءة من أعداد العيوب قبل الإطلاق وبعده", en: "DRE from the defect counts before and after release" }),
        { caption: hasDD ? { ar: "حساب كثافة العيوب وكفاءة إزالتها", en: "Defect density and defect removal efficiency" } : { ar: "حساب كفاءة إزالة العيوب", en: "Defect removal efficiency" } }) : "",
      k.table({
        caption: { ar: "مقاييس الجودة وأهدافها", en: "Quality metrics and targets" }, id: "c11-metrics", cls: "small", widths: ["28%", "26%", "16%", "14%", "16%"],
        head: [{ ar: "المقياس", en: "Metric" }, { ar: "المعادلة", en: "Formula" }, { ar: "القيمة", en: "Value" }, { ar: "الهدف", en: "Target" }, { ar: "الأساس", en: "Basis" }],
        rows: [
          [{ ar: "كثافة العيوب", en: "Defect density" }, L("defects / KLOC"), hasDD ? L(String(q.DD)) : notYet, L("< 10"), hasDD ? (q.illustrative ? t(illustrative) : { ar: "مقيس", en: "measured" }) : { ar: "لا سجل عيوب ولا تقدير حجم", en: "no defect log or size estimate" }],
          [{ ar: "كفاءة إزالة العيوب", en: "Defect removal efficiency" }, L("pre / (pre + post)"), defectsShown ? L(`${q.DRE}%`) : notYet, L("≥ 90%"), defectsShown ? (q.illustrative ? t(illustrative) : { ar: "مقيس", en: "measured" }) : { ar: "لا سجل عيوب", en: "no defect log" }],
          [{ ar: "تغطية المتطلبات بحالات الاختبار", en: "Requirement coverage by test cases" }, L("with a test case / total"), L(`${covPct}%`), L("100%"), anyRun ? { ar: "من نموذج الاختبارات", en: "from the test model" } : { ar: "حالات مخططة لم تُنفَّذ بعد", en: "planned cases, none run yet" }],
          ...(N.vg ? [[{ ar: "التعقيد الدوري", en: "Cyclomatic complexity" }, L("V(G) = E − N + 2"), L(String(N.vg.VG ?? N.vg.VGp)), L("≤ 10"), { ar: `الدالة ${L(N.vg.name)}`, en: `function ${N.vg.name}` }]] : []),
        ],
      }),
      D.fig("c11-tiles", D.tiles([
        ...(hasDD ? [{ value: String(q.DD), label: { ar: "عيب لكل ألف سطر", en: "defects per KLOC" }, color: "rose" }] : []),
        ...(defectsShown ? [{ value: `${q.DRE}%`, label: { ar: "كفاءة إزالة العيوب", en: "defect removal efficiency" }, color: "mint" }] : []),
        { value: `${covPct}%`, label: anyRun ? { ar: "تغطية المتطلبات", en: "requirement coverage" } : { ar: "متطلبات لها<br>حالة اختبار مخططة", en: "requirements with<br>a planned test case" }, color: "sky" },
      ]), { caption: { ar: "ملخص مقاييس الجودة", en: "Quality metrics summary" } }),

      ...(defectsShown ? [
      k.sub({ ar: "مؤشر الجودة المركب", en: "Composite quality index" }),
      k.p({
        ar: `يجمع مؤشر الجودة المركب (QI) عدة مقاييس في رقم واحد بعد تحويل كل منها إلى درجة بين 0 و1، ويُعرَّف في هذه الوثيقة بمتوسط ${S.length} درجات متساوية الوزن. وفائدته في متابعة الاتجاه من إصدار إلى آخر، لا في المقارنة بين مشروعات مختلفة.`,
        en: `A composite quality index (QI) combines several metrics into one number after turning each into a score between 0 and 1; this document defines it as the equally weighted mean of ${S.length} scores. It is useful for following the trend from release to release, not for comparing different projects.`,
      }),
      D.fig("c11-qi-f", D.formula(`QI = (${S.map((x) => x.id.replace("_", "<sub>").concat("</sub>")).join(" + ")}) / ${S.length} = <b>${r2(QI)}</b>`),
        { caption: { ar: "معادلة مؤشر الجودة المركب", en: "Composite quality index" } }),
      k.table({
        caption: { ar: "مكونات مؤشر الجودة المركب", en: "Components of the composite quality index" }, id: "c11-qi", cls: "small", widths: ["14%", "32%", "14%", "40%"],
        head: [{ ar: "الدرجة", en: "Score" }, { ar: "المقياس", en: "Metric" }, { ar: "القيمة", en: "Value" }, { ar: "المصدر", en: "Source" }],
        rows: [...S.map((x) => [L(x.id), t({ ar: x.ar, en: x.en }), L(r2(x.v)), t(x.src)]), [`<b>QI</b>`, "", `<b>${L(r2(QI))}</b>`, ""]],
      }),
      q.illustrative ? k.note({
        ar: `قيم العيوب في هذا الفصل ${t(illustrative)} إلى أن يبدأ تسجيل العيوب الفعلية؛ وتُحدَّث المقاييس والمؤشر المركب تلقائيًا عند تسجيلها.`,
        en: `Defect values in this chapter are ${t(illustrative)} until actual defects are logged; the metrics and the composite index update automatically once they are recorded.`,
      }) : "",
      ] : []),

      k.section({ ar: "معايير الاكتمال وبوابات الجودة", en: "Definition of Done and quality gates" }),
      k.p({
        ar: "تحدد معايير الاكتمال (Definition of Done) متى يُعد البند منجزًا، وتحدد بوابات الجودة الشروط التي يجب استيفاؤها قبل الانتقال من مرحلة إلى التالية.",
        en: "The Definition of Done states when an item counts as finished; quality gates state the conditions to meet before moving from one phase to the next.",
      }),
      k.table({
        caption: { ar: "معايير الاكتمال", en: "Definition of Done" }, id: "c11-dod", cls: "small", widths: ["8%", "92%"],
        head: ["#", { ar: "المعيار", en: "Criterion" }],
        rows: [
          has("codeReview") && has("branching")
            ? asBuilt("branching", { ar: `الكود مراجَع ومدموج في الفرع الرئيسي${has("lint") ? " دون تحذيرات جديدة من أدوات التحليل" : ""}.`, en: `Code reviewed and merged into the main branch${has("lint") ? " with no new analysis warnings" : ""}.` })
            : asBuilt("codeReview", { ar: `الكود مراجَع من عضو آخر في الفريق قبل اعتماده${has("lint") ? " ودون تحذيرات جديدة من أدوات التحليل" : ""}.`, en: `Code reviewed by another team member before it is accepted${has("lint") ? ", with no new analysis warnings" : ""}.` },
              { ar: "يُوصى بمراجعة الكود من عضو آخر في الفريق قبل اعتماده.", en: "Recommended: code reviewed by another team member before it is accepted." }),
          has("ci") ? asBuilt("ci", { ar: "اختبارات الوحدة والتكامل ناجحة في مسار التكامل المستمر.", en: "Unit and integration tests pass in the CI pipeline." })
            : has("autoTests") ? asBuilt("autoTests", { ar: `اختبارات البند مكتوبة وناجحة عند تشغيلها${evIn("autoTests").ar}.`, en: `The item's tests are written and pass when run${evIn("autoTests").en}.` })
            : { ar: "حالات اختبار البند منفذة يدويًا وناجحة.", en: "The item's test cases are run by hand and pass." },
          { ar: "معايير القبول للمتطلب أو قصة المستخدم مستوفاة ومختبرة.", en: "Acceptance criteria of the requirement or story are met and tested." },
          { ar: "لا عيوب مفتوحة حرجة أو عالية الخطورة مرتبطة بالبند.", en: "No open critical or high-severity defects linked to the item." },
          { ar: "الوثائق ومصفوفة التتبع محدثة.", en: "Documentation and the traceability matrix are updated." },
        ].map((x, i) => [String(i + 1), x]),
      }),
      k.table({
        caption: { ar: "بوابات الجودة", en: "Quality gates" }, id: "c11-gates", cls: "small", widths: ["22%", "46%", "32%"],
        head: [{ ar: "البوابة", en: "Gate" }, { ar: "شرط العبور", en: "Pass condition" }, { ar: "السجل الذي يثبتها", en: "Record that proves it" }],
        // the record of each gate, with the chapter where it is described when that chapter is in this document
        rows: [
          [{ ar: "اعتماد المتطلبات", en: "Requirements baseline" }, { ar: "كل متطلب واضح وقابل للاختبار ومعتمد من الجهة المالكة", en: "Every requirement is clear, testable and approved by the owner" }, { ar: "مواصفة المتطلبات المعتمدة", en: "The approved requirements specification" }, "03-requirements"],
          [{ ar: "اعتماد التصميم", en: "Design approval" }, { ar: "المعمارية ونموذج البيانات يغطيان كل المتطلبات غير الوظيفية", en: "Architecture and data model cover every non-functional requirement" }, { ar: "محضر مراجعة التصميم", en: "The design review record" }, "05-architecture-design"],
          [{ ar: "جاهزية الاختبار", en: "Test readiness" }, { ar: "البيئة جاهزة وحالات الاختبار مراجَعة ومربوطة بالمتطلبات", en: "Environment ready; test cases reviewed and linked to requirements" }, { ar: "خطة الاختبار ومصفوفة التتبع", en: "The test plan and the traceability matrix" }, chap(k, "12-testing") ? "12-testing" : "A-traceability"],
          [{ ar: "قرار الإطلاق", en: "Release decision" }, { ar: `كفاءة إزالة العيوب ${L("≥ 90%")}، ولا عيوب حرجة مفتوحة، واختبار القبول ناجح`, en: "DRE ≥ 90%, no open critical defects, acceptance test passed" }, { ar: "تقرير الاختبار وقرار الإطلاق", en: "The test report and the release decision" }, "13-deployment-devops"],
        ].map(([g, c, rec, stem]) => [g, c, chap(k, stem) ? { ar: `${rec.ar} (${chap(k, stem)})`, en: `${rec.en} (${chap(k, stem)})` } : rec]),
      }),
    ];
  },
};
