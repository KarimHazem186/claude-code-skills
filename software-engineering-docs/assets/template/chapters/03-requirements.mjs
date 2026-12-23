// Chapter 3 — Software requirements specification (IEEE 29148 layout). Built from PROJECT (context, stack,
// environments, constraints, architecture.links, features, and the optional feasibility, elicitation, assumptions),
// ACTORS, MODULES, FR, NFR, UC, SCREENS, API, EXTERNAL, STORIES (optional ac: acceptance criteria) and TESTS.
// For a real project: fill PROJECT.elicitation with how the requirements were gathered and what was learned
// (interviews, questionnaires, observation, documents, prototypes, benchmarks) — it replaces the [[TBD]] below;
// add PROJECT.feasibility if the team wrote its own feasibility study (otherwise it is derived from the model).
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { arN, asBuilt, assumed, authOf, chap, chapNo, fmt, ids, join, lcFirst, leadRole, NFRCAT, plan, PRI, T, theory } from "./_lib.mjs";

const { PROJECT: P, ACTORS = [], MODULES = [], FR = [], NFR = [], UC = [], SCREENS = [], API = [], EXTERNAL = [], STORIES = [], TESTS = [], N } = M;
const PILL = { M: "must", S: "should", C: "could", W: "wont" };
// ISO/IEC 25010 product-quality characteristics among NFRCAT keys; the other categories (availability, scalability,
// accessibility, legal) are not top-level 25010 characteristics and are named as such.
const ISO25010 = ["performance", "reliability", "security", "usability", "compatibility", "maintainability", "portability"];
/** A test is planned unless it records evidence of a run (status "planned" or planned: true always counts as planned). */
const isPlanned = (x) => !!(x.planned || x.status === "planned" || !x.evidence);
const TECHNIQUE = {
  interview: { ar: "المقابلات", en: "Interviews" }, questionnaire: { ar: "الاستبيانات", en: "Questionnaires" }, observation: { ar: "الملاحظة", en: "Observation" },
  workshop: { ar: "ورش العمل", en: "Workshops" }, document: { ar: "تحليل الوثائق", en: "Document analysis" }, prototype: { ar: "النماذج الأولية", en: "Prototyping" },
  benchmark: { ar: "مقارنة المنافسين", en: "Competitor benchmarking" }, brainstorming: { ar: "العصف الذهني", en: "Brainstorming" }, code: { ar: "تحليل النظام القائم", en: "Analysis of the existing system" },
};
// Words that make a requirement ambiguous (checked automatically in the validation section).
const VAGUE = /\b(fast|quick|easy|user[- ]friendly|simple|flexible|efficient|appropriate|etc|as needed|robust|modern|intuitive)\b|سريع|سهل|مرن|بسيط|مناسب|إلخ|حديث/i;

export default {
  title: { ar: "مواصفات متطلبات البرمجيات", en: "Software Requirements Specification" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const testsOf = (id) => TESTS.filter((x) => [...(x.fr ?? []), ...(x.nfr ?? [])].includes(id));
    const ucsOf = (a) => UC.filter((u) => (u.actors ?? []).includes(a.id));
    const pill = (p) => `<span class="pill ${PILL[p] ?? "wont"}">${t(PRI[p] ?? { ar: p, en: p })}</span>`;
    // "assumed" is a marker, not a file: printed in the reading language
    const src = (s) => (!s ? "—" : /^assumed$/i.test(String(s).trim()) ? `<span class="src"><i>${t(assumed)}</i></span>` : `<span class="src">${L(k.esc(s))}</span>`);
    const on = (stem) => !!chapNo(k, stem);
    const final = k.config?.status === "final";
    const inChap = (stem) => (chap(k, stem) ? ` (${chap(k, stem)})` : "");
    const F = P.features ?? {};
    const out = [];

    out.push(
      k.p({
        ar: `يحدد هذا الفصل ما يجب أن يفعله النظام (المتطلبات الوظيفية) وكيف يجب أن يؤدي ذلك (المتطلبات غير الوظيفية)، وفق هيكل مواصفات المتطلبات في المعيار ${L("ISO/IEC/IEEE 29148")}. ويضم ${join(k, [FR.length && arN(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا"), NFR.length && arN(NFR.length, "متطلب غير وظيفي", "متطلبات غير وظيفية", "متطلبًا غير وظيفي"), STORIES.length && arN(STORIES.length, "قصة مستخدم", "قصص مستخدم")].filter(Boolean))}، لكل منها رمز ثابت تتبعه بقية الفصول.`,
        en: `This chapter states what the system shall do (functional requirements) and how well it shall do it (non-functional requirements), following the requirements-specification structure of ISO/IEC/IEEE 29148. It holds ${join(k, [FR.length && `${FR.length} functional ${FR.length === 1 ? "requirement" : "requirements"}`, NFR.length && `${NFR.length} non-functional ${NFR.length === 1 ? "requirement" : "requirements"}`, STORIES.length && `${STORIES.length} user ${STORIES.length === 1 ? "story" : "stories"}`].filter(Boolean))}, each with a fixed identifier used throughout the document.`,
      }),

      // ------------------------------------------------------------ RE process
      k.section({ ar: "عملية هندسة المتطلبات", en: "Requirements engineering process" }),
      k.p({
        ar: "هندسة المتطلبات (Requirements Engineering) عملية منظمة لاكتشاف احتياجات أصحاب المصلحة وتحليلها وتوثيقها والتحقق منها وإدارتها طوال عمر المشروع. وتبدأ بدراسة الجدوى، ثم الاستنباط، فالتحليل والتفاوض، فالتوثيق، فالتحقق، بينما تستمر إدارة المتطلبات في كل المراحل.",
        en: "Requirements engineering is the systematic process of discovering, analysing, documenting, validating and managing stakeholder needs throughout the life of the project. It starts with a feasibility study, followed by elicitation, analysis and negotiation, specification and validation, while requirements management runs through every stage.",
      }),
      D.fig("c3-re", D.flow([
        { title: { ar: "دراسة الجدوى", en: "Feasibility study" }, icon: "target" },
        { title: { ar: "الاستنباط", en: "Elicitation" }, icon: "chat" },
        { title: { ar: "التحليل والتفاوض", en: "Analysis and negotiation" }, icon: "layers" },
        { title: { ar: "التوثيق", en: "Specification" }, icon: "doc" },
        { title: { ar: "التحقق", en: "Validation" }, icon: "check" },
        { title: { ar: "الإدارة", en: "Management" }, icon: "loop" },
      ], { perRow: 3, boxH: 56, loop: true, loopLabel: { ar: "التغييرات تعود إلى التحليل", en: "changes return to analysis" } }), { caption: { ar: "عملية هندسة المتطلبات", en: "Requirements engineering process" } }),
    );

    // ------------------------------------------------------------ feasibility
    const fe = P.feasibility ?? {};
    const c = N?.cocomo, cp = N?.cpm;
    const stack = (P.stack ?? []).map((s) => s.tech);
    const humans = ACTORS.filter((a) => a.kind !== "system");
    const privacy = asBuilt("privacyPolicy", { ar: "وسياسة الخصوصية منشورة.", en: "A privacy policy is published." }, { ar: "ويُوصى بنشر سياسة خصوصية قبل الإطلاق.", en: "Recommended: publish a privacy policy before launch." });
    // Each row states facts from the model (or the team's own study, PROJECT.feasibility) with its basis; no verdict is
    // invented. Economic and schedule rows cite the estimate and the plan only when those chapters and numbers exist;
    // a chapter that is present without its numbers gets a TBD, and a profile without them drops the row.
    const fromModel = { ar: "نموذج المشروع", en: "Project model" }, study = { ar: "دراسة الجدوى للمشروع", en: "The project's feasibility study" };
    const verdict = (x) => x?.result ?? null;
    const FEAS = [];
    if (fe.technical || stack.length) FEAS.push([{ ar: "الجدوى التقنية", en: "Technical" }, fe.technical ?? { ar: `يقوم النظام على: ${stack.map(L).join("، ")}.`, en: `The system is built on ${stack.join(", ")}.` }, fe.technical ? study : { ar: "المكدس التقني في نموذج المشروع", en: "Technology stack in the project model" }, verdict(fe.technical)]);
    if (fe.economic) FEAS.push([{ ar: "الجدوى الاقتصادية", en: "Economic" }, fe.economic, study, verdict(fe.economic)]);
    else if (on("08-estimation")) FEAS.push([{ ar: "الجدوى الاقتصادية", en: "Economic" }, c?.intermediate ? {
      ar: `الجهد المقدّر ${L(fmt(c.intermediate.E))} شخص-شهر${c.cost ? ` بتكلفة تقريبية ${L(`${fmt(c.cost.intermediate)} ${c.currency}`)} (تكلفة شهر العمل افتراض)` : ""}.`,
      en: `Estimated effort ${fmt(c.intermediate.E)} person-months${c.cost ? ` at about ${fmt(c.cost.intermediate)} ${c.currency} (cost per person-month assumed)` : ""}.`,
    } : k.tbd({ ar: "الجهد والتكلفة المقدّران (افتراضات التقدير في ASSUMPTIONS)", en: "Estimated effort and cost (the estimation inputs in ASSUMPTIONS)" }), c?.intermediate ? { ar: `${chap(k, "08-estimation")} (COCOMO)`, en: `${chap(k, "08-estimation")} (COCOMO)` } : { ar: "لم يُقدَّر بعد", en: "Not estimated yet" }, null]);
    {
      const opText = {
        ar: `يخدم ${arN(humans.length, "فئة", "فئات", "فئةً")} من المستخدمين (${humans.map((a) => a.ar).join("، ")}) عبر ${arN(MODULES.length, "وحدة وظيفية", "وحدات وظيفية", "وحدةً وظيفية")}${SCREENS.length ? ` و${arN(SCREENS.length, "شاشة", "شاشات")}` : API.length ? `، ويصلون إليه عبر تطبيقات عميلة تستدعي واجهته البرمجية (${arN(API.length, "نقطة", "نقاط", "نقطةً")})` : ""}.`,
        en: `Serves ${humans.length} user ${humans.length === 1 ? "group" : "groups"} (${join(k, humans.map(T))}) through ${MODULES.length} functional ${MODULES.length === 1 ? "module" : "modules"}${SCREENS.length ? ` and ${SCREENS.length} ${SCREENS.length === 1 ? "screen" : "screens"}` : API.length ? `, reached by client applications that call its API (${API.length} ${API.length === 1 ? "endpoint" : "endpoints"})` : ""}.`,
      };
      if (fe.operational || humans.length) FEAS.push([{ ar: "الجدوى التشغيلية", en: "Operational" }, fe.operational ?? opText, fe.operational ? study : { ar: "الفاعلون والوحدات في نموذج المشروع", en: "Actors and modules in the project model" }, verdict(fe.operational)]);
    }
    if (fe.schedule) FEAS.push([{ ar: "الجدوى الزمنية", en: "Schedule" }, fe.schedule, study, verdict(fe.schedule)]);
    else if (on("09-planning-scheduling")) FEAS.push([{ ar: "الجدوى الزمنية", en: "Schedule" }, cp ? { ar: `المسار الحرج ${L(fmt(cp.duration))} يوم عمل، من ${L(cp.start)} إلى ${L(cp.end)}.`, en: `Critical path of ${fmt(cp.duration)} working days, ${cp.start} to ${cp.end}.` }
      : k.tbd({ ar: "مدة المشروع وتواريخه (الأنشطة وتاريخ البدء في نموذج المشروع)", en: "Project duration and dates (the activities and start date in the project model)" }), cp ? { ar: `${chap(k, "09-planning-scheduling")} (CPM)`, en: `${chap(k, "09-planning-scheduling")} (CPM)` } : { ar: "لم يُخطَّط بعد", en: "Not planned yet" }, null]);
    if (fe.legal || F.personalData !== undefined) FEAS.push([{ ar: "الجدوى القانونية", en: "Legal" }, fe.legal ?? (F.personalData ? {
      ar: `يعالج النظام بيانات شخصية، فيلزمه الالتزام بقانون حماية البيانات المطبّق. ${privacy.ar}`,
      en: `The system processes personal data, so it must comply with the applicable data-protection law. ${privacy.en}`,
    } : { ar: "لا يسجل نموذج المشروع معالجة لبيانات شخصية.", en: "The project model records no processing of personal data." }), fe.legal ? study : fromModel, verdict(fe.legal)]);
    const withVerdict = FEAS.some((r) => r[3]);
    const feTheory = theory({ ar: "تجيب دراسة الجدوى عن سؤال واحد: هل يستحق المشروع التنفيذ، وهل يمكن تنفيذه بالموارد والوقت المتاحين؟", en: "The feasibility study answers one question: is the project worth doing, and can it be done with the time and resources available?" });
    // name only the figures the table really prints, and the chapter each one comes from
    const citeE = c?.intermediate && on("08-estimation") && !fe.economic, citeS = cp && on("09-planning-scheduling") && !fe.schedule;
    const cited = [citeE && chap(k, "08-estimation"), citeS && chap(k, "09-planning-scheduling")].filter(Boolean);
    const citedWhat = citeE && citeS ? { ar: "أرقام الجهد والمدة مأخوذة", en: "the effort and duration figures" } : citeE ? { ar: "رقم الجهد مأخوذ", en: "the effort figure" } : { ar: "أرقام المدة مأخوذة", en: "the duration figures" };
    if (FEAS.length) out.push(
      k.section({ ar: "دراسة الجدوى", en: "Feasibility study" }),
      k.p({
        ar: `${t(feTheory)} ويلخص الجدول ما يسجله المشروع في كل بعد من أبعاد الجدوى ومصدره${cited.length ? `؛ و${citedWhat.ar} من ${cited.join(" و")}` : ""}.`,
        en: `${t(feTheory)} The table summarises what the project records for each dimension of feasibility and where it comes from${cited.length ? `; ${citedWhat.en} ${citeE && !citeS ? "comes" : "come"} from ${join(k, cited)}` : ""}.`,
      }),
      k.table({
        caption: { ar: "ملخص دراسة الجدوى", en: "Feasibility summary" }, id: "c3-feasibility", cls: "small", widths: withVerdict ? ["16%", "48%", "20%", "16%"] : ["18%", "56%", "26%"],
        head: [{ ar: "البعد", en: "Dimension" }, { ar: "التقييم", en: "Assessment" }, { ar: "المصدر", en: "Basis" }, ...(withVerdict ? [{ ar: "النتيجة", en: "Result" }] : [])],
        rows: FEAS.map(([d, a, b, v]) => [t(d), typeof a === "string" ? a : t(a), t(b), ...(withVerdict ? [v ? t(v) : "—"] : [])]),
      }),
    );

    // ------------------------------------------------------------ elicitation
    out.push(
      k.section({ ar: "استنباط المتطلبات", en: "Requirements elicitation" }),
      k.p({ ar: "الاستنباط (Elicitation) جمع المتطلبات من أصحاب المصلحة والوثائق والأنظمة القائمة. ولا تكفي تقنية واحدة؛ فالمقابلة تكشف الأهداف، والاستبيان يقيس انتشار الاحتياج، والملاحظة تكشف ما لا يقوله المستخدمون، والنموذج الأولي يثبت الفهم المشترك.", en: "Elicitation gathers requirements from stakeholders, documents and existing systems. No single technique is enough: interviews reveal goals, questionnaires measure how widespread a need is, observation reveals what users do not say, and prototypes confirm a shared understanding." }),
    );
    const EL = P.elicitation ?? [];
    if (EL.length) {
      out.push(k.table({
        caption: { ar: "تقنيات الاستنباط المستخدمة ونتائجها", en: "Elicitation techniques used and their findings" }, id: "c3-elicitation", cls: "small", widths: ["20%", "22%", "58%"],
        head: [{ ar: "التقنية", en: "Technique" }, { ar: "المشاركون", en: "Participants" }, { ar: "أهم النتائج", en: "Key findings" }],
        rows: EL.map((e) => [t(TECHNIQUE[e.technique] ?? e.technique), e.who ? `${t(e.who)}${e.n ? ` (${e.n})` : ""}` : e.n ? String(e.n) : "—", `<ul class="list">${(e.findings ?? []).map((f) => `<li>${t(f)}</li>`).join("")}</ul>`]),
      }));
    } else {
      out.push(k.p(k.tbd({ ar: "اذكر تقنيات الاستنباط التي استُخدمت فعلًا (مقابلات، استبيانات، ملاحظة، تحليل وثائق، نماذج أولية) ومن شارك فيها وأهم ما خرجت به (PROJECT.elicitation).", en: "State the elicitation techniques actually used (interviews, questionnaires, observation, document analysis, prototypes), who took part and the key findings (PROJECT.elicitation)." })));
    }

    // ------------------------------------------------------------ user vs system requirements
    const pairs = STORIES.slice(0, 6);
    if (pairs.length) out.push(
      k.section({ ar: "متطلبات المستخدم ومتطلبات النظام", en: "User requirements and system requirements" }),
      k.p({ ar: "متطلبات المستخدم عبارات بلغة طبيعية تصف ما يحتاجه المستخدم ويفهمها غير المتخصص، بينما متطلبات النظام مواصفات دقيقة لما يجب أن يفعله النظام وتصلح أساسًا للتصميم والاختبار. ويبيّن الجدول كيف تتحول قصص المستخدم إلى متطلبات نظام.", en: "User requirements are natural-language statements of what users need, readable by non-specialists; system requirements are precise statements of what the system shall do, detailed enough to design and test against. The table shows how user stories are refined into system requirements." }),
      k.table({
        caption: { ar: "من متطلبات المستخدم إلى متطلبات النظام", en: "From user requirements to system requirements" }, id: "c3-user-sys", cls: "small", widths: ["42%", "58%"],
        head: [{ ar: "متطلب المستخدم (قصة)", en: "User requirement (story)" }, { ar: "متطلبات النظام", en: "System requirements" }],
        rows: pairs.map((s) => [`<span class="nw">${L(s.id)}</span> ${t(T(s))}`, `<ul class="list">${(s.fr ?? []).map((f) => FR.find((x) => x.id === f)).filter(Boolean).map((f) => `<li><span class="nw">${L(f.id)}</span> ${t(T(f))}</li>`).join("")}</ul>`]),
      }),
    );

    // ------------------------------------------------------------ overall description
    const appName = (s) => t(s.app ?? { ar: "الواجهة", en: "User interface" });
    const UI = [...new Set(SCREENS.map(appName))].map((app) => [app, SCREENS.filter((s) => appName(s) === app)]);
    const deps = [
      ...(P.assumptions ?? []),
      ...ACTORS.filter((a) => a.kind === "system").map((a) => ({ ar: `يعتمد النظام على ${a.ar}: ${t(a.desc ?? "")}`, en: `The system depends on ${a.en}: ${t(a.desc ?? "")}` })),
      ...EXTERNAL.map((e) => ({ ar: `يقرأ النظام بيانات من ${e.ar} ولا يتحكم فيها.`, en: `The system reads data from ${e.en} and does not maintain it.` })),
    ];
    out.push(
      k.section({ ar: "الوصف العام", en: "Overall description" }),
      k.sub({ ar: "منظور المنتج", en: "Product perspective" }),
      k.p({ ar: `${t(P.context)}${(P.stack ?? []).length ? " ويوضح الشكل موقع النظام بين مستخدميه والتقنيات التي يقوم عليها." : ""}`, en: `${t(P.context)}${(P.stack ?? []).length ? " The figure shows where the system sits between its users and the technologies it is built on." : ""}` }),
    );
    if ((P.stack ?? []).length) out.push(D.fig("c3-perspective", D.layers([
      { title: { ar: "المستخدمون", en: "Users" }, text: join(k, humans.map(T)), icon: "users" },
      ...P.stack.map((s) => ({ title: s.layer, text: `${s.tech} — ${t(s.why)}`, icon: "layers" })),
    ]), { caption: { ar: "منظور المنتج: المستخدمون وطبقات التقنية", en: "Product perspective: users and technology layers" } }));
    out.push(
      k.sub({ ar: "وظائف المنتج", en: "Product functions" }),
      k.table({
        caption: { ar: "وظائف المنتج حسب الوحدة", en: "Product functions by module" }, id: "c3-functions", cls: "small", widths: ["9%", "24%", "43%", "12%", "12%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الوحدة", en: "Module" }, { ar: "الوظيفة", en: "Function" }, { ar: "المتطلبات", en: "Requirements" }, { ar: "منها «يجب»", en: "of which Must" }],
        rows: MODULES.map((m) => { const f = FR.filter((x) => x.module === m.id); return [L(m.id), t(T(m)), t(m.desc ?? ""), `<span class="num">${f.length}</span>`, `<span class="num">${f.filter((x) => x.pri === "M").length}</span>`]; }),
      }),
      k.sub({ ar: "فئات المستخدمين وخصائصهم", en: "User classes and characteristics" }),
      k.table({
        caption: { ar: "فئات المستخدمين", en: "User classes" }, id: "c3-users", cls: "small", widths: ["22%", "52%", "26%"],
        head: [{ ar: "الفئة", en: "User class" }, { ar: "الخصائص والاحتياجات", en: "Characteristics and needs" }, { ar: "حالات الاستخدام", en: "Use cases" }],
        rows: humans.map((a) => [t(T(a)), t(a.desc ?? ""), ids(k, ucsOf(a).map((u) => u.id)) || "—"]),
      }),
    );
    if ((P.environments ?? []).length) out.push(
      k.sub({ ar: "بيئة التشغيل", en: "Operating environment" }),
      k.table({
        caption: { ar: "بيئات التشغيل", en: "Operating environments" }, id: "c3-env", cls: "small", widths: ["28%", "50%", "22%"],
        head: [{ ar: "البيئة", en: "Environment" }, { ar: "المكان", en: "Where" }, { ar: "الحالة", en: "Status" }],
        // an environment marked planned is not built yet: its row is a plan, not a fact
        rows: P.environments.map((e) => (e.planned
          ? [t(plan(T(e))), t(plan(e.where ?? "—")), t(plan({ ar: "مخططة", en: "Planned" }))]
          : [t(T(e)), t(e.where ?? "—"), t({ ar: "قائمة", en: "In place" })])),
      }),
    );
    // constraints only as recorded (PROJECT.constraints, legal NFRs); the stack as built is shown in the perspective figure
    const cons = [...(P.constraints ?? []), ...NFR.filter((n) => n.cat === "legal").map((n) => ({ ar: `${L(n.id)}: ${n.ar}`, en: `${n.id}: ${n.en}` }))];
    if (cons.length) out.push(k.sub({ ar: "قيود التصميم والتنفيذ", en: "Design and implementation constraints" }), k.list(cons));
    // only what the model records (PROJECT.assumptions, external systems, EXTERNAL); nothing recorded → no section,
    // rather than a claim that the system has no dependencies
    if (deps.length) out.push(k.sub({ ar: "الافتراضات والاعتماديات", en: "Assumptions and dependencies" }), k.list(deps));

    // ------------------------------------------------------------ external interfaces
    const links = P.architecture?.links ?? [];
    const comp = (id) => (P.architecture?.components ?? []).find((x) => x.id === id) ?? { ar: id, en: id };
    // external systems once: an EXTERNAL data file ("Email service (delivery status)") of a system already named is not repeated
    const sysA = ACTORS.filter((a) => a.kind === "system");
    const sysIf = [...sysA.map(T), ...EXTERNAL.filter((e) => !sysA.some((a) => e.en?.startsWith(a.en) || e.ar?.startsWith(a.ar))).map(T)];
    // the API's access levels, named by the actor that holds each role ("public" = no sign-in)
    const roleName = (r) => (r === "public" ? { ar: "عامة (دون تسجيل دخول)", en: "public (no sign-in)" } : (() => { const a = ACTORS.find((x) => x.id === r || String(x.en).toLowerCase() === String(r).toLowerCase()); return a ? T(a) : { ar: L(r), en: r }; })());
    const levels = [...new Set(API.flatMap(authOf))].map(roleName);
    const apiText = API.length ? {
      ar: `واجهة النظام البرمجية: ${arN(API.length, "نقطة", "نقاط", "نقطةً")}${levels.length ? ` بمستويات وصول: ${levels.map((x) => x.ar).join("، ")}` : ""}${inChap("07-interface-design")}.`,
      en: `the system's own API: ${API.length} ${API.length === 1 ? "endpoint" : "endpoints"}${levels.length ? ` with the access levels ${join(k, levels)}` : ""}${inChap("07-interface-design")}.`,
    } : null;
    const IFROWS = [
      [{ ar: "واجهات المستخدم", en: "User interfaces" }, UI.length
        ? UI.map(([app, s]) => (ar ? `${app}: ${arN(s.length, "شاشة", "شاشات")}` : `${app}: ${s.length} ${s.length === 1 ? "screen" : "screens"}`)).join(ar ? "؛ " : "; ") + inChap("07-interface-design")
        : API.length ? t({ ar: "لا شاشات للنظام نفسه؛ يصل إليه مستخدموه عبر تطبيقات عميلة تستدعي واجهته البرمجية.", en: "None of its own: the system has no screens; its users reach it through client applications that call its API." }) : "—"],
      [{ ar: "واجهات العتاد", en: "Hardware interfaces" }, t(F.mobile ? { ar: "هواتف ذكية بنظامي Android وiOS.", en: "Android and iOS smartphones." }
        : SCREENS.length ? { ar: "لا يحدد المشروع عتادًا خاصًا؛ تعمل الواجهة على أجهزة المستخدمين.", en: "No special hardware is specified; the user interface runs on the users' own devices." }
        : { ar: "لا توجد: النظام خدمة تعمل على الخادم ولا تتعامل مع عتاد مباشرة.", en: "None: the system is a server-side service with no direct hardware interface." })],
      ...(sysIf.length || apiText ? [[{ ar: "واجهات البرمجيات", en: "Software interfaces" }, `${sysIf.length ? `${join(k, sysIf)}${apiText ? (ar ? "؛ و" : "; and ") : "."}` : ""}${apiText ? (sysIf.length || ar ? t(apiText) : t(apiText).replace(/^t/, "T")) : ""}`]] : []),
      ...(links.length ? [[{ ar: "واجهات الاتصال", en: "Communication interfaces" }, links.map(([a, b, p]) => `${t(T(comp(a)))} ${ar ? "←" : "→"} ${t(T(comp(b)))}${p ? `: ${L(p)}` : ""}`).join(ar ? "؛ " : "; ")]] : []),
    ];
    out.push(
      k.section({ ar: "متطلبات الواجهات الخارجية", en: "External interface requirements" }),
      k.table({
        caption: { ar: "الواجهات الخارجية للنظام", en: "External interfaces of the system" }, id: "c3-interfaces", cls: "small", widths: ["22%", "78%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "الوصف", en: "Description" }],
        rows: IFROWS.map(([a, b]) => [t(a), b]),
      }),
    );

    // ------------------------------------------------------------ functional requirements
    const by = N?.counts?.frByPri ?? Object.fromEntries(["M", "S", "C", "W"].map((p) => [p, FR.filter((f) => f.pri === p).length]));
    const used = ["M", "S", "C", "W"].filter((p) => by[p] > 0);
    out.push(
      k.section({ ar: "المتطلبات الوظيفية", en: "Functional requirements" }),
      k.p(used.length > 1 ? {
        ar: `رُتّبت المتطلبات الوظيفية حسب الوحدة، ولكل متطلب أولوية بطريقة MoSCoW ومصدر يمكن الرجوع إليه. ويبيّن الشكل توزيع الأولويات: ${join(k, used.map((p) => `${by[p]} «${PRI[p].ar}»`))}.`,
        en: `Functional requirements are grouped by module; each has a MoSCoW priority and a traceable source. The figure shows the priority split: ${join(k, used.map((p) => `${by[p]} ${PRI[p].en}`))}.`,
      } : {
        ar: `رُتّبت المتطلبات الوظيفية حسب الوحدة، ولكل متطلب أولوية بطريقة MoSCoW ومصدر يمكن الرجوع إليه${used.length ? `؛ وأولوية المتطلبات كلها «${PRI[used[0]].ar}»` : ""}.`,
        en: `Functional requirements are grouped by module; each has a MoSCoW priority and a traceable source${used.length ? `. All ${FR.length} have the priority ${PRI[used[0]].en}` : ""}.`,
      }),
      used.length > 1 ? D.fig("c3-moscow", D.tiles(used.map((p) => ({ value: String(by[p]), label: PRI[p], color: { M: "rose", S: "sand", C: "sky", W: "grey" }[p] }))), { caption: { ar: "توزيع المتطلبات الوظيفية حسب أولوية MoSCoW", en: "Functional requirements by MoSCoW priority" } }) : "",
    );
    MODULES.forEach((m) => {
      const rows = FR.filter((f) => f.module === m.id);
      if (!rows.length) return;
      out.push(
        k.sub({ ar: `${m.ar} (${m.id})`, en: `${m.en} (${m.id})` }),
        k.table({
          caption: { ar: `المتطلبات الوظيفية — ${m.ar}`, en: `Functional requirements — ${m.en}` }, id: `c3-fr-${m.id}`, cls: rows.length > 12 ? "xs" : "small", widths: ["11%", "55%", "12%", "22%"],
          head: [{ ar: "الرمز", en: "ID" }, { ar: "المتطلب", en: "Requirement" }, { ar: "الأولوية", en: "Priority" }, { ar: "المصدر", en: "Source" }],
          rows: rows.map((f) => [`<span class="nw">${L(f.id)}</span>`, t(T(f)), pill(f.pri), src(f.src)]),
        }),
      );
    });
    const orphan = FR.filter((f) => !MODULES.some((m) => m.id === f.module));
    if (orphan.length) out.push(k.caution({ ar: `متطلبات بلا وحدة معرّفة: ${ids(k, orphan.map((f) => f.id))}.`, en: `Requirements with no defined module: ${ids(k, orphan.map((f) => f.id))}.` }));

    // ------------------------------------------------------------ non-functional requirements
    const cats = [...Object.keys(NFRCAT), ...new Set(NFR.map((n) => n.cat))].filter((c_, i, a) => a.indexOf(c_) === i && NFR.some((n) => n.cat === c_));
    const isoCats = cats.filter((c_) => ISO25010.includes(c_)), otherCats = cats.filter((c_) => !ISO25010.includes(c_));
    const catName = (c_) => NFRCAT[c_] ?? { ar: c_, en: c_ };
    const lc = (x) => ({ ar: x.ar, en: x.en.toLowerCase() });
    const nfrTested = NFR.filter((n) => testsOf(n.id).length), nfrMeasured = NFR.filter((n) => n.measure);
    const nfrTests = [...new Set(nfrTested.flatMap((n) => testsOf(n.id)))], allPlanned = nfrTests.length && nfrTests.every(isPlanned);
    // a test case is "planned" until it records evidence of a run; the column says so instead of implying a result
    const testCell = (id) => { const xs = testsOf(id); if (!xs.length) return "—"; const p = xs.filter(isPlanned), r = xs.filter((x) => !isPlanned(x));
      return [r.length && ids(k, r.map((x) => x.id)), p.length && `${ids(k, p.map((x) => x.id))}${allPlanned ? "" : ` <span class="src">(${t({ ar: "مخطط", en: "planned" })})</span>`}`].filter(Boolean).join("; "); };
    if (NFR.length) out.push(
      k.section({ ar: "المتطلبات غير الوظيفية", en: "Non-functional requirements" }),
      k.p({
        ar: `تُصنّف المتطلبات غير الوظيفية وفق ${isoCats.length ? `خصائص الجودة في النموذج ${L("ISO/IEC 25010")} (${isoCats.map((c_) => catName(c_).ar).join("، ")})` : ""}${isoCats.length && otherCats.length ? "، إضافة إلى " : ""}${otherCats.length ? `${otherCats.map((c_) => catName(c_).ar).join(" و")}، وهي ليست من خصائص هذا النموذج الرئيسية` : ""}. ${nfrMeasured.length === NFR.length ? "ولكل متطلب مقياس قابل للتحقق" : `ولـ${arN(nfrMeasured.length, "متطلب", "متطلبات", "متطلبًا")} من ${NFR.length} مقياس قابل للتحقق`}${nfrTested.length ? `، ${nfrTested.length === NFR.length ? "ولكل متطلب" : `ولـ${arN(nfrTested.length, "متطلب", "متطلبات", "متطلبًا")} منها`} حالة اختبار ${allPlanned ? "مخططة للتحقق منه، لم تُنفذ بعد" : "تتحقق منه"}` : ""}. ويبيّن عمود المصدر أصل كل متطلب، ويُعلَّم المفترض منها.`,
        en: `Non-functional requirements are classified by ${isoCats.length ? `the ISO/IEC 25010 quality characteristics (${join(k, isoCats.map(catName))})` : ""}${isoCats.length && otherCats.length ? ", plus " : ""}${otherCats.length ? `${join(k, otherCats.map((c_) => lc(catName(c_))))}, which ${otherCats.length === 1 ? "is not a top-level characteristic" : "are not top-level characteristics"} of that model` : ""}. ${nfrMeasured.length === NFR.length ? "Each has a verifiable measure" : `${nfrMeasured.length} of ${NFR.length} have a verifiable measure`}${nfrTested.length === NFR.length && nfrMeasured.length === NFR.length ? " and" : nfrTested.length ? `; ${nfrTested.length === NFR.length ? "each has" : `${nfrTested.length} of them ${nfrTested.length === 1 ? "has" : "have"}`}` : ""}${nfrTested.length ? ` a test case ${allPlanned ? "planned to verify it, not yet run" : "that verifies it"}` : ""}. The source column gives the origin of each requirement and marks assumed ones.`,
      }),
      k.table({
        caption: { ar: "المتطلبات غير الوظيفية", en: "Non-functional requirements" }, id: "c3-nfr", cls: NFR.length > 12 ? "xs" : "small", widths: ["9%", "14%", "18%", "29%", "16%", "14%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الخاصية", en: "Characteristic" }, { ar: "المتطلب", en: "Requirement" }, { ar: "المقياس", en: "Measure" }, { ar: "المصدر", en: "Source" }, { ar: allPlanned ? "حالة الاختبار المخططة" : "حالة الاختبار", en: allPlanned ? "Planned test" : "Test case" }],
        rows: [...NFR].sort((a, b) => cats.indexOf(a.cat) - cats.indexOf(b.cat)).map((n) => [`<span class="nw">${L(n.id)}</span>`, t(catName(n.cat)), t(T(n)), t(n.measure ?? "—"), src(n.src), testCell(n.id)]),
      }),
    );

    // ------------------------------------------------------------ user stories + acceptance criteria
    if (STORIES.length) out.push(
      k.section({ ar: "قصص المستخدم ومعايير القبول", en: "User stories and acceptance criteria" }),
      k.p({ ar: `تُكتب قصة المستخدم بصيغة «بصفتي … أريد … حتى …»، ولكل قصة معايير قبول تحدد متى تُعد منجزة.${STORIES.some((s) => !s.ac?.length) ? " وحين لا تُكتب معايير مستقلة تُعتمد حالات الاختبار المرتبطة بمتطلبات القصة معاييرَ قبول لها." : ""}`, en: `A user story follows the form "As a … I want … so that …"; each story has acceptance criteria that decide when it is done.${STORIES.some((s) => !s.ac?.length) ? " Where no separate criteria are written, the test cases linked to the story's requirements serve as its acceptance criteria." : ""}` }),
      k.table({
        caption: { ar: "قصص المستخدم ومعايير قبولها", en: "User stories and their acceptance criteria" }, id: "c3-stories", cls: STORIES.length > 10 ? "xs" : "small", widths: ["10%", "40%", "50%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "القصة", en: "Story" }, { ar: "معايير القبول", en: "Acceptance criteria" }],
        rows: STORIES.map((s) => {
          const ac = s.ac?.length ? s.ac.map((x) => t(x)) : TESTS.filter((x) => (x.fr ?? []).some((f) => (s.fr ?? []).includes(f))).map((x) => `<span class="nw">${L(x.id)}</span> ${t(T(x))}`);
          return [`<span class="nw">${L(s.id)}</span>`, t(T(s)), ac.length ? `<ul class="list">${ac.map((a) => `<li>${a}</li>`).join("")}</ul>` : "—"];
        }),
      }),
    );

    // ------------------------------------------------------------ validation: quality attributes, checked automatically
    const all = [...FR, ...NFR];
    const vague = all.filter((r) => VAGUE.test(`${r.en} ${r.ar} ${r.measure?.en ?? ""}`));
    const unmeasured = NFR.filter((n) => !/\d/.test(n.measure?.en ?? ""));
    const noTest = all.filter((r) => !testsOf(r.id).length);
    const noTrace = FR.filter((f) => !f.src || !(f.uc ?? []).length);
    const dup = FR.filter((f, i) => FR.findIndex((g) => g.en.trim().toLowerCase() === f.en.trim().toLowerCase()) !== i);
    const res = (list) => (list.length ? `<span class="pill md">${list.length}</span> ${ids(k, list.map((r) => r.id).slice(0, 8))}${list.length > 8 ? " …" : ""}` : `<span class="pill lo">${ar ? "مستوفى" : "Met"}</span>`);
    out.push(
      k.section({ ar: "التحقق من المتطلبات", en: "Requirements validation" }),
      k.p({ ar: "يتأكد التحقق من المتطلبات (Validation) من أن المواصفات تعبّر عن احتياج أصحاب المصلحة فعلًا قبل البناء عليها، لأن تكلفة إصلاح خطأ في المتطلبات تتضاعف كلما اكتُشف متأخرًا. وتُستخدم لذلك المراجعات الرسمية، والنماذج الأولية، واشتقاق حالات الاختبار، وفحص التتبع. ويعرض الجدول خصائص المتطلب الجيد ونتيجة فحصها آليًا على متطلبات المشروع.", en: "Validation checks that the specification really expresses what stakeholders need before anything is built on it, because the cost of fixing a requirements error multiplies the later it is found. The techniques are formal reviews, prototyping, test-case derivation and traceability checks. The table lists the qualities of a good requirement and the result of checking them automatically on this project's requirements." }),
      k.table({
        caption: { ar: "خصائص جودة المتطلبات ونتيجة الفحص", en: "Requirement quality attributes and check results" }, id: "c3-quality", cls: "small", widths: ["18%", "44%", "38%"],
        head: [{ ar: "الخاصية", en: "Attribute" }, { ar: "الفحص المطبق", en: "Check applied" }, { ar: "النتيجة", en: "Result" }],
        rows: [
          [{ ar: "غير غامض", en: "Unambiguous" }, { ar: "لا ألفاظ مبهمة مثل «سريع» أو «سهل» دون مقياس", en: "No vague words such as \"fast\" or \"easy\" without a measure" }, res(vague)],
          [{ ar: "قابل للتحقق", en: "Verifiable" }, { ar: "لكل متطلب غير وظيفي مقياس رقمي", en: "Every non-functional requirement has a numeric measure" }, res(unmeasured)],
          [{ ar: "قابل للاختبار", en: "Testable" }, { ar: "لكل متطلب حالة اختبار واحدة على الأقل", en: "Every requirement has at least one test case" }, res(noTest)],
          [{ ar: "قابل للتتبع", en: "Traceable" }, { ar: "لكل متطلب وظيفي مصدر وحالة استخدام", en: "Every functional requirement has a source and a use case" }, res(noTrace)],
          [{ ar: "متسق", en: "Consistent" }, { ar: "لا متطلبات مكررة بالنص نفسه", en: "No duplicated requirement text" }, res(dup)],
          [{ ar: "مرتب حسب الأهمية", en: "Ranked" }, { ar: "لكل متطلب وظيفي أولوية MoSCoW", en: "Every functional requirement has a MoSCoW priority" }, res(FR.filter((f) => !PRI[f.pri]))],
        ].map((r) => [t(r[0]), t(r[1]), r[2]]),
      }),
    );
    if (vague.length || unmeasured.length || noTest.length || noTrace.length) out.push(k.note({ ar: "تُعالج البنود غير المستوفاة قبل اعتماد خط الأساس: يُعاد صياغة المتطلب الغامض بمقياس، وتُضاف حالة اختبار لكل متطلب بلا اختبار، ويُستكمل مصدر كل متطلب وحالة استخدامه.", en: "Items not met are resolved before the baseline is approved: vague requirements are restated with a measure, a test case is added for every untested requirement, and each requirement's source and use case are completed." }));

    // ------------------------------------------------------------ management
    // the baseline exists only once the document is final; the change-control steps are a recommendation (no practice
    // in the model records a change board), and the traceability matrix is named only when it is in this document
    const trace = on("A-traceability");
    const allTestsPlanned = TESTS.length && TESTS.every(isPlanned);
    const design = [
      SCREENS.length && { ar: arN(SCREENS.length, "شاشة", "شاشات"), en: `${SCREENS.length} ${SCREENS.length === 1 ? "screen" : "screens"}` },
      API.length && { ar: arN(API.length, "نقطة واجهة", "نقاط واجهة", "نقطةَ واجهة"), en: `${API.length} ${API.length === 1 ? "endpoint" : "endpoints"}` },
    ].filter(Boolean);
    const chain = [
      { title: { ar: "المتطلبات", en: "Requirements" }, text: ar ? arN(FR.length + NFR.length, "متطلب", "متطلبات", "متطلبًا") : `${FR.length + NFR.length} requirements`, icon: "doc" },
      UC.length && { title: { ar: "حالات الاستخدام", en: "Use cases" }, text: ar ? arN(UC.length, "حالة", "حالات") : `${UC.length} use ${UC.length === 1 ? "case" : "cases"}`, icon: "users" },
      design.length && { title: SCREENS.length && API.length ? { ar: "الشاشات والواجهات البرمجية", en: "Screens and APIs" } : SCREENS.length ? { ar: "الشاشات", en: "Screens" } : { ar: "نقاط الواجهة البرمجية", en: "API endpoints" }, text: { ar: design.map((x) => x.ar).join("، "), en: design.map((x) => x.en).join(", ") }, icon: "layers" },
      TESTS.length && { title: { ar: "حالات الاختبار", en: "Test cases" }, text: ar ? `${arN(TESTS.length, "حالة", "حالات")}${allTestsPlanned ? " مخططة" : ""}` : `${TESTS.length} ${allTestsPlanned ? "planned " : ""}${TESTS.length === 1 ? "case" : "cases"}`, icon: "test" },
    ].filter(Boolean);
    const ver = k.config?.version ?? "1.0";
    out.push(
      k.section({ ar: "إدارة المتطلبات", en: "Requirements management" }),
      k.p({
        ar: `${t(theory({ ar: "تُبقي إدارة المتطلبات مجموعة المتطلبات المعتمدة (خط الأساس، Baseline) تحت ضبط التغيير: يُحلَّل أثر كل طلب تغيير، ويقرره مالك النطاق، ويُسجَّل في إصدار جديد من المواصفات.", en: "" }))} ${final ? `وتمثل متطلبات الإصدار ${L(ver)} من هذه الوثيقة خط الأساس.` : `والإصدار ${L(ver)} من هذه الوثيقة مسودة؛ وتصبح متطلباته خط الأساس عند إصدار الوثيقة نهائيةً.`} ${t(plan({ ar: `ويُوصى بألا يتغير خط الأساس إلا عبر طلب تغيير مكتوب يمر بتحليل الأثر${trace ? ` باستخدام مصفوفة التتبع${inChap("A-traceability")}` : ""} وبقرار من ${leadRole().ar}.`, en: "" }))}`,
        en: `${t(theory({ ar: "", en: "Requirements management keeps the approved set of requirements (the baseline) under change control: each change request is analysed for impact, decided by the owner of the scope, and recorded as a new version of the specification." }))} ${final ? `The requirements in version ${ver} of this document form the baseline.` : `Version ${ver} of this document is a draft; its requirements become the baseline when the document is issued as final.`} ${t(plan({ ar: "", en: `Recommended: change the baseline only through a written change request that passes an impact analysis${trace ? ` using the traceability matrix${inChap("A-traceability")}` : ""} and is decided by the ${lcFirst(leadRole().en)}.` }))}`,
      }),
      D.fig("c3-change", D.flow([
        { title: { ar: "طلب تغيير", en: "Change request" }, icon: "doc" },
        { title: { ar: "تحليل الأثر", en: "Impact analysis" }, text: trace ? { ar: "عبر مصفوفة التتبع", en: "via the traceability matrix" } : { ar: "على المتطلبات والتصميم والاختبار", en: "on requirements, design and tests" }, icon: "link" },
        { title: { ar: "القرار", en: "Decision" }, text: { ar: leadRole().ar, en: leadRole().en }, icon: "users" },
        { title: { ar: "تحديث خط الأساس", en: "Update the baseline" }, text: { ar: "إصدار جديد للوثيقة", en: "new document version" }, icon: "git" },
      ], { boxH: 64 }), { caption: { ar: "خطوات ضبط التغيير الموصى بها", en: "Recommended change-control steps" } }),
      chain.length > 1 ? D.fig("c3-trace", D.flow(chain, { boxH: 64 }), { caption: TESTS.length ? { ar: "سلسلة التتبع من المتطلب إلى الاختبار", en: "The traceability chain from requirement to test" } : { ar: "سلسلة التتبع من المتطلب إلى التصميم", en: "The traceability chain from requirement to design" } }) : "",
    );
    return out;
  },
};
