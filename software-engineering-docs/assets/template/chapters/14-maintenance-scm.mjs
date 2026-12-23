// Chapter 14 — Maintenance and software configuration management: maintenance types with examples drawn from the model,
// software evolution (Lehman's laws), legacy systems and re-engineering, SCM activities, configuration items, baselines,
// version control and branching, semantic versioning, change control, release management, the maintenance plan and SLA.
// Built from FR / NFR, PROJECT (stack, scopeOut, environments), API, TABLES, TESTS, ASSUMPTIONS.codeSample, N.vg, N.cpm.
// As built: version control, branching, review, build files, the example env file and backups come from PRACTICES (git,
// branching, codeReview, ci, docker, envExample, backups); when a practice is absent the same place gives the recommendation.
// For a real project: check the branching model and SLA times against how the team really works (values marked assumed).
import { makeDiag } from "../diag.mjs";
import { ACTIVITIES, API, ASSUMPTIONS as AS, FR, N, NFR, PROJECT as P, TABLES, TESTS } from "../data/model.mjs";
import { arN, asBuilt, chap, chaps, evidenceOf, has, lcFirst, leadRole, plan, T, theory } from "./_lib.mjs";

const STATUS = { done: { ar: "قائم", en: "In place", cls: "lo" }, plan: { ar: "موصى به", en: "Recommended", cls: "md" } };

export default {
  title: { ar: "الصيانة وإدارة الإعدادات", en: "Maintenance and Configuration Management" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const fr1 = FR.find((f) => f.pri === "M") ?? FR[0];
    const tech1 = (P.stack ?? [])[0];
    const future = (P.scopeOut ?? [])[0] ?? FR.find((f) => f.pri === "C");
    const CS = AS.codeSample, V = N?.vg;
    const api1 = API.find((a) => a.method === "GET") ?? API[0];
    const avail = (N?.availability ?? []).find((a) => a.target);
    const nT = Object.keys(TABLES).length, nE = (P.environments ?? []).filter((e) => !e.planned).length;
    const ev = (key) => { const e = evidenceOf(key); if (!e) return { ar: "", en: "" }; return { ar: /[\u0600-\u06FF]/.test(e.ar) ? e.ar : L(e.ar), en: e.en }; };
    const evp = (key) => { const e = ev(key); return { ar: e.ar ? ` (${e.ar})` : "", en: e.en ? ` (${e.en})` : "" }; };
    const pill = (st) => `<span class="pill ${STATUS[st].cls}">${t(STATUS[st])}</span>`;
    const srow = (on, cells) => (on ? [...cells, pill("done")] : [...cells.map((c) => plan(t(c))), pill("plan")]);
    // where text configuration items are kept: the repository when there is one, otherwise the project folder (plan)
    const repo = has("git") ? { ar: "مستودع الشيفرة", en: "Code repository" } : plan({ ar: "مجلد المشروع؛ ويُوصى بوضعه في مستودع Git", en: "Project folder; a Git repository is recommended" });
    const agile = ["scrum", "kanban", "hybrid", "incremental"].includes(P.process?.model);
    const lead = leadRole();
    const hasPlan = !!N?.cpm; // baselines get an activity and a planned date only when the document has a schedule
    // a baseline closes at the end of the first activity whose name matches; "—" if the plan has none
    const endOf = (re) => { const a = ACTIVITIES.find((x) => re.test(x.en)); const r = a && (N?.cpm?.rows ?? []).find((x) => x.id === a.id); return r ? { id: a.id, end: r.end } : null; };
    const base = [
      [{ ar: "خط الأساس الوظيفي", en: "Functional baseline" }, { ar: "مواصفات المتطلبات المعتمدة", en: "Approved requirements specification" }, endOf(/requirement|srs|analysis/i)],
      [{ ar: "خط الأساس المخصص (التصميم)", en: "Allocated (design) baseline" }, { ar: "المعمارية وتصميم البيانات والواجهات", en: "Architecture, data and interface design" }, endOf(/design|architecture/i)],
      [{ ar: "خط أساس المنتج", en: "Product baseline" }, { ar: "الشيفرة المختبرة والنسخة القابلة للنشر", en: "Tested code and the deployable build" }, endOf(/test|integration|qa/i)],
      [{ ar: "خط الأساس التشغيلي", en: "Operational baseline" }, { ar: "النسخة المنشورة مع إعداداتها ووثائقها", en: "The deployed release with its configuration and documents" }, endOf(/deploy|release|handover|launch/i)],
    ];

    return [
      k.p({
        ar: "لا تنتهي حياة النظام عند إطلاقه؛ فمعظم عمره يقضيه في التشغيل والتغيير. يحدد هذا الفصل كيف يُصان النظام ويتطور، وكيف تُدار عناصره ونسخه وتغييراته بحيث يبقى كل إصدار معروف المحتوى وقابلًا للاستعادة.",
        en: "A system's life does not end at launch; most of it is spent in operation and change. This chapter sets out how the system is maintained and evolves, and how its items, versions and changes are managed so that every release has known contents and can be rebuilt.",
      }),

      // ======================================================= fundamentals
      k.section({ ar: "أساسيات صيانة البرمجيات", en: "Software maintenance fundamentals" }),
      k.p({
        ar: "صيانة البرمجيات هي تعديل المنتج بعد تسليمه لتصحيح العيوب أو تحسين الأداء والخصائص أو تكييفه مع بيئة متغيرة. وكثيرًا ما تكون أكبر بند في تكلفة دورة حياة النظام، لذلك يُصمَّم النظام منذ البداية ليكون قابلًا للفهم والتعديل والاختبار.",
        en: "Software maintenance is changing the product after delivery to correct faults, improve performance or other attributes, or adapt it to a changed environment. It is often the largest cost in a system's life cycle, so the system is designed from the start to be easy to understand, change and test.",
      }),
      D.fig("c14-cycle", D.flow([
        { icon: "doc", title: { ar: "طلب التغيير", en: "Change request" } },
        { icon: "search", title: { ar: "التحليل", en: "Analysis" }, text: { ar: "تصنيف وأولوية", en: "classify, prioritise" } },
        { icon: "target", title: { ar: "تحليل الأثر", en: "Impact analysis" }, text: { ar: "العناصر المتأثرة", en: "items affected" } },
        { icon: "code", title: { ar: "التنفيذ", en: "Implementation" } },
        { icon: "test", title: { ar: "الاختبار والانحدار", en: "Test and regression" } },
        { icon: "rocket", title: { ar: "الإصدار", en: "Release" } },
      ], { perRow: 6, boxH: 66, loop: true, loopLabel: { ar: "طلب جديد", en: "next request" }, fs: 11.5 }), { caption: { ar: "دورة الصيانة", en: "The maintenance cycle" } }),

      k.section({ ar: "أنواع الصيانة", en: "Types of maintenance" }),
      k.table({
        caption: { ar: "أنواع الصيانة مع أمثلة من النظام", en: "Types of maintenance with examples from the system" }, id: "c14-types", cls: "small", widths: ["18%", "38%", "44%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "التعريف", en: "Definition" }, { ar: "مثال في هذا النظام", en: "Example in this system" }],
        rows: [
          [{ ar: "تصحيحية (Corrective)", en: "Corrective" }, { ar: "إصلاح عيب اكتُشف بعد الإطلاق.", en: "Fixing a defect found after release." }, { ar: `إصلاح خلل في «${t(T(fr1))}» ${L(`(${fr1.id})`)} أبلغ عنه مستخدم.`, en: `Fixing a fault a user reported in "${t(T(fr1))}" (${fr1.id}).` }],
          [{ ar: "تكيفية (Adaptive)", en: "Adaptive" }, { ar: "تعديل النظام ليعمل في بيئة تغيّرت: نظام تشغيل أو منصة أو قانون أو خدمة خارجية.", en: "Changing the system to work in a changed environment: platform, operating system, regulation or external service." }, tech1 ? { ar: `الترقية إلى إصدار رئيسي جديد من ${L(tech1.tech)} بعد انتهاء دعم الإصدار الحالي.`, en: `Upgrading to a new major version of ${tech1.tech} when the current one reaches end of support.` } : { ar: "تحديث منصة التشغيل.", en: "Updating the platform." }],
          [{ ar: "تحسينية (Perfective)", en: "Perfective" }, { ar: "إضافة خصائص أو تحسين الأداء وسهولة الاستخدام بناءً على طلب المستخدمين.", en: "Adding features or improving performance and usability at users' request." }, future ? { ar: `إضافة «${t(T(future))}» المؤجلة خارج نطاق هذا الإصدار.`, en: `Adding "${t(T(future))}", deferred out of this release's scope.` } : { ar: "تحسين زمن الاستجابة.", en: "Improving response time." }],
          [{ ar: "وقائية (Preventive)", en: "Preventive" }, { ar: "إعادة هيكلة الشيفرة وتحديث الوثائق لتقليل الأعطال المستقبلية وتسهيل التعديل.", en: "Refactoring code and updating documents to prevent future faults and ease change." }, CS?.name ? { ar: `تبسيط الدالة ${L(`${CS.name}()`)}${V?.VGd ? ` (تعقيدها الدوري ${L(`${V.VGd}`)})` : ""} وإضافة اختبارات لها قبل أي تعديل كبير.`, en: `Simplifying ${CS.name}()${V?.VGd ? ` (cyclomatic complexity ${V.VGd})` : ""} and adding tests before any large change.` } : { ar: "تحديث الاعتماديات وإزالة الشيفرة غير المستخدمة.", en: "Updating dependencies and removing dead code." }],
        ],
      }),
      k.p({
        ar: "تشير الدراسات الكلاسيكية لتوزيع جهد الصيانة، مثل دراسة لينتز وسوانسون (1980)، إلى أن الصيانة التحسينية تستهلك النصيب الأكبر من الجهد، تليها التكيفية ثم التصحيحية، ويبقى نصيب الوقائية صغيرًا. والمعنى العملي أن معظم «الصيانة» تطوير لخصائص جديدة، وأن إصلاح العيوب جزء أصغر مما يُتوقع عادة.",
        en: "Classic studies of how maintenance effort is spent, such as Lientz and Swanson (1980), found that perfective maintenance takes the largest share, followed by adaptive and then corrective, with preventive work a small remainder. In practice most \"maintenance\" is new development, and fixing defects is a smaller part than is usually assumed.",
      }),
      D.fig("c14-split", D.tiles([
        { value: "≈ 50%", label: { ar: "تحسينية", en: "perfective" } },
        { value: "≈ 25%", label: { ar: "تكيفية", en: "adaptive" } },
        { value: "≈ 21%", label: { ar: "تصحيحية", en: "corrective" } },
        { value: "≈ 4%", label: { ar: "وقائية وأخرى", en: "preventive and other" } },
      ]), { caption: { ar: "التوزيع التقريبي لجهد الصيانة وفق لينتز وسوانسون (1980)", en: "Approximate split of maintenance effort after Lientz and Swanson (1980)" } }),

      // ======================================================= evolution
      k.section({ ar: "تطور البرمجيات", en: "Software evolution" }),
      k.p({
        ar: "صاغ ليمان (Lehman) قوانين تصف تطور الأنظمة التي تعمل في العالم الحقيقي (أنظمة النوع E): فهي تتغير باستمرار، ويزداد تعقيدها ما لم يُبذل جهد لتقليله. ويوضح الجدول ما يعنيه كل قانون لهذا النظام.",
        en: "Lehman's laws describe how systems that operate in the real world (E-type systems) evolve: they must keep changing, and their complexity grows unless work is done to reduce it. The table shows what each law means for this system.",
      }),
      k.table({
        caption: { ar: "قوانين ليمان لتطور البرمجيات", en: "Lehman's laws of software evolution" }, id: "c14-lehman", cls: "small", widths: ["26%", "40%", "34%"],
        head: [{ ar: "القانون", en: "Law" }, { ar: "المضمون", en: "Statement" }, { ar: "ما يعنيه للنظام", en: "What it means here" }],
        rows: [
          [{ ar: "التغير المستمر", en: "Continuing change" }, { ar: "النظام إما أن يتغير أو تقل فائدته تدريجيًا.", en: "A system must change or become progressively less useful." }, { ar: "تُخطط إصدارات دورية للتحسينات.", en: "Regular releases are planned for improvements." }],
          [{ ar: "تزايد التعقيد", en: "Increasing complexity" }, { ar: "يزداد التعقيد مع كل تغيير ما لم يُعالج.", en: "Complexity grows with each change unless work is done to reduce it." }, { ar: "ينبغي تخصيص جزء من كل إصدار لإعادة الهيكلة.", en: "Part of each release should be reserved for refactoring." }],
          [{ ar: "التنظيم الذاتي", en: "Self-regulation" }, { ar: "تتبع مقاييس التطور أنماطًا شبه ثابتة.", en: "Evolution measures follow near-regular trends." }, { ar: "ينبغي الاستفادة من سرعة الإصدارات السابقة في التقدير.", en: "Past release velocity should inform estimates." }],
          [{ ar: "ثبات المعدل التنظيمي", en: "Conservation of organisational stability" }, { ar: "يبقى معدل العمل الفعلي ثابتًا تقريبًا مهما زادت الموارد.", en: "The effective work rate stays roughly constant whatever the resources." }, { ar: "زيادة الفريق لا تسرّع التسليم تلقائيًا.", en: "Adding people does not automatically speed delivery." }],
          [{ ar: "ثبات الألفة", en: "Conservation of familiarity" }, { ar: "يبقى حجم التغيير في كل إصدار ثابتًا تقريبًا.", en: "The amount of change per release stays roughly constant." }, { ar: "إصدارات صغيرة متقاربة بدل إصدار ضخم.", en: "Small, frequent releases rather than one big one." }],
          [{ ar: "النمو المستمر", en: "Continuing growth" }, { ar: "تزداد الوظائف باستمرار لإرضاء المستخدمين.", en: "Functionality keeps growing to satisfy users." }, { ar: `ينمو النظام من ${arN(FR.length, "متطلب", "متطلبات", "متطلبًا")} في هذا الإصدار.`, en: `The system grows from the ${FR.length} requirements of this release.` }],
          [{ ar: "تراجع الجودة", en: "Declining quality" }, { ar: "تتراجع الجودة ما لم يُحافظ عليها ويُكيَّف النظام.", en: "Quality declines unless the system is maintained and adapted." }, has("autoTests") && has("monitoring") ? { ar: "اختبارات الانحدار الآلية والمراقبة تحميان الجودة.", en: "Automated regression tests and monitoring protect quality." } : plan({ ar: `يُوصى ب${[!has("autoTests") && "اختبارات انحدار آلية", !has("monitoring") && "مراقبة للإنتاج"].filter(Boolean).join(" و")} لحماية الجودة.`, en: `Recommended: ${[!has("autoTests") && "automated regression tests", !has("monitoring") && "production monitoring"].filter(Boolean).join(" and ")} to protect quality.` })],
          [{ ar: "نظام التغذية الراجعة", en: "Feedback system" }, { ar: "التطور عملية متعددة الحلقات تحكمها التغذية الراجعة.", en: "Evolution is a multi-loop feedback process." }, { ar: "ينبغي أن تُجمع ملاحظات المستخدمين وتُراجع في كل دورة إصدار.", en: "User feedback should be collected and reviewed in every release cycle." }],
        ],
      }),

      // ======================================================= legacy and re-engineering
      k.section({ ar: "الأنظمة القديمة والهندسة العكسية وإعادة الهندسة", en: "Legacy systems, reverse engineering and re-engineering" }),
      k.p({
        ar: "النظام القديم (Legacy) نظام ما زال يؤدي عملًا مهمًا لكن صيانته صعبة ومكلفة بسبب تقنيته القديمة أو ضعف توثيقه. والهندسة العكسية تحليل النظام لاستخراج تصميمه ومواصفاته دون تغييره، أما إعادة الهندسة فهي إعادة بنائه بصورة أفضل مع الحفاظ على وظائفه.",
        en: "A legacy system still does important work but is hard and costly to maintain because of old technology or poor documentation. Reverse engineering analyses a system to recover its design and specification without changing it; re-engineering rebuilds it in a better form while keeping its function.",
      }),
      D.fig("c14-reeng", D.flow([
        { icon: "eye", title: { ar: "الهندسة العكسية", en: "Reverse engineering" }, text: { ar: "استخراج التصميم من الشيفرة", en: "recover design from code" } },
        { icon: "doc", title: { ar: "إعادة التوثيق", en: "Redocumentation" } },
        { icon: "wrench", title: { ar: "إعادة الهيكلة", en: "Restructuring" }, text: { ar: "تحسين البنية دون تغيير السلوك", en: "better structure, same behaviour" } },
        { icon: "db", title: { ar: "إعادة هندسة البيانات", en: "Data re-engineering" } },
        { icon: "rocket", title: { ar: "الهندسة الأمامية", en: "Forward engineering" }, text: { ar: "بناء النسخة الجديدة", en: "build the new version" } },
      ], { boxH: 72 }), { caption: { ar: "مراحل إعادة الهندسة", en: "Re-engineering stages" } }),
      k.p({
        ar: `ولا يُعد هذا النظام قديمًا عند إطلاقه، لكن هذه الوثيقة نفسها ونموذج بياناته (${[nT && arN(nT, "جدول", "جداول", "جدولًا"), API.length && `${arN(API.length, "نقطة", "نقاط")} في الواجهة البرمجية`].filter(Boolean).join(" و") || "المتطلبات والتصميم"}) هي ما يمنع تحوله إلى نظام قديم صعب الفهم؛ فتحديثها مع كل تغيير جزء من الصيانة الوقائية.`,
        en: `This system is not legacy at launch, but this document and its data model (${[nT && `${nT} table${nT === 1 ? "" : "s"}`, API.length && `${API.length} API endpoint${API.length === 1 ? "" : "s"}`].filter(Boolean).join(" and ") || "requirements and design"}) are what keep it from becoming a hard-to-understand legacy system; keeping them current with each change is part of preventive maintenance.`,
      }),

      // ======================================================= SCM
      k.section({ ar: "إدارة إعدادات البرمجيات", en: "Software configuration management" }),
      k.p({
        ar: "إدارة إعدادات البرمجيات (SCM) هي ضبط تطور النظام: تحديد عناصره، والتحكم في نسخها وتغييراتها، وتسجيل حالتها، والتحقق من أن كل إصدار يطابق ما وُثّق له.",
        en: "Software configuration management (SCM) controls how the system evolves: it identifies its items, controls their versions and changes, records their status, and checks that each release matches what was documented.",
      }),
      D.fig("c14-scm", D.mind({
        center: { ar: "إدارة الإعدادات", en: "SCM" }, icon: "git", fs: 11, bw: 280,
        branches: [
          { title: { ar: "تحديد الإعدادات", en: "Identification" }, items: [{ ar: "عناصر الإعدادات وتسميتها", en: "configuration items and naming" }, { ar: "خطوط الأساس", en: "baselines" }] },
          { title: { ar: "التحكم في الإصدارات", en: "Version control" }, items: [{ ar: "المستودع والفروع", en: "repository and branches" }, { ar: "الوسوم", en: "tags" }] },
          { title: { ar: "التحكم في التغيير", en: "Change control" }, items: [{ ar: "طلبات التغيير", en: "change requests" }, { ar: "قرار الاعتماد", en: "approval decision" }] },
          { title: { ar: "حصر الحالة", en: "Status accounting" }, items: [{ ar: "سجل التغييرات", en: "change log" }, { ar: "ملاحظات الإصدار", en: "release notes" }] },
          { title: { ar: "تدقيق الإعدادات", en: "Configuration audit" }, items: [{ ar: "تدقيق وظيفي", en: "functional audit" }, { ar: "تدقيق مادي", en: "physical audit" }] },
        ],
      }), { caption: { ar: "أنشطة إدارة الإعدادات", en: "SCM activities" } }),

      k.sub({ ar: "عناصر الإعدادات", en: "Configuration items" }),
      k.table({
        caption: { ar: "عناصر الإعدادات الخاضعة للتحكم", en: "Controlled configuration items" }, id: "c14-ci", cls: "small", widths: ["10%", "34%", "30%", "26%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "العنصر", en: "Item" }, { ar: "المحتوى", en: "Content" }, { ar: "مكان الحفظ", en: "Where kept" }],
        rows: [
          [{ ar: "وثيقة هندسة البرمجيات", en: "Software engineering document" }, (() => {
            // what this document holds besides the requirements, from the chapters it contains
            const parts = [[["04-analysis-models"], { ar: "نماذج التحليل", en: "analysis models" }], [["05-architecture-design", "06-data-design", "07-interface-design"], { ar: "التصميم", en: "design" }],
              [["02-process-model", "08-estimation", "09-planning-scheduling", "10-risk-control"], { ar: "الخطة", en: "plan" }], [["11-quality", "12-testing"], { ar: "خطة الاختبار", en: "test plan" }]]
              .filter(([stems]) => stems.some((x) => chap(k, x))).map(([, n]) => n);
            const req = { ar: `${arN(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا")} و${arN(NFR.length, "متطلب غير وظيفي", "متطلبات غير وظيفية", "متطلبًا غير وظيفي")}`, en: `${FR.length} functional and ${NFR.length} non-functional requirements` };
            return { ar: [req.ar, ...parts.map((x) => x.ar)].join("، "), en: [req.en, ...parts.map((x) => x.en)].join(", ") };
          })(), { ar: "مع الوثائق، بإصدار مرقّم", en: "With the documents, versioned" }],
          [{ ar: "الشيفرة المصدرية وملفات الاعتماديات", en: "Source code and dependency manifests" }, (P.stack ?? []).length ? { ar: `بتقنيات ${(P.stack ?? []).map((s) => L(s.tech)).join("، ")}`, en: `In ${(P.stack ?? []).map((s) => s.tech).join(", ")}` } : { ar: "شيفرة النظام كاملة", en: "The whole system's code" }, repo],
          nT ? [{ ar: "مخطط قاعدة البيانات وملفات الترحيل", en: "Database schema and migrations" }, { ar: arN(nT, "جدول", "جداول", "جدولًا"), en: `${nT} table${nT === 1 ? "" : "s"}` }, repo] : null,
          API.length ? [{ ar: "عقد الواجهة البرمجية", en: "API contract" }, { ar: arN(API.length, "نقطة", "نقاط"), en: `${API.length} endpoint${API.length === 1 ? "" : "s"}` }, repo] : null,
          TESTS.length ? [{ ar: "حالات الاختبار والبيانات", en: "Test cases and data" }, { ar: arN(TESTS.length, "حالة", "حالات"), en: `${TESTS.length} case${TESTS.length === 1 ? "" : "s"}` }, repo] : null,
          [{ ar: "ملفات البناء والنشر", en: "Build and deployment files" }, has("docker") || has("ci") ? { ar: `الملفات: ${[ev("docker").ar, ev("ci").ar].filter(Boolean).join("، ") || "تعريف البناء والنشر"}`, en: [ev("docker").en, ev("ci").en].filter(Boolean).join("; ") || "Build and deployment definitions" } : plan({ ar: "يُوصى بتعريف البناء والنشر في ملفات (مثل ملف حاوية)", en: "Recommended: build and deployment defined in files (such as a container file)" }), repo],
          [{ ar: "إعدادات البيئات", en: "Environment configuration" }, nE ? { ar: `${arN(nE, "بيئة", "بيئات")}، دون قيم الأسرار`, en: `${nE} environment${nE === 1 ? "" : "s"}, without secret values` } : { ar: "إعدادات كل بيئة، دون قيم الأسرار", en: "Settings of each environment, without secret values" }, has("envExample") ? { ar: `ملف المثال${evp("envExample").ar}؛ والأسرار خارج الشيفرة`, en: `Example file${evp("envExample").en}; secrets kept outside the code` } : plan({ ar: `يُوصى بملف مثال (${L(".env.example")})، والأسرار خارج الشيفرة`, en: "Recommended: an example file (.env.example), with secrets kept outside the code" })],
        ].filter(Boolean).map((r, i) => [L(`CI-${String(i + 1).padStart(2, "0")}`), ...r]),
      }),

      k.sub({ ar: "خطوط الأساس", en: "Baselines" }),
      k.p({
        ar: "خط الأساس (Baseline) مجموعة عناصر إعدادات راجعتها الجهة المعنية واعتمدتها في لحظة محددة، ولا تتغير بعد ذلك إلا عبر إجراء التحكم في التغيير.",
        en: "A baseline is a set of configuration items reviewed and approved at a point in time; after that it changes only through the change-control procedure.",
      }),
      k.table({
        caption: { ar: "خطوط الأساس في المشروع", en: "Project baselines" }, id: "c14-baselines", cls: "small", widths: hasPlan ? ["28%", "40%", "16%", "16%"] : ["34%", "66%"],
        head: [{ ar: "خط الأساس", en: "Baseline" }, { ar: "المحتوى", en: "Content" }, ...(hasPlan ? [{ ar: "بعد النشاط", en: "After activity" }, { ar: "التاريخ المخطط", en: "Planned date" }] : [])],
        rows: base.map(([n, c, at]) => [t(n), t(c), ...(hasPlan ? [at ? L(at.id) : "—", at ? L(at.end) : "—"] : [])]),
      }),

      // ======================================================= version control
      k.section({ ar: "التحكم في الإصدارات", en: "Version control" }),
      k.p([
        asBuilt("git", { ar: `تُحفظ عناصر الإعدادات النصية تحت التحكم في الإصدارات${evp("git").ar}.`, en: `The text configuration items are under version control${evp("git").en}.` },
          { ar: "لم يوضع المشروع تحت التحكم في الإصدارات بعد؛ ويُوصى بوضع كل عناصر الإعدادات النصية في مستودع Git من التغيير القادم.", en: "The project is not under version control yet. Recommended: put every text configuration item in a Git repository from the next change on." }),
        asBuilt("branching", { ar: `ويعتمد الفريق نموذج التفرع التالي${evp("branching").ar}.`, en: `The team uses the branching model below${evp("branching").en}.` },
          { ar: "ويُوصى بنموذج تفرع بسيط: فرع رئيسي مستقر دائمًا وقابل للنشر، وفروع قصيرة العمر لكل خاصية أو إصلاح تُدمج عبر طلب دمج، وفرع إصلاح عاجل يخرج من آخر وسم إصدار.", en: "Recommended: a simple branching model with a main branch that is always stable and deployable, short-lived branches for each feature or fix merged through a pull request, and hotfix branches cut from the latest release tag." }),
        asBuilt("codeReview", { ar: `ويُراجَع كل تغيير قبل دمجه${evp("codeReview").ar}.`, en: `Every change is reviewed before it is merged${evp("codeReview").en}.` },
          { ar: "ويُوصى بأن يراجع عضو آخر كل تغيير قبل دمجه.", en: "Recommended: a second team member reviews every change before it is merged." }),
        asBuilt("ci", { ar: `ولا يُدمج تغيير إلا بعد نجاح خط التكامل المستمر${evp("ci").ar}.`, en: `A change is merged only once the CI pipeline passes${evp("ci").en}.` },
          { ar: "ويُوصى بألا يُدمج تغيير إلا بعد نجاح خط تكامل مستمر يبني الشيفرة ويختبرها.", en: "Recommended: merge a change only once a CI pipeline has built and tested it." }),
      ].map(t).join(" ")),
      D.fig("c14-git", D.graph({
        w: 800, h: 200,
        nodes: [
          { id: "m1", x: 30, y: 84, w: 26, h: 26, shape: "circle", color: "brand" },
          { id: "m2", x: 250, y: 84, w: 26, h: 26, shape: "circle", color: "brand" },
          { id: "m3", x: 470, y: 84, w: 26, h: 26, shape: "circle", color: "brand" },
          { id: "m4", x: 690, y: 84, w: 26, h: 26, shape: "circle", color: "brand" },
          { id: "f1", x: 110, y: 20, w: 26, h: 26, shape: "circle", color: "mint" },
          { id: "f2", x: 180, y: 20, w: 26, h: 26, shape: "circle", color: "mint" },
          { id: "f3", x: 330, y: 20, w: 26, h: 26, shape: "circle", color: "mint" },
          { id: "f4", x: 400, y: 20, w: 26, h: 26, shape: "circle", color: "mint" },
          { id: "h1", x: 580, y: 150, w: 26, h: 26, shape: "circle", color: "rose" },
          { id: "lm", x: 740, y: 80, w: 56, h: 34, shape: "plain", title: "main" },
          { id: "lf", x: 440, y: 16, w: 130, h: 34, shape: "plain", title: "feature/*" },
          { id: "lh", x: 616, y: 146, w: 120, h: 34, shape: "plain", title: "hotfix/*" },
          { id: "t1", x: 446, y: 116, w: 74, h: 24, shape: "plain", title: "v1.0.0", fs: 11 },
          { id: "t2", x: 666, y: 116, w: 74, h: 24, shape: "plain", title: "v1.0.1", fs: 11 },
        ],
        edges: [
          { from: "m1", to: "m2" }, { from: "m2", to: "m3" }, { from: "m3", to: "m4" },
          { from: "m1", to: "f1" }, { from: "f1", to: "f2" }, { from: "f2", to: "m2", label: { ar: "طلب دمج", en: "pull request" } },
          { from: "m2", to: "f3" }, { from: "f3", to: "f4" }, { from: "f4", to: "m3" },
          { from: "m3", to: "h1" }, { from: "h1", to: "m4", label: { ar: "إصلاح عاجل", en: "hotfix" } },
        ],
      }), { caption: has("branching") ? { ar: "نموذج التفرع", en: "Branching model" } : { ar: "نموذج التفرع الموصى به", en: "Recommended branching model" } }),
      k.table({
        caption: { ar: "قواعد التحكم في الإصدارات", en: "Version-control rules" }, id: "c14-git-rules", cls: "small", widths: ["24%", "60%", "16%"],
        head: [{ ar: "القاعدة", en: "Rule" }, { ar: "التفاصيل", en: "Detail" }, { ar: "الحالة", en: "Status" }],
        rows: [
          srow(has("branching") && has("codeReview"), [{ ar: "حماية الفرع الرئيسي", en: "Protected main branch" }, has("branching") && has("codeReview")
            ? { ar: `لا دفع مباشر؛ الدمج عبر طلب دمج بعد المراجعة${evp("codeReview").ar}${has("ci") ? " ونجاح الخط" : ""}.`, en: `No direct pushes; merge through a pull request after review${evp("codeReview").en}${has("ci") ? " and a green pipeline" : ""}.` }
            : { ar: "لا دفع مباشر؛ الدمج فقط عبر طلب دمج بمراجعة واحدة على الأقل ونجاح الخط.", en: "No direct pushes; merge only through a pull request with at least one review and a green pipeline." }]),
          srow(false, [{ ar: "رسائل الإيداع", en: "Commit messages" }, { ar: `جملة تصف التغيير مع رقم المتطلب أو العيب، مثل ${L(`"${fr1.id}: …"`)}.`, en: `A sentence describing the change with the requirement or defect id, e.g. "${fr1.id}: …".` }]),
          srow(false, [{ ar: "الوسوم", en: "Tags" }, { ar: "وسم كل إصدار منشور برقم إصداره، وعدم تعديل الوسم بعد إنشائه.", en: "Every deployed release tagged with its version; a tag never moved." }]),
          srow(false, [{ ar: "ما لا يدخل المستودع", en: "Never committed" }, { ar: "الأسرار، وملفات البناء الناتجة، وبيانات المستخدمين.", en: "Secrets, build output and user data." }]),
        ],
      }),
      k.sub({ ar: "الترقيم الدلالي للإصدارات", en: "Semantic versioning" }),
      k.p({
        ar: `تُرقَّم الإصدارات بالصيغة ${L("MAJOR.MINOR.PATCH")}: يزيد الرقم الرئيسي عند تغيير يكسر التوافق، والفرعي عند إضافة وظيفة متوافقة، ورقم الإصلاح عند تصحيح عيب دون تغيير الوظائف.`,
        en: "Releases are numbered MAJOR.MINOR.PATCH: MAJOR rises for a change that breaks compatibility, MINOR for a compatible new feature, PATCH for a bug fix with no functional change.",
      }),
      k.table({
        caption: { ar: "أمثلة الترقيم الدلالي", en: "Semantic versioning examples" }, id: "c14-semver", cls: "small", widths: ["56%", "22%", "22%"],
        head: [{ ar: "التغيير", en: "Change" }, { ar: "من", en: "From" }, { ar: "إلى", en: "To" }],
        rows: [
          [{ ar: `إصلاح عيب في ${L(fr1.id)}`, en: `Fixing a defect in ${fr1.id}` }, L("1.0.0"), L("1.0.1")],
          [future ? { ar: `إضافة «${t(T(future))}»`, en: `Adding "${t(T(future))}"` } : { ar: "إضافة وظيفة متوافقة", en: "Adding a compatible feature" }, L("1.0.1"), L("1.1.0")],
          [api1 ? { ar: `تغيير شكل استجابة ${L(`${api1.method} ${api1.path}`)} بشكل يكسر العملاء الحاليين`, en: `Changing the response of ${api1.method} ${api1.path} in a way that breaks current clients` } : { ar: "تغيير يكسر التوافق", en: "A breaking change" }, L("1.1.0"), L("2.0.0")],
        ],
      }),

      // ======================================================= change control
      k.section({ ar: "إدارة التغيير", en: "Change management" }),
      theory(k.p({
        ar: "في إجراء التحكم في التغيير يمر كل تغيير على عنصر في خط أساس معتمد بطلب موثق، حتى لا تُدخل تعديلات غير مدروسة الأثر أو غير موثقة. وتقرر لجنة التحكم في التغيير (CCB)، أو المسؤول المفوَّض في الفرق الصغيرة، قبول الطلب أو رفضه أو تأجيله بعد تحليل أثره على النطاق والجدول والتكلفة والمخاطر.",
        en: "In change control, every change to an item in an approved baseline goes through a recorded request, so that no change with an unassessed impact or no record gets in. A change control board (CCB), or in a small team a delegated person, accepts, rejects or defers each request after analysing its effect on scope, schedule, cost and risk.",
      })),
      k.p(plan({
        ar: `ويُوصى في هذا المشروع بأن يتولى ${lead.ar} قرار الاعتماد، وبأن يُسجَّل كل طلب بالحقول المبينة أدناه.`,
        en: `Recommended for this project: the ${lcFirst(lead.en)} takes the approval decision, and every request is recorded with the fields below.`,
      })),
      D.fig("c14-change", D.graph({
        w: 800, h: 210, mirror: true,
        nodes: [
          { id: "rq", x: 10, y: 20, w: 130, h: 52, title: { ar: "طلب تغيير", en: "Change request" }, icon: "doc", color: "sky" },
          { id: "an", x: 175, y: 20, w: 130, h: 52, title: { ar: "تحليل الأثر", en: "Impact analysis" }, icon: "search", color: "brand" },
          { id: "cb", x: 340, y: 10, w: 120, h: 72, shape: "diamond", title: { ar: "قرار الاعتماد", en: "Approval decision" }, color: "sand" },
          { id: "im", x: 500, y: 20, w: 130, h: 52, title: { ar: "التنفيذ والاختبار", en: "Implement and test" }, icon: "code", color: "mint" },
          { id: "bl", x: 660, y: 20, w: 130, h: 52, title: { ar: "تحديث خط الأساس", en: "Update baseline" }, icon: "tag", color: "mint" },
          { id: "rj", x: 330, y: 140, w: 140, h: 50, title: { ar: "رفض أو تأجيل", en: "Reject or defer" }, color: "rose" },
          { id: "nt", x: 660, y: 140, w: 130, h: 50, title: { ar: "إبلاغ المعنيين", en: "Notify stakeholders" }, icon: "mail", color: "grey" },
        ],
        edges: [{ from: "rq", to: "an" }, { from: "an", to: "cb" }, { from: "cb", to: "im", label: { ar: "قبول", en: "approve" } }, { from: "cb", to: "rj", label: { ar: "رفض", en: "reject" } },
          { from: "im", to: "bl" }, { from: "bl", to: "nt" }, { from: "rj", to: "nt" }],
      }), { caption: { ar: "إجراء التحكم في التغيير", en: "Change-control procedure" } }),
      k.fields([
        [{ ar: "رقم الطلب", en: "Request number" }, true, { ar: `بالصيغة ${L("CR-nnn")}.`, en: "In the form CR-nnn." }],
        [{ ar: "مقدم الطلب والتاريخ", en: "Requested by and date" }, true, { ar: "الشخص أو الجهة وتاريخ التقديم.", en: "Person or party and date submitted." }],
        [{ ar: "الوصف والسبب", en: "Description and reason" }, true, { ar: "ما المطلوب تغييره ولماذا.", en: "What should change and why." }],
        [{ ar: "العناصر المتأثرة", en: "Items affected" }, true, { ar: `المتطلبات وعناصر الإعدادات ذات الصلة، مثل ${L(`${fr1.id}, CI-03`)}.`, en: `Related requirements and configuration items, e.g. ${fr1.id}, CI-03.` }],
        [{ ar: "تقدير الأثر", en: "Impact estimate" }, true, { ar: "الجهد والجدول والتكلفة والمخاطر.", en: "Effort, schedule, cost and risk." }],
        [{ ar: "الأولوية", en: "Priority" }, true, { ar: "عاجلة، عالية، عادية، منخفضة.", en: "Urgent, high, normal, low." }],
        [{ ar: "قرار الاعتماد", en: "Approval decision" }, true, { ar: "قبول أو رفض أو تأجيل، مع التاريخ والسبب.", en: "Approve, reject or defer, with date and reason." }],
        [{ ar: "الإصدار المستهدف", en: "Target release" }, false, { ar: "رقم الإصدار الذي سيتضمن التغيير.", en: "The release that will carry the change." }],
      ], { caption: { ar: "حقول نموذج طلب التغيير", en: "Change request form fields" } }),

      // ======================================================= release management
      k.section({ ar: "إدارة الإصدارات", en: "Release management" }),
      k.table({
        caption: { ar: "أنواع الإصدارات", en: "Release types" }, id: "c14-releases", cls: "small", widths: ["22%", "42%", "36%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "المحتوى", en: "Content" }, { ar: "الوتيرة", en: "Cadence" }],
        rows: [
          [{ ar: "إصدار رئيسي", en: "Major release" }, { ar: "تغييرات كبيرة قد تكسر التوافق، مع خطة ترحيل.", en: "Large changes that may break compatibility, with a migration plan." }, { ar: "عند الحاجة، بعد الاعتماد", en: "As needed, after approval" }],
          [{ ar: "إصدار فرعي", en: "Minor release" }, { ar: "خصائص وتحسينات متوافقة.", en: "Compatible features and improvements." }, agile && P.process?.sprintWeeks ? { ar: `نهاية كل دورة تطوير (${arN(P.process.sprintWeeks, "أسبوع", "أسابيع")})`, en: `End of each sprint (${P.process.sprintWeeks} week${P.process.sprintWeeks === 1 ? "" : "s"})` } : plan({ ar: "دورية، بوتيرة يتفق عليها الفريق", en: "Regular, at a cadence the team agrees" })],
          [{ ar: "إصدار إصلاح", en: "Patch release" }, { ar: "إصلاح عيوب دون تغيير الوظائف.", en: "Defect fixes with no functional change." }, { ar: "عند الحاجة", en: "As needed" }],
          [{ ar: "إصلاح عاجل", en: "Hotfix" }, { ar: "إصلاح عيب حرج في الإنتاج.", en: "Fix for a critical production defect." }, has("branching") ? { ar: "فورًا، ثم يُدمج في الفرع الرئيسي", en: "Immediately, then merged into main" } : { ar: "فورًا، ثم يُضم إلى الإصدار المنتظم التالي", en: "Immediately, then carried into the next regular release" }],
        ],
      }),
      k.p({
        ar: `${chap(k, "13-deployment-devops") ? `تُتبع إجراءات النشر والتراجع الموضحة في ${chap(k, "13-deployment-devops")}، و` : ""}يصاحب كل إصدار ${has("git") ? "وسم في المستودع و" : ""}ملاحظات إصدار تذكر التغييرات وأرقام الطلبات والعيوب.`,
        en: `${chap(k, "13-deployment-devops") ? `Releases follow the deployment and rollback procedures in ${chap(k, "13-deployment-devops")}; each` : "Each release"} carries ${has("git") ? "a repository tag and " : ""}release notes listing the changes and the request and defect numbers.`,
      }),

      // ======================================================= maintenance plan and SLA
      k.section({ ar: "خطة الصيانة واتفاقية مستوى الخدمة", en: "Maintenance plan and service-level agreement" }),
      k.table({
        caption: { ar: "أزمنة الاستجابة والحل حسب الخطورة (قيم مفترضة)", en: "Response and resolution times by severity (assumed values)" }, id: "c14-sla", cls: "small", widths: ["18%", "42%", "20%", "20%"],
        head: [{ ar: "الخطورة", en: "Severity" }, { ar: "مثال", en: "Example" }, { ar: "زمن الاستجابة", en: "Response" }, { ar: "زمن الحل", en: "Resolution" }],
        rows: [
          [{ ar: "حرجة", en: "Critical" }, { ar: "النظام متوقف أو تسرب بيانات", en: "System down or data leak" }, { ar: "ساعة واحدة", en: "1 hour" }, { ar: "4 ساعات", en: "4 hours" }],
          [{ ar: "عالية", en: "High" }, { ar: "وظيفة رئيسية لا تعمل", en: "A main function does not work" }, { ar: "4 ساعات", en: "4 hours" }, { ar: "يوم عمل واحد", en: "1 working day" }],
          [{ ar: "متوسطة", en: "Medium" }, { ar: "خلل له حل بديل", en: "A fault with a workaround" }, { ar: "يوم عمل واحد", en: "1 working day" }, { ar: "الإصدار التالي", en: "Next release" }],
          [{ ar: "منخفضة", en: "Low" }, { ar: "مشكلة شكلية", en: "Cosmetic issue" }, { ar: "3 أيام عمل", en: "3 working days" }, { ar: "حسب الأولوية", en: "By priority" }],
        ],
      }),
      k.p({ ar: "تقترح خطة الصيانة الالتزامات التالية، على أن تُعتمد مع الجهة المالكة قبل التسليم:", en: "The maintenance plan proposes the following commitments, to be agreed with the client before handover:" }),
      k.list([
        avail ? { ar: `هدف الإتاحة ${L(`${avail.a}%`)}، أي توقف غير مخطط لا يتجاوز ${L(`${avail.day30Min}`)} دقيقة في كل 30 يومًا، دون احتساب نوافذ الصيانة المعلنة.`, en: `Availability target ${avail.a}%: unplanned downtime of at most ${avail.day30Min} minutes per 30 days, excluding announced maintenance windows.` } : "",
        { ar: "نافذة صيانة أسبوعية معلنة مسبقًا في وقت الاستخدام الأقل.", en: "A weekly maintenance window, announced in advance, at the time of lowest use." },
        asBuilt("backups", { ar: `نسخ احتياطي لقاعدة البيانات${evp("backups").ar} مع اختبار استعادة شهري.`, en: `Database backups${evp("backups").en} with a monthly restore test.` },
          { ar: "يُوصى بنسخ احتياطي آلي يومي لقاعدة البيانات مع اختبار استعادة شهري.", en: "Recommended: daily automated database backups with a monthly restore test." }),
        { ar: "تحديث الاعتماديات وإصلاح الثغرات الأمنية الحرجة خلال أسبوع من إعلانها.", en: "Dependencies updated and critical security fixes applied within a week of disclosure." },
        { ar: `مراجعة ربع سنوية للمقاييس (${chaps(k, ["15-reliability-metrics"]) !== "—" ? chap(k, "15-reliability-metrics") : "العيوب والإتاحة والأداء"}) واتخاذ قرارات الصيانة الوقائية.`, en: `A quarterly review of the metrics (${chaps(k, ["15-reliability-metrics"]) !== "—" ? chap(k, "15-reliability-metrics") : "defects, availability, performance"}) to plan preventive maintenance.` },
      ].filter(Boolean)),
    ];
  },
};
