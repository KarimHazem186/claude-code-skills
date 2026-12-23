// Appendix D — Glossary and formula sheet. The glossary prints the generic software engineering terms that the chapters
// in this document use (each term is tagged with the chapters that use it) plus the project's own terms; the formula
// sheet lists only formulas whose chapter is in the document and whose numbers exist, with their value for this project
// read from N, so the sheet and the chapters can never disagree. Without any formula the appendix is titled "Glossary".
// A writer customises: add domain terms (PROJECT.glossary: [{ term: { ar, en }, def: { ar, en } }]); add a tag to TAGS
// when a chapter starts using a term.
import config from "../doc.config.mjs";
import * as M from "../data/model.mjs";
import { fmt } from "./_lib.mjs";

const N = M.N, P = M.PROJECT ?? {};

const G = [
  ["Acceptance testing", "اختبار القبول", "Testing by or for the customer to decide whether the system meets its acceptance criteria.", "اختبار يجريه العميل أو يُجرى لصالحه ليقرر إن كان النظام يستوفي معايير القبول."],
  ["Availability", "الإتاحة", "The share of time a system is able to deliver its service.", "نسبة الزمن الذي يستطيع فيه النظام تقديم خدمته."],
  ["Baseline", "خط الأساس", "An approved version of a work product that changes only through change control.", "إصدار معتمد من أحد مخرجات العمل لا يتغير إلا عبر إدارة التغيير."],
  ["Black-box testing", "اختبار الصندوق الأسود", "Testing derived from the specification without looking at the code.", "اختبار مشتق من المواصفات دون النظر إلى الكود."],
  ["Cohesion", "التماسك", "How closely the parts of one module belong together; high cohesion is desired.", "مدى ترابط أجزاء الوحدة الواحدة؛ والمطلوب تماسك عالٍ."],
  ["Configuration item", "عنصر الإعدادات", "Any work product placed under configuration management.", "أي مخرج عمل يخضع لإدارة الإعدادات."],
  ["Coupling", "الاقتران", "How much one module depends on others; low coupling is desired.", "مدى اعتماد الوحدة على غيرها؛ والمطلوب اقتران منخفض."],
  ["Critical path", "المسار الحرج", "The longest path through the activity network; any delay on it delays the project.", "أطول مسار في شبكة الأنشطة؛ أي تأخير عليه يؤخر المشروع."],
  ["Cyclomatic complexity", "التعقيد الدوري", "The number of linearly independent paths through a program's flow graph.", "عدد المسارات المستقلة خطيًا في مخطط تدفق البرنامج."],
  ["Defect", "العيب", "A flaw in a work product that can cause it to fail to meet its requirement.", "خلل في أحد المخرجات قد يجعله لا يستوفي متطلبه."],
  ["Earned value", "القيمة المكتسبة", "The budgeted cost of the work actually completed.", "التكلفة المخططة للعمل المنجز فعلًا."],
  ["Equivalence partitioning", "تقسيم التكافؤ", "Dividing inputs into classes the system should treat alike, testing one value per class.", "تقسيم المدخلات إلى فئات يعاملها النظام بالطريقة نفسها واختبار قيمة واحدة من كل فئة."],
  ["Failure", "الإخفاق", "An observable departure of the system from its required behaviour.", "انحراف ملحوظ لسلوك النظام عن السلوك المطلوب."],
  ["Function point", "نقطة الوظيفة", "A unit of software size measured from the functions delivered to the user.", "وحدة لقياس حجم البرمجيات من الوظائف المقدمة للمستخدم."],
  ["Increment", "الزيادة", "A tested, usable part of the product delivered at the end of an iteration.", "جزء مختبر وقابل للاستخدام من المنتج يُسلَّم في نهاية دورة."],
  ["Integration testing", "اختبار التكامل", "Testing the interfaces and interaction between integrated components.", "اختبار الواجهات والتفاعل بين المكونات بعد دمجها."],
  ["Maintainability", "قابلية الصيانة", "How easily the software can be changed to fix, adapt or improve it.", "سهولة تعديل البرنامج لإصلاحه أو تكييفه أو تحسينه."],
  ["MoSCoW", "تصنيف MoSCoW", "A prioritisation scheme: Must, Should, Could, Won't (this time).", "طريقة لترتيب الأولويات: يجب، ينبغي، يمكن، ليس الآن."],
  ["MTBF", "متوسط الزمن بين الإخفاقات", "Mean time between failures: MTTF plus MTTR.", "متوسط الزمن بين إخفاقين متتاليين، ويساوي MTTF مضافًا إليه MTTR."],
  ["MTTF", "متوسط الزمن حتى الإخفاق", "Mean operating time before a failure occurs.", "متوسط زمن التشغيل قبل وقوع الإخفاق."],
  ["MTTR", "متوسط زمن الإصلاح", "Mean time needed to restore service after a failure.", "متوسط الزمن اللازم لاستعادة الخدمة بعد الإخفاق."],
  ["Non-functional requirement", "المتطلب غير الوظيفي", "A required quality or constraint of the system, such as performance or security.", "خاصية أو قيد مطلوب في النظام مثل الأداء أو الأمن."],
  ["Product backlog", "قائمة أعمال المنتج", "The ordered list of everything that might be built into the product.", "القائمة المرتبة لكل ما قد يُبنى في المنتج."],
  ["Regression testing", "اختبار الانحدار", "Re-running tests after a change to confirm nothing that worked has broken.", "إعادة تنفيذ الاختبارات بعد التغيير للتأكد من أن ما كان يعمل لم يتعطل."],
  ["Reliability", "الاعتمادية", "The probability of failure-free operation for a given time in a given environment.", "احتمال التشغيل دون إخفاق مدة محددة في بيئة محددة."],
  ["Risk exposure", "التعرض للخطر", "Probability of a risk multiplied by its impact.", "احتمال الخطر مضروبًا في أثره."],
  ["Software configuration management", "إدارة إعدادات البرمجيات", "Identifying, controlling, recording and auditing the versions of work products.", "تحديد إصدارات مخرجات العمل وضبطها وتسجيلها وتدقيقها."],
  ["Sprint", "السباق (Sprint)", "A fixed time-box in Scrum in which a usable increment is built.", "فترة زمنية ثابتة في سكرم يُبنى فيها جزء قابل للاستخدام."],
  ["Stakeholder", "صاحب المصلحة", "Anyone affected by or able to affect the system.", "كل من يتأثر بالنظام أو يستطيع التأثير فيه."],
  ["System testing", "اختبار النظام", "Testing the complete, integrated system against its requirements.", "اختبار النظام الكامل بعد التكامل مقابل متطلباته."],
  ["Traceability", "التتبع", "The ability to follow a requirement to its origin, design and tests.", "القدرة على تتبع المتطلب إلى مصدره وتصميمه واختباراته."],
  ["Unit testing", "اختبار الوحدة", "Testing the smallest testable parts of the code in isolation.", "اختبار أصغر أجزاء الكود القابلة للاختبار بمعزل عن غيرها."],
  ["Use case", "حالة الاستخدام", "A description of how an actor uses the system to reach a goal.", "وصف لكيفية استخدام فاعل للنظام لتحقيق هدف."],
  ["User story", "قصة المستخدم", "A short statement of a need from the user's point of view, with acceptance criteria.", "عبارة قصيرة تصف حاجة من منظور المستخدم مع معايير قبولها."],
  ["Validation", "المصادقة (Validation)", "Checking that the right product is built: it meets the user's real needs.", "التأكد من بناء المنتج الصحيح الذي يلبي حاجة المستخدم الفعلية."],
  ["Verification", "التحقق (Verification)", "Checking that the product is built right: it conforms to its specification.", "التأكد من بناء المنتج بطريقة صحيحة مطابقة لمواصفاته."],
  ["White-box testing", "اختبار الصندوق الأبيض", "Testing derived from the internal structure of the code.", "اختبار مشتق من البنية الداخلية للكود."],
  ["Work breakdown structure", "هيكل تجزئة العمل", "A hierarchical decomposition of the project's work into manageable packages.", "تجزئة هرمية لعمل المشروع إلى حزم يمكن إدارتها."],
];
// Chapters (file stems' leading number or letter) that use each term, and an optional condition on the model: a term is
// printed only when one of its chapters is in this document and its condition holds.
const scrum = ["scrum", "hybrid"].includes(P.process?.model);
const TAGS = {
  "Acceptance testing": [["11", "12", "13"]], Availability: [["13", "15"]], Baseline: [["14"]], "Black-box testing": [["12"]], Cohesion: [["05"]],
  "Configuration item": [["14"]], Coupling: [["05"]], "Critical path": [["09"], () => !!N?.cpm], "Cyclomatic complexity": [["11", "12", "15"], () => !!N?.vg],
  Defect: [["11", "12", "15"]], "Earned value": [["10"], () => !!N?.ev], "Equivalence partitioning": [["12"]], Failure: [["11", "12", "15"]],
  "Function point": [["08", "15"]], Increment: [["02"]], "Integration testing": [["12"]], Maintainability: [["11", "14", "15"]], MoSCoW: [["03", "A"]],
  MTBF: [["15"], () => !!N?.reliability], MTTF: [["15"], () => !!N?.reliability], MTTR: [["15"], () => !!N?.reliability],
  "Non-functional requirement": [["03", "11", "12", "A"], () => (M.NFR ?? []).length > 0], "Product backlog": [["02"], () => scrum], "Regression testing": [["12", "14"]],
  Reliability: [["11", "15"]], "Risk exposure": [["10"], () => (M.RISKS ?? []).length > 0], "Software configuration management": [["14"]], Sprint: [["02"], () => scrum],
  Stakeholder: [["01", "03"]], "System testing": [["12"]], Traceability: [["03", "A"]], "Unit testing": [["12"]], "Use case": [["03", "04", "A"], () => (M.UC ?? []).length > 0],
  "User story": [["02", "03", "A"], () => (M.STORIES ?? []).length > 0], Validation: [["03", "11", "12"]], Verification: [["11", "12"]],
  "White-box testing": [["12"], () => !!N?.vg], "Work breakdown structure": [["09"], () => !!N?.cpm],
};
// Domain terms of this project, if any (also accepted as PROJECT.glossary in the model).
const PROJECT_TERMS = [];

// The chapters in a document, as leading numbers / letters ("03", "A"), from a chapter list.
const inDoc = (chapters) => new Set((chapters ?? []).map((f) => f.replace(/^.*\//, "").replace(/\.mjs$/, "").split("-")[0]));
const any = (set, chs) => chs.some((c) => set.has(c));

// Formula rows: [measure, formula, value() (null = no single project-wide value), chapters, condition()]
const q = N?.quality, fp = N?.fp, co = N?.cocomo, cpm = N?.cpm, pe = N?.pert, ev = N?.ev, vg = N?.vg, h = N?.halstead, r = N?.reliability, g = N?.growth;
const tgt = (N?.availability ?? []).find((a) => a.target);
const u = (lang, en, ar) => (lang === "ar" ? ar : en);
const defectsShown = !!M.ASSUMPTIONS?.defects || (q?.DD !== null && q?.DD !== undefined); // chapter 11 prints defect metrics only then
const FORMULAS = [
  [{ ar: "معادلات التقدير", en: "Estimation formulas" }, "apD-f-est", [
    [{ ar: "نقاط الوظائف غير المعدلة", en: "Unadjusted function points" }, "UFP = Σ count × weight", () => fmt(fp.UFP), ["08", "15"], () => !!fp],
    [{ ar: "معامل التعديل", en: "Value adjustment factor" }, "VAF = 0.65 + 0.01 × ΣF<sub>i</sub>", () => fmt(fp.VAF, 2), ["08"], () => !!fp],
    [{ ar: "نقاط الوظائف المعدلة", en: "Adjusted function points" }, "FP = UFP × VAF", () => fmt(fp.FP, 1), ["08", "15"], () => !!fp],
    [{ ar: "الحجم بالأسطر", en: "Size in lines" }, "LOC = FP × LOC/FP", () => `${fmt(fp.LOC)} LOC`, ["08"], () => fp?.LOC != null],
    [{ ar: "جهد COCOMO الأساسي", en: "Basic COCOMO effort" }, "E = a × KLOC<sup>b</sup>", () => `${fmt(co.basic[co.mode].E, 1)} PM`, ["08"], () => !!co],
    [{ ar: "المدة", en: "Duration" }, "T = c × E<sup>d</sup>", (l) => `${fmt(co.basic[co.mode].T, 1)} ${u(l, "months", "شهر")}`, ["08"], () => !!co],
    [{ ar: "متوسط الفريق", en: "Average staff" }, "S = E / T", () => fmt(co.basic[co.mode].staff, 1), ["08"], () => !!co],
    [{ ar: "الإنتاجية", en: "Productivity" }, "P = LOC / E", () => `${fmt(co.basic[co.mode].P)} LOC/PM`, ["08"], () => !!co],
    [{ ar: "جهد COCOMO المتوسط", en: "Intermediate COCOMO effort" }, "E = a × KLOC<sup>b</sup> × EAF", () => `${fmt(co.intermediate.E, 1)} PM (EAF ${co.EAF})`, ["08"], () => !!co],
    [{ ar: "معامل تعديل إعادة الاستخدام", en: "Reuse adaptation factor" }, "AAF = 0.4 DM + 0.3 CM + 0.3 IM", () => fmt(co.reuse.AAF, 2), ["08"], () => !!co?.reuse],
    [{ ar: "الأسطر المكافئة", en: "Equivalent size" }, "EKLOC = KLOC × (new + adapted × AAF)", () => fmt(co.reuse.EKLOC, 2), ["08"], () => !!co?.reuse],
  ]],
  [{ ar: "معادلات التخطيط والمتابعة", en: "Planning and control formulas" }, "apD-f-plan", [
    [{ ar: "البداية المبكرة والنهاية المبكرة", en: "Early start and finish" }, "ES = max(EF<sub>pred</sub>) · EF = ES + d", (l) => (l === "ar" ? `نهاية المشروع: ${cpm.duration} يوم` : `project EF = ${cpm.duration} days`), ["09"], () => !!cpm],
    [{ ar: "البداية المتأخرة والنهاية المتأخرة", en: "Late start and finish" }, "LF = min(LS<sub>succ</sub>) · LS = LF − d", () => null, ["09"], () => !!cpm],
    [{ ar: "الفائض الكلي", en: "Total float" }, "TF = LS − ES = LF − EF", (l) => { const z = cpm.criticalIds ?? [...new Set((cpm.criticalPaths ?? [cpm.critical ?? []]).flat())]; return z.length ? (l === "ar" ? `صفر للأنشطة <span dir="ltr">${z.join(", ")}</span>` : `TF = 0 for ${z.join(", ")}`) : null; }, ["09"], () => !!cpm],
    [{ ar: "الفائض الحر", en: "Free float" }, "FF = min(ES<sub>succ</sub>) − EF", () => null, ["09"], () => !!cpm],
    [{ ar: "الزمن المتوقع (PERT)", en: "Expected time (PERT)" }, "t<sub>e</sub> = (t<sub>o</sub> + 4t<sub>m</sub> + t<sub>p</sub>) / 6", (l) => `${fmt(pe.duration, 1)} ${u(l, "days", "يوم")}`, ["09"], () => !!pe],
    [{ ar: "التباين", en: "Variance" }, "σ² = ((t<sub>p</sub> − t<sub>o</sub>) / 6)²", () => `σ = ${fmt(pe.sigma, 2)}`, ["09"], () => !!pe],
    [{ ar: "احتمال الإنجاز", en: "Probability of completion" }, "z = (T − T<sub>e</sub>) / σ · P = Φ(z)", () => `T = ${pe.targets[0].T}: ${pe.targets[0].p}%`, ["09"], () => !!pe?.targets?.[0]],
    [{ ar: "انحراف الجدول والتكلفة", en: "Schedule and cost variance" }, "SV = EV − PV · CV = EV − AC", () => `SV ${fmt(ev.SV)} · CV ${fmt(ev.CV)}`, ["10"], () => !!ev],
    [{ ar: "مؤشرا الأداء", en: "Performance indices" }, "SPI = EV / PV · CPI = EV / AC", () => `SPI ${ev.SPI} · CPI ${ev.CPI}`, ["10"], () => !!ev],
    [{ ar: "التقدير عند الإنجاز", en: "Estimate at completion" }, "EAC = BAC / CPI · ETC = EAC − AC", () => `EAC ${fmt(ev.EAC)}`, ["10"], () => !!ev],
    [{ ar: "الانحراف عند الإنجاز", en: "Variance at completion" }, "VAC = BAC − EAC", () => fmt(ev.VAC), ["10"], () => !!ev],
    [{ ar: "مؤشر الأداء المطلوب", en: "To-complete performance index" }, "TCPI = (BAC − EV) / (BAC − AC)", () => String(ev.TCPI), ["10"], () => !!ev],
    [{ ar: "التعرض للخطر", en: "Risk exposure" }, "RE = P × I", () => null, ["10"], () => (M.RISKS ?? []).length > 0],
  ]],
  [{ ar: "معادلات الجودة والاختبار والاعتمادية", en: "Quality, testing and reliability formulas" }, "apD-f-qual", [
    [{ ar: "التعقيد الدوري (من المخطط)", en: "Cyclomatic complexity (graph)" }, "V(G) = E − N + 2", () => `${vg.E} − ${vg.N} + 2 = ${vg.VG}`, ["11", "12", "15"], () => vg?.VG !== undefined && vg?.VG !== null],
    [{ ar: "التعقيد الدوري (من الشروط)", en: "Cyclomatic complexity (predicates)" }, "V(G) = P + 1", () => `${vg.P} + 1 = ${vg.VGp}`, ["11", "12", "15"], () => !!vg],
    [{ ar: "التعقيد الدوري (من المناطق)", en: "Cyclomatic complexity (regions)" }, "V(G) = R", () => `R = ${vg.VG}`, ["12"], () => vg?.VG !== undefined && vg?.VG !== null],
    [{ ar: "حجم Halstead", en: "Halstead volume" }, "V = N log<sub>2</sub> n", () => `${fmt(h.V, 1)} bits`, ["12", "15"], () => !!h],
    [{ ar: "صعوبة Halstead وجهده", en: "Halstead difficulty and effort" }, "D = (n1/2)(N2/n2) · E = D × V", () => `D ${fmt(h.D, 2)} · E ${fmt(h.E)}`, ["12", "15"], () => !!h],
    [{ ar: "زمن Halstead وعيوبه", en: "Halstead time and bugs" }, "T = E / 18 · B = V / 3000", () => `T ${fmt(h.T)} s · B ${fmt(h.B, 2)}`, ["12", "15"], () => !!h],
    [{ ar: "كثافة العيوب", en: "Defect density" }, "DD = defects / KLOC", () => `${fmt(q.DD, 2)}${q.illustrative ? " *" : ""}`, ["11"], () => q?.DD !== null && q?.DD !== undefined],
    [{ ar: "كفاءة إزالة العيوب", en: "Defect removal efficiency" }, "DRE = E / (E + D) × 100", () => `${fmt(q.DRE, 1)}%${q.illustrative ? " *" : ""}`, ["11", "15"], () => !!q && defectsShown],
    [{ ar: "تغطية الجمل", en: "Statement coverage" }, "statements executed / statements × 100", () => null, ["12"], () => !!vg],
    [{ ar: "تغطية الفروع", en: "Branch coverage" }, "branches taken / branches × 100", () => null, ["12"], () => !!vg],
    [{ ar: "تغطية الشروط", en: "Condition coverage" }, "condition outcomes / (2 × conditions) × 100", () => null, ["12"], () => !!vg],
    [{ ar: "عدد حالات القيم الحدية", en: "Boundary value test count" }, "4n + 1 (normal) · 6n + 1 (robust)", () => null, ["12"], () => (M.TESTDESIGN?.ranges ?? []).length > 0],
    [{ ar: "الاعتمادية", en: "Reliability" }, "R(t) = e<sup>−λt</sup> · λ = 1 / MTTF", () => `λ = ${r.lambda} /h`, ["15"], () => !!r],
    [{ ar: "الإتاحة", en: "Availability" }, "A = MTTF / (MTTF + MTTR)", () => `${r.A}%`, ["11", "15"], () => !!r],
    [{ ar: "زمن التوقف المسموح", en: "Allowed downtime" }, "(1 − A) × period", (l) => `${fmt(tgt.day30Min, 1)} ${u(l, "min / 30 days", "دقيقة لكل 30 يومًا")}`, ["15"], () => !!tgt],
    [{ ar: "نموذج Goel–Okumoto", en: "Goel–Okumoto model" }, "m(t) = a(1 − e<sup>−bt</sup>)", () => `a ${g.a} · b ${g.b}`, ["15"], () => !!g],
  ]],
];
/** The formula tables for a set of chapters: only rows whose chapter is present and whose numbers exist. */
const formulasFor = (set) => FORMULAS.map(([caption, id, rows]) => [caption, id, rows.filter(([, , , chs, need]) => any(set, chs) && need())]).filter(([, , rows]) => rows.length);

// Pairs of concepts often confused, each with the chapters where both appear.
const CONFUSED = [
  [{ ar: "التحقق والمصادقة", en: "Verification vs validation" }, { ar: "التحقق: هل بنينا المنتج بطريقة صحيحة وفق مواصفاته؟ المصادقة: هل بنينا المنتج الصحيح الذي يحتاجه المستخدم؟", en: "Verification: did we build the product right, to its specification? Validation: did we build the right product, the one the user needs?" }, ["11", "12"]],
  [{ ar: "الخطأ والعيب والإخفاق", en: "Error, fault and failure" }, { ar: "الخطأ فعل بشري، ينتج عنه عيب في الكود، يظهر عند التنفيذ إخفاقًا يلاحظه المستخدم.", en: "An error is a human mistake; it leaves a fault in the code; executing the fault produces a failure the user observes." }, ["11", "12", "15"]],
  [{ ar: "الاعتمادية والإتاحة", en: "Reliability vs availability" }, { ar: "الاعتمادية احتمال عدم الإخفاق خلال مدة؛ الإتاحة نسبة الزمن الذي تعمل فيه الخدمة وتتأثر بسرعة الإصلاح أيضًا.", en: "Reliability is the probability of no failure over a period; availability is the share of time the service is up, and also depends on how fast it is repaired." }, ["15"]],
  [{ ar: "التماسك والاقتران", en: "Cohesion vs coupling" }, { ar: "التماسك داخل الوحدة ويُطلب عاليًا؛ الاقتران بين الوحدات ويُطلب منخفضًا.", en: "Cohesion is within a module and should be high; coupling is between modules and should be low." }, ["05"]],
  [{ ar: "اختبار الانحدار وإعادة الاختبار", en: "Regression testing vs re-testing" }, { ar: "إعادة الاختبار تتأكد من إصلاح عيب بعينه؛ اختبار الانحدار يتأكد من أن الإصلاح لم يكسر شيئًا آخر.", en: "Re-testing confirms a specific fault is fixed; regression testing confirms the fix broke nothing else." }, ["12", "14"]],
  [{ ar: "ألفا وبيتا", en: "Alpha vs beta testing" }, { ar: "ألفا يجريه مستخدمون في بيئة المطور؛ بيتا يجريه مستخدمون حقيقيون في بيئتهم.", en: "Alpha is done by users at the developer's site; beta by real users in their own environment." }, ["12"]],
  [{ ar: "المسار الحرج وPERT", en: "CPM vs PERT" }, { ar: "يستخدم المسار الحرج مدة واحدة مؤكدة لكل نشاط؛ ويستخدم PERT ثلاث تقديرات ليحسب احتمال الإنجاز.", en: "CPM uses one known duration per activity; PERT uses three estimates to compute the probability of finishing on time." }, ["09"], () => !!cpm && !!pe],
  [{ ar: "MTTF وMTBF", en: "MTTF vs MTBF" }, { ar: "MTTF متوسط التشغيل حتى الإخفاق؛ MTBF يضيف إليه زمن الإصلاح.", en: "MTTF is mean operating time to failure; MTBF adds the repair time to it." }, ["15"], () => !!r],
  [{ ar: "الأسطر ونقاط الوظائف", en: "LOC vs function points" }, { ar: "الأسطر تقيس الكود بعد كتابته وتعتمد على اللغة؛ نقاط الوظائف تقيس الوظائف من المتطلبات قبل البرمجة.", en: "LOC measures code once written and depends on the language; function points measure functionality from requirements, before coding." }, ["08"]],
  [{ ar: "الخطر والمشكلة", en: "Risk vs issue" }, { ar: "الخطر حدث محتمل لم يقع بعد؛ المشكلة حدث وقع ويحتاج معالجة.", en: "A risk is a possible event that has not happened; an issue has happened and needs handling." }, ["10"]],
  [{ ar: "قائمة المنتج وقائمة السباق", en: "Product vs sprint backlog" }, { ar: "قائمة المنتج كل ما قد يُبنى ويملكها مالك المنتج؛ قائمة السباق ما التزم به الفريق في سباق واحد.", en: "The product backlog is everything that might be built, owned by the product owner; the sprint backlog is what the team committed to for one sprint." }, ["02"], () => scrum],
];

const TITLE = { ar: "المصطلحات والمعادلات", en: "Glossary and Formulas" }, TITLE_G = { ar: "مسرد المصطلحات", en: "Glossary" };

export default {
  appendix: true,
  // "Glossary" alone when no formula of this document's chapters has its numbers (an SRS, an SDD)
  get title() { return formulasFor(inDoc(config.chapters)).length ? TITLE : TITLE_G; },
  body: (k) => {
    const t = k.t;
    const set = inDoc(k.config?.chapters ?? config.chapters);
    const f = (s) => `<span class="ltrcell">${s}</span>`;
    const v = (x) => (x === undefined || x === null || x === "" || x === false ? "—" : /[\u0600-\u06FF]/.test(x) ? x : f(x)); // Arabic units read right to left: no LTR wrapper
    const tables = formulasFor(set);
    const confused = CONFUSED.filter(([, , chs, need]) => any(set, chs) && (!need || need()));
    const out = [];

    out.push(k.p({
      ar: `يجمع هذا الملحق المصطلحات المستخدمة في الوثيقة بالعربية مع مقابلها الإنجليزي${tables.length ? "، ثم المعادلات التي طُبقت فيها مع قيمتها في هذا المشروع" : ""}${confused.length ? `${tables.length ? "، وأخيرًا" : "، ثم"} مفاهيم يكثر الخلط بينها` : ""}.`,
      en: `This appendix collects the terms used in the document${tables.length ? ", then the formulas applied in it with their value for this project" : ""}${confused.length ? `${tables.length ? ", and finally" : ", then"} concepts that are often confused` : ""}.`,
    }));

    // ---------------------------------------------------------------- Glossary
    out.push(k.section({ ar: "مسرد المصطلحات", en: "Glossary" }));
    const proj = [...PROJECT_TERMS, ...(P.glossary ?? [])].map((x) => [k.lang === "ar" && x.term?.en && x.term.en !== x.term.ar ? `${t(x.term)} <span class="ltrcell nw">(${x.term.en})</span>` : t(x.term), t(x.def)]);
    const projNames = new Set((P.glossary ?? []).map((x) => String(x.term?.en ?? x.term).toLowerCase()));
    const used = (en) => { const tag = TAGS[en]; return !!tag && any(set, tag[0]) && (!tag[1] || tag[1]()); };
    const gen = G.filter(([en]) => used(en) && !projNames.has(en.toLowerCase())).map(([en, ar, den, dar]) => [k.lang === "ar" ? `${ar} <span class="ltrcell nw">(${en})</span>` : en, k.lang === "ar" ? dar : den]);
    const rows = [...gen, ...proj].sort((a, b) => t(a[0]).replace(/<[^>]+>/g, "").localeCompare(t(b[0]).replace(/<[^>]+>/g, ""), k.lang));
    out.push(k.glossary(rows, { caption: { ar: "مسرد المصطلحات (عربي – إنجليزي)", en: "Glossary of terms" }, id: "apD-glossary" }));

    // ---------------------------------------------------------------- Formulas
    if (tables.length) {
      out.push(k.section({ ar: "ملخص المعادلات", en: "Formula summary" }));
      const blank = tables.some(([, , rs]) => rs.some(([, , val]) => val(k.lang) === null));
      out.push(k.p({
        ar: `تُقرأ القيم في العمود الأخير من نتائج الحساب نفسها التي تستخدمها الفصول${blank ? "، وتشير «—» إلى معادلة تُطبق على كل عنصر على حدة (كل نشاط أو خطر أو حالة) فلا قيمة واحدة لها في المشروع" : ""}.`,
        en: `Values in the last column come from the same computed results the chapters use${blank ? "; “—” marks a formula applied item by item (per activity, risk or case), with no single project-wide value" : ""}.`,
      }));
      const fw = ["28%", "42%", "30%"];
      const fh = [{ ar: "المقياس", en: "Measure" }, { ar: "المعادلة", en: "Formula" }, { ar: "القيمة في هذا المشروع", en: "Value in this project" }];
      tables.forEach(([caption, id, rs]) => out.push(k.table({ caption, id, cls: "small", widths: fw, head: fh, rows: rs.map(([n, fx, val]) => [n, f(fx), v(val(k.lang))]) })));
      if (q?.illustrative && tables.some(([, , rs]) => rs.some(([, , val]) => String(val(k.lang) ?? "").endsWith(" *")))) out.push(k.note({ ar: "* قيم توضيحية إلى أن تتوفر أعداد عيوب فعلية.", en: "* Illustrative values until real defect counts exist." }));
    }

    // ---------------------------------------------------------------- Confused concepts
    if (confused.length) {
      out.push(k.section({ ar: "مفاهيم يكثر الخلط بينها", en: "Commonly confused concepts" }));
      out.push(k.table({
        caption: { ar: "مفاهيم يكثر الخلط بينها", en: "Commonly confused concepts" }, id: "apD-confused", cls: "small", widths: ["26%", "74%"],
        head: [{ ar: "المفهومان", en: "Pair" }, { ar: "الفرق", en: "Difference" }],
        rows: confused.map(([a, b]) => [a, b]),
      }));
    }
    return out;
  },
};
