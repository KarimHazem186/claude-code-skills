// Chapter 17 — Conclusion and future work. Built from the registry counts, N (size, schedule, traceability, quality),
// PROJECT.objectives (optional status / evidence per objective), PROJECT.scopeOut and the optional PROJECT.future,
// PROJECT.limitations and PROJECT.lessons.
// A writer customises: set objectives[].status ("met" | "partial" | "open") and evidence once acceptance is done, and write
// PROJECT.lessons (the only part no model can produce — until then the chapter shows a TBD there).
// As built: the main engineering practices PRACTICES records as absent are listed (as recommendations) among the
// limitations and the future work, so the conclusion never implies the project already has them.
import { makeDiag } from "../diag.mjs";
import { ASSUMPTIONS as AS, FR, N, NFR, PROJECT as P, TESTS, UC } from "../data/model.mjs";
import { arN, arW, chap, chapNo, fmt, has, ids, join, joinIn, plan, T } from "./_lib.mjs";

// The main practices a delivered system is expected to have; the ones missing from PRACTICES become future work.
const MAIN = [
  ["git", { ar: "التحكم في الإصدارات", en: "version control" }],
  ["ci", { ar: "التكامل المستمر", en: "continuous integration" }],
  ["autoTests", { ar: "الاختبارات الآلية", en: "automated tests" }],
  ["staging", { ar: "بيئة ما قبل الإنتاج", en: "a staging environment" }],
  ["backups", { ar: "النسخ الاحتياطي الآلي", en: "automated backups" }],
  ["monitoring", { ar: "المراقبة والتنبيهات", en: "monitoring with alerts" }],
  ["privacyPolicy", { ar: "سياسة خصوصية منشورة", en: "a published privacy policy" }, (p) => p.features?.personalData],
];

const STATUS = {
  met: { ar: "متحقق", en: "Met", cls: "lo" }, partial: { ar: "متحقق جزئيًا", en: "Partly met", cls: "md" },
  open: { ar: "غير متحقق", en: "Not met", cls: "hi" }, pending: { ar: "يُتحقق منه عند القبول", en: "To verify at acceptance", cls: "md" },
};

export default {
  title: { ar: "الخاتمة والتطوير المستقبلي", en: "Conclusion and Future Work" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr;
    const name = t(P.name); const nm = k.lang === "ar" && /^[A-Za-z]/.test(name) ? L(name) : name;
    const fp = N?.fp, cpm = N?.cpm, tr = N?.trace, q = N?.quality;
    const reqs = FR.length + NFR.length;
    const traced = tr ? tr.frTested + tr.nfrTested : 0;
    const cov = reqs ? Math.round((traced / reqs) * 100) : 0;
    const pill = (s) => `<span class="pill ${STATUS[s].cls}">${t(STATUS[s])}</span>`;
    const missing = MAIN.filter(([key, , when]) => !has(key) && (!when || when(P))).map(([, name]) => name);
    const whereNs = ["13-deployment-devops", "14-maintenance-scm", "16-security-ethics"].map((x) => chapNo(k, x)).filter(Boolean);
    const on = (stem) => !!chapNo(k, stem);
    const full = ["01-introduction", "02-process-model", "03-requirements", "04-analysis-models", "05-architecture-design", "06-data-design", "07-interface-design", "08-estimation", "09-planning-scheduling",
      "10-risk-control", "11-quality", "12-testing", "13-deployment-devops", "14-maintenance-scm", "15-reliability-metrics", "16-security-ethics"].every(on);
    // planned versus run, the same rule as chapter 11: a test has run only with evidence or a result
    const ran = (x) => !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result);
    const testsRun = TESTS.some(ran);
    const showFp = fp && on("08-estimation"), showCpm = cpm && on("09-planning-scheduling");
    const showTests = TESTS.length > 0 && (on("11-quality") || on("12-testing") || on("A-traceability"));
    const tiles = (items) => (items.length > 4 ? D.tiles(items.slice(0, Math.ceil(items.length / 2))) + D.tiles(items.slice(Math.ceil(items.length / 2))) : D.tiles(items));
    // Arabic lists of clauses read with و before every item ("…، و…، و…"), not only before the last
    const jAr = (xs, sep = "، و") => xs.map((x) => (typeof x === "string" ? x : x.ar)).join(sep);
    const out = [];

    // ---------------------------------------------------------------- Summary
    out.push(k.section({ ar: "ملخص ما أُنجز", en: "Summary of achievements" }));
    const models = [["04-analysis-models", { ar: "التحليل", en: "analysis" }], ["05-architecture-design", { ar: "التصميم", en: "design" }], ["06-data-design", { ar: "البيانات", en: "data" }], ["07-interface-design", { ar: "الواجهات", en: "interface" }]]
      .filter(([x]) => on(x)).map(([, n]) => n);
    const parts = [
      { ar: `${arN(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا")} و${arN(NFR.length, "متطلب غير وظيفي", "متطلبات غير وظيفية", "متطلبًا غير وظيفي")}`, en: `${FR.length} functional and ${NFR.length} non-functional requirement${NFR.length === 1 ? "" : "s"}` },
      UC.length && (on("03-requirements") || on("04-analysis-models")) && { ar: arN(UC.length, "حالة استخدام", "حالات استخدام"), en: `${UC.length} use case${UC.length === 1 ? "" : "s"}` },
      models.length && { ar: `نماذج ${jAr(models, " و")}`, en: `the ${joinIn(k, models)} model${models.length === 1 ? "" : "s"}` },
      on("02-process-model") && P.process?.model && { ar: "نموذج العملية", en: "the process model" },
      showFp && { ar: `تقديرًا للحجم بلغ ${L(`${fmt(fp.FP, 1)} FP`)}`, en: `a size estimate of ${fmt(fp.FP, 1)} FP` },
      showCpm && { ar: `جدولًا زمنيًا مدته ${cpm.unit === "calendar" ? arN(cpm.duration, "يوم", "أيام", "يومًا") : arN(cpm.duration, "يوم عمل", "أيام عمل", "يوم عمل")}`, en: `a schedule of ${cpm.duration} ${cpm.unit === "calendar" ? "calendar" : "working"} days` },
      on("10-risk-control") && { ar: "خطة لإدارة المخاطر", en: "a risk management plan" },
      showTests && { ar: `خطة ${on("11-quality") ? "جودة و" : ""}اختبار من ${arN(TESTS.length, testsRun ? "حالة اختبار" : "حالة اختبار مخططة", testsRun ? "حالات اختبار" : "حالات اختبار مخططة")} تغطي ${cov}% من المتطلبات`, en: `a ${on("11-quality") ? "quality and " : ""}test plan of ${TESTS.length} ${testsRun ? "" : "planned "}test case${TESTS.length === 1 ? "" : "s"} covering ${cov}% of the requirements` },
      on("13-deployment-devops") && { ar: "خطة النشر والتشغيل", en: "the deployment and operation plan" },
      on("16-security-ethics") && { ar: "ضوابط الأمن والخصوصية", en: "the security and privacy controls" },
    ].filter(Boolean);
    out.push(k.p({
      ar: `وثّقت هذه الوثيقة ${full ? `دورة حياة ${nm} كاملة` : nm}: ${jAr(parts)}.`,
      en: `This document has recorded ${full ? `the complete life cycle of ${nm}` : nm}: ${joinIn(k, parts)}.`,
    }));
    out.push(D.fig("c17-status", tiles([
      { value: String(FR.length + NFR.length), label: { ar: `${arW(FR.length + NFR.length, "متطلب موثق", "متطلبات موثقة", "متطلبًا موثقًا")}`, en: "requirements specified" } },
      ...(UC.length && (on("03-requirements") || on("04-analysis-models")) ? [{ value: String(UC.length), label: { ar: arW(UC.length, "حالة استخدام", "حالات استخدام"), en: `use case${UC.length === 1 ? "" : "s"}` } }] : []),
      ...(showTests ? [{ value: String(TESTS.length), label: testsRun ? { ar: arW(TESTS.length, "حالة اختبار", "حالات اختبار"), en: "test cases" } : { ar: arW(TESTS.length, "حالة اختبار مخططة", "حالات اختبار مخططة"), en: "planned test cases" } }] : []),
      ...(showFp ? [{ value: fmt(fp.FP, 1), label: { ar: "نقطة وظيفية", en: "function points" } }] : []),
      ...(showCpm ? [{ value: String(cpm.duration), label: { ar: `${arW(cpm.duration, "يوم", "أيام", "يومًا")} في الجدول`, en: "scheduled days" } }] : []),
      ...(showTests ? [{ value: `${cov}%`, label: { ar: "متطلبات لها حالة اختبار", en: "requirements with a test case" } }] : []),
    ]), { caption: { ar: "مؤشرات الإنجاز الرئيسية", en: "Key achievement indicators" } }));

    // ---------------------------------------------------------------- Objectives
    if (P.objectives?.length) {
      const st = (o) => (STATUS[o.status] ? o.status : "pending");
      out.push(k.p({
        ar: `يبين الجدول التالي حالة كل هدف من أهداف المشروع الواردة في ${chap(k, "01-introduction", { ar: "المقدمة", en: "the introduction" })} ومقياس التحقق منه.`,
        en: `The table gives the status of each project objective set out in ${chap(k, "01-introduction", { ar: "المقدمة", en: "the introduction" })} and the measure that verifies it.`,
      }));
      out.push(k.table({
        caption: { ar: "حالة تحقق أهداف المشروع", en: "Status of the project objectives" }, id: "c17-objectives", cls: "small", widths: ["10%", "30%", "28%", "16%", "16%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الهدف", en: "Objective" }, { ar: "المقياس والدليل", en: "Measure and evidence" }, { ar: "المتطلبات", en: "Requirements" }, { ar: "الحالة", en: "Status" }],
        rows: P.objectives.map((o) => [`<span class="nw">${o.id}</span>`, t(T(o)), `${t(o.measure)}${o.evidence ? `<br><i>${t(o.evidence)}</i>` : ""}`, ids(k, o.fr), pill(st(o))]),
      }));
      if (P.objectives.some((o) => !STATUS[o.status])) out.push(k.note({
        ar: "الأهداف المعلّمة «يُتحقق منه عند القبول» تُحدَّث حالتها ودليلها بعد اختبار القبول.",
        en: "Objectives marked “To verify at acceptance” get their status and evidence after acceptance testing.",
      }));
    }

    // ---------------------------------------------------------------- Lessons learned
    out.push(k.section({ ar: "الدروس المستفادة", en: "Lessons learned" }));
    if (P.lessons?.length) {
      out.push(k.table({
        caption: { ar: "الدروس المستفادة وما يُطبق في المشاريع القادمة", en: "Lessons learned and what to apply next time" }, id: "c17-lessons", cls: "small", widths: ["45%", "55%"],
        head: [{ ar: "الدرس", en: "Lesson" }, { ar: "ما يُطبق في المرة القادمة", en: "What to apply next time" }],
        rows: P.lessons.map((l) => [t(T(l)), t(l.apply ?? "—")]),
      }));
    } else {
      out.push(k.p({
        ar: "تُسجَّل الدروس المستفادة في نهاية المشروع من مراجعات الفريق، بحيث يقترن كل درس بإجراء محدد يُطبق في المشاريع القادمة.",
        en: "Lessons learned are captured at project close from the team's retrospectives, each paired with a concrete action for future projects.",
      }));
      out.push(k.tbd({ ar: "اكتب 3 إلى 6 دروس مستفادة من المشروع، ولكل درس ما يُطبق في المرة القادمة (PROJECT.lessons).", en: "Write 3 to 6 lessons learned from the project, each with what to apply next time (PROJECT.lessons)." }));
    }

    // ---------------------------------------------------------------- Limitations
    out.push(k.section({ ar: "حدود العمل الحالي", en: "Limitations" }));
    const lim = [];
    if (P.limitations?.length) lim.push(...P.limitations);
    else {
      if (P.scopeOut?.length) lim.push({ ar: `لا يشمل هذا الإصدار: ${join(k, P.scopeOut)}.`, en: `This release does not include ${joinIn(k, P.scopeOut)}.` });
      if (q?.illustrative && (q.DD != null || AS.defects) && (on("11-quality") || on("15-reliability-metrics"))) lim.push({ ar: "قيم العيوب وكثافتها توضيحية إلى أن تتوفر أعداد فعلية من سجل العيوب.", en: "Defect counts and density are illustrative until real counts exist in the defect log." });
      if (N?.pert?.assumedThreePoint?.length && on("09-planning-scheduling")) lim.push({ ar: `التقديرات المتفائلة والمتشائمة لـ${N.pert.assumedThreePoint.length} من الأنشطة مفترضة بنسبة ثابتة من المدة المرجحة.`, en: `Optimistic and pessimistic estimates for ${N.pert.assumedThreePoint.length} activities are assumed as a fixed share of the most likely duration.` });
      if (AS.reliability && (on("11-quality") || on("15-reliability-metrics"))) lim.push({ ar: "قيم الاعتمادية والإتاحة مبنية على افتراضات وتُستبدل ببيانات التشغيل الفعلية.", en: "Reliability and availability figures rest on assumptions and will be replaced with operating data." });
      if (tr?.untested?.length) lim.push({ ar: `متطلبات بلا حالة اختبار بعد: ${ids(k, tr.untested)}.`, en: `Requirements without a test case yet: ${ids(k, tr.untested)}.` });
      if (P.constraints?.length) lim.push({ ar: `صُمم النظام ضمن قيود المشروع: ${join(k, P.constraints)}.`, en: `The system was designed within the project's constraints: ${joinIn(k, P.constraints)}.` });
    }
    if (missing.length) lim.push(plan({
      ar: `ممارسات هندسية غير قائمة بعد ويُوصى بها${whereNs.length ? ` (${whereNs.length > 1 ? "الفصول" : "الفصل"} ${whereNs.join("، ")})` : ""}: ${joinIn(k, missing)}.`,
      en: `Engineering practices not yet in place and recommended${whereNs.length ? ` (chapter${whereNs.length > 1 ? "s" : ""} ${whereNs.join(", ")})` : ""}: ${joinIn(k, missing)}.`,
    }));
    out.push(lim.length ? k.list(lim) : k.p({ ar: "لا توجد قيود معروفة خارج ما ورد في نطاق النظام.", en: "There are no known limitations beyond the system scope." }));

    // ---------------------------------------------------------------- Future work
    const future = [...(P.future?.length ? P.future : (P.scopeOut ?? []).map((s) => ({ ...s })))];
    if (missing.length) future.push({ icon: "wrench", plan: true, ar: "استكمال الممارسات الهندسية", en: "Complete the engineering practices",
      why: { ar: `يُوصى بإضافة ${joinIn(k, missing)} قبل التوسع في الاستخدام.`, en: `Recommended: add ${joinIn(k, missing)} before use grows.` } });
    if (future.length) {
      out.push(k.section({ ar: "التطوير المستقبلي", en: "Future work" }));
      out.push(k.p({
        ar: "تُرتَّب التحسينات المستقبلية حسب قيمتها للمستخدمين وجهد تنفيذها، وتمر كل منها بدورة المتطلبات والتصميم والاختبار نفسها الموضحة في هذه الوثيقة.",
        en: "Future enhancements are ordered by their value to users and the effort they need; each goes through the same requirements, design and test cycle described in this document.",
      }));
      const icons = ["rocket", "bulb", "target", "flag", "globe", "layers"];
      out.push(D.fig("c17-roadmap", D.flow(future.slice(0, 8).map((f, i) => ({ icon: f.icon ?? icons[i % icons.length], title: T(f), text: f.horizon })), { perRow: Math.min(4, future.length), boxH: 74 }),
        { caption: { ar: "خارطة طريق التطوير المستقبلي", en: "Future development roadmap" } }));
      out.push(k.table({
        caption: { ar: "بنود خارطة الطريق ومبرراتها", en: "Roadmap items and rationale" }, id: "c17-roadmap-items", cls: "small", widths: ["34%", "66%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "المبرر", en: "Rationale" }],
        rows: future.map((f) => [t(T(f)), t(f.why ?? { ar: "مطلوب لكنه خارج نطاق الإصدار الحالي", en: "Requested but outside the scope of this release" })].map((c) => (f.plan ? plan(c) : c))),
      }));
    }

    // ---------------------------------------------------------------- Closing
    out.push(k.section({ ar: "كلمة ختامية", en: "Closing remarks" }));
    const aspects = [
      { ar: "لماذا بُني", en: "why it was built" },
      (on("03-requirements") || on("04-analysis-models")) && { ar: "ماذا يفعل", en: "what it does" },
      (on("05-architecture-design") || on("06-data-design") || on("07-interface-design")) && { ar: "كيف صُمم", en: "how it is designed" },
      (on("11-quality") || on("12-testing")) && { ar: "كيف يُختبر", en: "how it is tested" },
      (on("02-process-model") || on("08-estimation") || on("09-planning-scheduling") || on("10-risk-control")) && { ar: "كيف يُدار المشروع", en: "how the project is managed" },
      (on("13-deployment-devops") || on("14-maintenance-scm")) && { ar: "كيف يُشغَّل ويُصان", en: "how it is run and maintained" },
    ].filter(Boolean);
    out.push(k.p({
      ar: `تجمع هذه الوثيقة في مرجع واحد ما يلزم لفهم ${nm}: ${jAr(aspects)}. وتبقى الوثيقة حية؛ فعند كل تغيير في النظام يُحدَّث نموذج البيانات الذي تُشتق منه أرقامها وجداولها، ويُسجَّل إصدار جديد منها في سجل المراجعات.`,
      en: `This document brings together in one reference what is needed to understand ${nm}: ${joinIn(k, aspects)}. It remains a living document: with every change to the system, the data model behind its numbers and tables is updated and a new version is recorded in the revision history.`,
    }));
    return out;
  },
};
