// Chapter 2 — Software process model. Built from PROJECT.process (model, sprintWeeks, why, and the optional matrix,
// fit, roles, practices, dod), STORIES, SPRINTS, TESTS, RISKS and ASSUMPTIONS.projectStart.
// The chosen model switches the chapter: scrum / kanban / hybrid get the agile sections (roles, events, backlogs,
// burndown); waterfall / v-model / incremental / iterative / spiral / prototyping get phases, deliverables and gates.
// For a real project: set PROJECT.process (and its optional fields) — the prose here needs no editing unless the
// project's way of working differs from the textbook description of its model.
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { arN, asBuilt, chap, evidenceOf, fmt, has, ids, join, lcFirst, plan, T, theory } from "./_lib.mjs";

const { PROJECT: P, STORIES = [], SPRINTS = [], TESTS = [], RISKS = [], ASSUMPTIONS: AS } = M;

// Textbook profile of each life-cycle model (approach, flexibility, risk handling, best use, main weakness).
const MODELS = {
  waterfall: { ar: "الشلال", en: "Waterfall", approach: { ar: "خطي متتابع", en: "Linear, sequential" }, flex: 1, risk: 1, best: { ar: "متطلبات ثابتة ومفهومة", en: "Stable, well-understood requirements" }, weak: { ar: "يتأخر اكتشاف الأخطاء حتى الاختبار", en: "Defects surface late, at testing" } },
  iterative: { ar: "التكراري", en: "Iterative", approach: { ar: "دورات متكررة تحسّن النظام كله", en: "Repeated cycles refining the whole system" }, flex: 2, risk: 2, best: { ar: "متطلبات تتضح تدريجيًا", en: "Requirements that emerge gradually" }, weak: { ar: "صعوبة تقدير عدد الدورات", en: "Number of cycles hard to estimate" } },
  incremental: { ar: "التزايدي", en: "Incremental", approach: { ar: "البناء على زيادات عاملة", en: "Build in working increments" }, flex: 2, risk: 3, best: { ar: "أنظمة معيارية تُسلَّم على دفعات", en: "Modular systems delivered in parts" }, weak: { ar: "يتطلب معمارية مستقرة مبكرًا", en: "Needs a stable architecture early" } },
  prototyping: { ar: "النماذج الأولية", en: "Prototyping", approach: { ar: "نموذج أولي ثم تحسين", en: "Prototype first, then refine" }, flex: 3, risk: 2, best: { ar: "متطلبات وواجهات غير واضحة", en: "Unclear requirements and interfaces" }, weak: { ar: "قد يتحول النموذج المؤقت إلى منتج", en: "A throw-away prototype may become the product" } },
  spiral: { ar: "الحلزوني", en: "Spiral", approach: { ar: "تكراري موجه بالمخاطر", en: "Iterative, risk-driven" }, flex: 3, risk: 4, best: { ar: "مشروعات كبيرة عالية المخاطر", en: "Large, high-risk projects" }, weak: { ar: "مكلف ويحتاج خبرة في تحليل المخاطر", en: "Costly; needs risk-analysis expertise" } },
  "v-model": { ar: "نموذج V", en: "V-model", approach: { ar: "تحقق وتصديق لكل مرحلة", en: "Verification and validation per phase" }, flex: 1, risk: 2, best: { ar: "أنظمة حرجة عالية الاعتمادية", en: "Critical, high-reliability systems" }, weak: { ar: "جامد أمام تغيّر المتطلبات", en: "Rigid when requirements change" } },
  rad: { ar: "التطوير السريع (RAD)", en: "RAD", approach: { ar: "سريع معتمد على الأدوات والمكونات", en: "Rapid, tool- and component-based" }, flex: 3, risk: 2, best: { ar: "تطبيقات صغيرة حرجة زمنيًا", en: "Small, time-critical applications" }, weak: { ar: "يتطلب مستخدمين متفرغين ومكونات جاهزة", en: "Needs committed users and ready components" } },
  scrum: { ar: "الرشيق (Scrum)", en: "Agile (Scrum)", approach: { ar: "سباقات قصيرة متكررة", en: "Short, repeated sprints" }, flex: 4, risk: 3, best: { ar: "احتياجات متغيرة وتسليم متكرر", en: "Changing needs, frequent delivery" }, weak: { ar: "توثيق أقل وحاجة إلى انضباط الفريق", en: "Lighter documentation; needs team discipline" } },
  kanban: { ar: "كانبان (Kanban)", en: "Kanban", approach: { ar: "تدفق مستمر بحدود للعمل الجاري", en: "Continuous flow with WIP limits" }, flex: 4, risk: 2, best: { ar: "صيانة وطلبات مستمرة", en: "Maintenance and a steady stream of requests" }, weak: { ar: "لا مواعيد تسليم ثابتة", en: "No fixed delivery cadence" } },
  hybrid: { ar: "الهجين", en: "Hybrid", approach: { ar: "تسليم تزايدي بإدارة Scrum وتحقق نموذج V", en: "Incremental delivery, Scrum management, V-model verification" }, flex: 4, risk: 3, best: { ar: "مشروعات تحتاج مرونة وتوثيقًا معًا", en: "Projects needing both agility and documentation" }, weak: { ar: "يحتاج قواعد واضحة لتجنب الازدواج", en: "Needs clear rules to avoid duplicated effort" } },
};
// Joins {ar,en} pieces (or strings) into one {ar,en} text, e.g. a fact followed by a recommendation span.
const cat = (...xs) => ({ ar: xs.map((x) => (x && typeof x === "object" ? x.ar : x ?? "")).join(""), en: xs.map((x) => (x && typeof x === "object" ? x.en : x ?? "")).join("") });
const COMPARED = ["waterfall", "iterative", "incremental", "prototyping", "spiral", "v-model", "rad", "scrum"];
const LEVEL4 = [{ ar: "منخفضة", en: "Low" }, { ar: "متوسطة", en: "Medium" }, { ar: "عالية", en: "High" }, { ar: "عالية جدًا", en: "Very high" }];

export default {
  title: { ar: "نموذج عملية التطوير", en: "Software Process Model" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    // PROJECT.process may be absent (an SRS-style model, or a team that has not chosen yet): the chapter then compares the
    // models as theory and leaves the choice as an open item, without assuming Scrum or any phase plan.
    const pr = P.process ?? {};
    const known = !!MODELS[pr.model];
    const key = known ? pr.model : null;
    const chosen = known ? MODELS[key] : null;
    const agile = known && ["scrum", "kanban", "hybrid"].includes(key);
    const scrumLike = key === "scrum" || key === "hybrid";
    const weeks = pr.sprintWeeks ?? 2;
    const weeksEn = `${weeks} week${weeks === 1 ? "" : "s"}`;
    const wkAr = weeks === 1 ? "أسبوع واحد" : weeks === 2 ? "أسبوعان" : weeks <= 10 ? `${weeks} أسابيع` : `${weeks} أسبوعًا`;
    const phased = ["waterfall", "v-model"].includes(key);
    // the delivery unit of the chosen model: sprint (agile), phase (waterfall, V-model) or increment (the others)
    const unit = agile ? { ar: "سباق", en: "sprint" } : phased ? { ar: "مرحلة", en: "phase" } : { ar: "زيادة", en: "increment" };
    const unitN = (n) => (agile ? arN(n, "سباق", "سباقات", "سباقًا") : phased ? arN(n, "مرحلة", "مراحل", "مرحلةً") : arN(n, "زيادة", "زيادات", "زيادةً"));
    const unitPl = agile ? { ar: "السباقات", en: "Sprint" } : phased ? { ar: "المراحل", en: "Phase" } : { ar: "الزيادات", en: "Increment" };
    const unitCol = agile ? { ar: "السباق", en: "Sprint" } : phased ? { ar: "المرحلة", en: "Phase" } : { ar: "الزيادة", en: "Increment" };
    const pts = (ids_) => STORIES.filter((s) => ids_.includes(s.id)).reduce((a, s) => a + (s.pts ?? 0), 0);
    const totalPts = STORIES.reduce((a, s) => a + (s.pts ?? 0), 0);
    const sprintOf = (sid) => SPRINTS.find((s) => (s.stories ?? []).includes(sid));
    // sprint dates only when the model has a start date; otherwise the plan lists the sprints without dates
    const day0 = AS?.projectStart ? new Date(`${AS.projectStart}T00:00:00Z`) : null;
    const sprintDates = (i) => { if (!day0) return [null, null]; const a = new Date(+day0 + i * weeks * 7 * 864e5), b = new Date(+a + (weeks * 7 - 1) * 864e5); return [a, b]; };
    const iso = (d) => d.toISOString().slice(0, 10);
    const stackTxt = (P.stack ?? []).slice(0, 3).map((s) => s.tech).join(ar ? "، " : ", ");
    const envTxt = join(k, (P.environments ?? []).filter((e) => !e.planned).map((e) => T(e))); // built environments only
    const chapIn = (stem) => (chap(k, stem) ? ` (${chap(k, stem)})` : "");
    // evidence of a practice for an inline mention: Latin evidence (file, tool) kept left-to-right in Arabic
    const ev = (key) => { const e = evidenceOf(key); return e ? { ar: /[\u0600-\u06FF]/.test(e.ar) ? e.ar : L(e.ar), en: e.en } : null; };
    // Definition of Done when PROJECT.process.dod is not given: each item states only what the project really has
    // (PRACTICES); a missing practice is written as a recommendation.
    const defaultDoD = () => {
      const see = chap(k, "13-deployment-devops");
      const review = has("codeReview"), merged = has("branching");
      const code = has("git")
        ? cat(asBuilt("git", { ar: `الكود ${review ? "مراجَع من عضو آخر في الفريق و" : ""}${merged ? "مدمج في الفرع الرئيسي" : "محفوظ في المستودع"}`, en: `${review ? "Code reviewed by another team member and " : "Code "}${merged ? "merged into the main branch" : "committed to the repository"}` }),
          review ? "" : plan({ ar: " (يُوصى بأن يراجع عضو ثانٍ في الفريق كل تغيير قبل قبوله)", en: " (recommended: a second team member reviews each change before it is accepted)" }))
        : review ? cat(asBuilt("codeReview", { ar: "الكود مراجَع من عضو آخر في الفريق", en: "Code reviewed by another team member" }), plan({ ar: " (يُوصى بحفظه في مستودع Git)", en: " (recommended: keep it in a Git repository)" }))
          : plan({ ar: "يُوصى بحفظ الكود في مستودع Git ومراجعة كل تغيير من عضو ثانٍ في الفريق قبل قبوله", en: "Recommended: keep the code in a Git repository, with each change reviewed by a second team member before it is accepted" });
      const tests = has("ci")
        ? asBuilt("ci", { ar: "اختبارات الوحدة والتكامل ناجحة في خط التكامل المستمر", en: "Unit and integration tests pass in the continuous-integration pipeline" })
        : has("autoTests")
          ? cat(asBuilt("autoTests", { ar: `الاختبارات الآلية ناجحة: ${ev("autoTests").ar}`, en: `The automated tests pass: ${ev("autoTests").en}` }), plan({ ar: "؛ ويُوصى بتشغيلها تلقائيًا عند كل دفع للكود", en: "; recommended: run them on every push" }))
          : cat({ ar: "اختبارات الوحدة والتكامل المرتبطة بالقصة مُنفَّذة وناجحة", en: "The story's unit and integration tests have been run and pass" }, plan({ ar: " (يُوصى بأتمتتها وتشغيلها عند كل دفع للكود)", en: " (recommended: automate them and run them on every push)" }));
      const demo = has("staging")
        ? asBuilt("staging", { ar: "الزيادة منشورة على بيئة التجهيز ومعروضة على مالك المنتج", en: "The increment is deployed to staging and shown to the product owner" })
        : cat({ ar: "الزيادة معروضة على مالك المنتج من نسخة عاملة", en: "The increment is shown to the product owner on a working build" }, plan({ ar: ` (يُوصى بخادم تجهيز منفصل لهذا العرض${see ? `؛ انظر ${see}` : ""})`, en: ` (recommended: a separate staging server for this demonstration${see ? `; see ${see}` : ""})` }));
      return [
        code, tests,
        { ar: "معايير قبول القصة مستوفاة وحالات الاختبار المرتبطة ناجحة", en: "The story's acceptance criteria are met and its linked test cases pass" },
        { ar: "المتطلبات غير الوظيفية ذات الصلة متحقق منها", en: "The relevant non-functional requirements are verified" },
        demo,
        { ar: "الوثائق ومصفوفة التتبع محدثة", en: "Documentation and the traceability matrix are updated" },
      ];
    };

    const out = [
      k.p({
        ar: `يحدد نموذج العملية (Process Model) تسلسل الأنشطة وطريقة إدارتها لإنتاج البرمجيات في الوقت والتكلفة والجودة المطلوبة. يعرض هذا الفصل دورة حياة تطوير البرمجيات، ويقارن النماذج المعروفة${known ? `، ويبيّن النموذج المختار للمشروع وهو نموذج ${t(chosen)}، وكيف يُطبَّق عمليًا` : "، ويحدد المعايير التي يُختار بها نموذج المشروع"}.`,
        en: `A process model defines the sequence of activities, and how they are managed, to produce software on time, within cost and at the required quality. This chapter describes the software development life cycle, compares the established models, and ${known ? `explains the model chosen for this project — ${t(chosen)} — and how it is applied` : "sets out the criteria for choosing the project's model"}.`,
      }),

      // ------------------------------------------------------------ SDLC
      k.section({ ar: "دورة حياة تطوير البرمجيات", en: "Software development life cycle" }),
      k.p({
        ar: "دورة حياة تطوير البرمجيات (SDLC) إطار منظم يحدد المراحل اللازمة لبناء نظام برمجي ومخرجات كل مرحلة، بحيث يُبنى النظام بطريقة منضبطة قابلة للقياس تضمن الجودة وتلبي احتياجات المستخدمين. ويبيّن الشكل المراحل الست ومخرجاتها في هذا المشروع.",
        en: "The software development life cycle (SDLC) is a structured framework that defines the phases needed to build a software system and the output of each, so that the system is built in a controlled, measurable way that assures quality and meets user needs. The figure shows the six phases and their outputs in this project.",
      }),
      D.fig("c2-sdlc", D.flow([
        { title: { ar: "تحليل المتطلبات", en: "Requirements analysis" }, text: { ar: `مواصفات المتطلبات${chapIn("03-requirements")}`, en: `requirements specification${chapIn("03-requirements")}` }, icon: "doc" },
        { title: { ar: "التصميم", en: "Design" }, text: { ar: "المعمارية والبيانات والواجهات", en: "architecture, data, interfaces" }, icon: "layers" },
        { title: { ar: "البرمجة", en: "Coding" }, text: stackTxt || { ar: "تنفيذ الوحدات", en: "module implementation" }, icon: "code" },
        { title: { ar: "الاختبار", en: "Testing" }, text: { ar: "وحدة، تكامل، نظام، قبول", en: "unit, integration, system, acceptance" }, icon: "test" },
        { title: { ar: "النشر", en: "Deployment" }, text: envTxt || { ar: "الإطلاق للتشغيل", en: "release to operation" }, icon: "rocket" },
        { title: { ar: "الصيانة", en: "Maintenance" }, text: { ar: "تصحيح وتكييف وتحسين ووقاية", en: "corrective, adaptive, perfective, preventive" }, icon: "wrench" },
      ], { perRow: 3, boxH: 70, fs: 13 }), { caption: { ar: "مراحل دورة حياة تطوير البرمجيات ومخرجاتها في المشروع", en: "SDLC phases and their outputs in the project" } }),

      // ------------------------------------------------------------ comparison
      k.section({ ar: "مقارنة نماذج دورة الحياة", en: "Comparison of life-cycle models" }),
      k.p({
        ar: "لا يوجد نموذج واحد يصلح لكل المشروعات؛ فاختيار النموذج يتوقف على استقرار المتطلبات، ومستوى المخاطر، وحجم الفريق، والحاجة إلى التوثيق والتسليم المبكر. ويقارن الجدول النماذج الرئيسية من هذه الزوايا.",
        en: "No single model suits every project: the choice depends on how stable the requirements are, the level of risk, the size of the team and the need for documentation and early delivery. The table compares the principal models from these angles.",
      }),
      k.table({
        caption: { ar: "مقارنة نماذج دورة الحياة", en: "Life-cycle models compared" }, id: "c2-models", cls: "xs",
        widths: pr.fit ? ["13%", "16%", "9%", "9%", "17%", "17%", "19%"] : ["15%", "20%", "10%", "10%", "22%", "23%"],
        head: [{ ar: "النموذج", en: "Model" }, { ar: "الأسلوب", en: "Approach" }, { ar: "المرونة", en: "Flexibility" }, { ar: "معالجة المخاطر", en: "Risk handling" }, { ar: "أفضل استخدام", en: "Best use" }, { ar: "نقطة الضعف", en: "Main weakness" }, ...(pr.fit ? [{ ar: "الملاءمة للمشروع", en: "Fit for this project" }] : [])],
        rows: COMPARED.map((m) => {
          const x = MODELS[m]; const isC = known && m === key;
          const name = isC ? `<b class="crit">${t(x)} ✓</b>` : `<b>${t(x)}</b>`;
          return [name, t(x.approach), t(LEVEL4[x.flex - 1]), t(LEVEL4[x.risk - 1]), t(x.best), t(x.weak), ...(pr.fit ? [pr.fit[m] ? t(pr.fit[m]) : "—"] : [])];
        }),
      }),
    ];

    // ------------------------------------------------------------ optional weighted decision matrix
    const MX = pr.matrix;
    if (MX?.criteria?.length && MX.scores) {
      const W = MX.criteria.reduce((a, c) => a + c.w, 0) || 100;
      const score = (s) => s.reduce((a, v, i) => a + v * (MX.criteria[i]?.w ?? 0), 0) / W;
      const rows = Object.entries(MX.scores).filter(([m]) => MODELS[m]);
      const best = Math.max(...rows.map(([, s]) => score(s)));
      out.push(
        k.sub({ ar: "مصفوفة القرار الموزونة", en: "Weighted decision matrix" }),
        k.p({
          ar: `قُيّم كل نموذج على ${MX.criteria.length} معايير مستمدة من ظروف المشروع بمقياس من 1 (ضعيف) إلى 5 (ممتاز)، وحُسبت الدرجة الموزونة بالمعادلة ${L("Score = Σ (wᵢ × sᵢ) / Σ wᵢ")}. الأوزان والدرجات تقدير الفريق (افتراض) وليست قياسًا موضوعيًا.`,
          en: `Each model was rated on ${MX.criteria.length} criteria derived from the project's situation on a 1 (poor) to 5 (excellent) scale; the weighted score is Score = Σ (wᵢ × sᵢ) / Σ wᵢ. Weights and ratings are the team's assessment (assumed), not an objective measurement.`,
        }),
        k.table({
          caption: { ar: "مصفوفة القرار الموزونة لاختيار النموذج (تقدير الفريق)", en: "Weighted decision matrix for model selection (team assessment)" }, id: "c2-matrix", cls: "small",
          widths: ["22%", ...MX.criteria.map(() => `${Math.floor(64 / MX.criteria.length)}%`), "14%"],
          head: [{ ar: "النموذج / المعيار (الوزن)", en: "Model / criterion (weight)" }, ...MX.criteria.map((c) => ({ ar: `${c.ar} (${c.w})`, en: `${c.en} (${c.w})` })), { ar: "الدرجة الموزونة", en: "Weighted score" }],
          rows: rows.map(([m, s]) => {
            const sc = score(s); const nm = m === key ? `<b class="crit">${t(MODELS[m])}</b>` : t(MODELS[m]);
            return [nm, ...s.map((v) => `<span class="num">${v}</span>`), sc === best ? `<b>${sc.toFixed(2)}</b>` : sc.toFixed(2)];
          }),
        }),
      );
    }

    // ------------------------------------------------------------ no model recorded: criteria and an open item, nothing assumed
    if (!known) {
      out.push(
        k.section({ ar: "اختيار نموذج المشروع", en: "Choosing the project's model" }),
        k.p({
          ar: "لم يُسجَّل بعد نموذج العملية الذي يتبعه الفريق. ويُختار النموذج بمطابقة ظروف المشروع مع الجدول السابق: مدى استقرار المتطلبات، وحجم الفريق وتفرغه، وحاجة الجهة المالكة إلى تسليمات مبكرة، ومستوى المخاطر، والتوثيق المطلوب للاعتماد.",
          en: "The process model the team follows has not been recorded yet. The model is chosen by matching the project's situation against the table above: how stable the requirements are, the size and availability of the team, the owner's need for early deliveries, the level of risk and the documentation required for approval.",
        }),
        k.tbd({ ar: "حدد نموذج العملية المتبع وسبب اختياره (PROJECT.process: model و why، ومدة السباق إن كان رشيقًا).", en: "State the process model the team follows and why (PROJECT.process: model and why, and the sprint length if it is agile)." }),
        k.section({ ar: "القيم الرشيقة ومقارنتها بالتطوير التقليدي", en: "Agile values compared with traditional development" }),
        theory(k.p({
          ar: "يقوم التطوير الرشيق (Agile) على أربع قيم: تقديم الأفراد والتفاعل على العمليات والأدوات، والبرمجيات العاملة على التوثيق الشامل، والتعاون مع العميل على التفاوض التعاقدي، والاستجابة للتغيير على الالتزام الحرفي بالخطة. ويقارن الجدول الأسلوبين.",
          en: "Agile development rests on four values: individuals and interactions over processes and tools, working software over comprehensive documentation, customer collaboration over contract negotiation, and responding to change over following a plan. The table compares the two approaches.",
        })),
        theory(k.table({
          caption: { ar: "التطوير الرشيق مقارنة بالتطوير التقليدي", en: "Agile versus traditional development" }, id: "c2-agile-trad", cls: "small", widths: ["24%", "38%", "38%"],
          head: [{ ar: "الجانب", en: "Aspect" }, { ar: "التقليدي (خطي)", en: "Traditional (plan-driven)" }, { ar: "الرشيق", en: "Agile" }],
          rows: [
            [{ ar: "التخطيط", en: "Planning" }, { ar: "خطة كاملة في البداية", en: "Full plan up front" }, { ar: "تخطيط متدرج لكل دورة", en: "Rolling plan per cycle" }],
            [{ ar: "تغيّر المتطلبات", en: "Requirement change" }, { ar: "مكلف بعد اعتماد المواصفات", en: "Costly after sign-off" }, { ar: "مرحَّب به بين الدورات", en: "Welcome between cycles" }],
            [{ ar: "مشاركة العميل", en: "Customer involvement" }, { ar: "في البداية وعند القبول", en: "At start and at acceptance" }, { ar: "مستمرة في كل مراجعة", en: "Continuous, at every review" }],
            [{ ar: "التوثيق", en: "Documentation" }, { ar: "شامل ومسبق", en: "Comprehensive, up front" }, { ar: "بالقدر الكافي", en: "Just enough" }],
            [{ ar: "التسليم", en: "Delivery" }, { ar: "مرة واحدة في النهاية", en: "Once, at the end" }, { ar: "زيادات متكررة", en: "Frequent increments" }],
            [{ ar: "الاختبار", en: "Testing" }, { ar: "مرحلة بعد البرمجة", en: "A phase after coding" }, { ar: "مستمر داخل كل دورة", en: "Continuous within each cycle" }],
            [{ ar: "المخاطر", en: "Risk" }, { ar: "تظهر متأخرة", en: "Surface late" }, { ar: "تظهر مبكرًا مع كل زيادة", en: "Surface early with each increment" }],
          ].map((r) => r.map((c) => t(c))),
        })),
      );
      return out;
    }

    // ------------------------------------------------------------ selected model
    out.push(
      k.section({ ar: `النموذج المختار: ${t(chosen)}`, en: `Selected model: ${t(chosen)}` }),
      k.p({
        ar: `اختير نموذج ${t(chosen)} (${t(chosen.approach)}). ${t(pr.why ?? { ar: "", en: "" })}`,
        en: `The project follows the ${t(chosen)} model (${lcFirst(t(chosen.approach))}). ${t(pr.why ?? { ar: "", en: "" })}`,
      }),
    );
    const flowFig = {
      scrum: () => D.flow([
        { title: { ar: "قائمة المنتج", en: "Product backlog" }, text: STORIES.length ? { ar: arN(STORIES.length, "قصة مستخدم", "قصص مستخدم"), en: `${STORIES.length} user stor${STORIES.length === 1 ? "y" : "ies"}` } : { ar: "قصص المستخدم مرتبة بالقيمة", en: "user stories ordered by value" }, icon: "doc" },
        { title: { ar: "تخطيط السباق", en: "Sprint planning" }, text: { ar: "هدف السباق وقائمته", en: "sprint goal and backlog" }, icon: "calendar" },
        { title: { ar: `السباق (${wkAr})`, en: `Sprint (${weeksEn})` }, text: { ar: "اجتماع يومي 15 دقيقة", en: "15-minute daily scrum" }, icon: "code" },
        { title: { ar: "مراجعة السباق", en: "Sprint review" }, text: { ar: "عرض الزيادة على أصحاب المصلحة", en: "increment shown to stakeholders" }, icon: "users" },
        { title: { ar: "الاستعادة", en: "Retrospective" }, text: { ar: "تحسين العملية ومراجعة المخاطر", en: "improve the process, review risks" }, icon: "loop" },
        { title: { ar: "زيادة عاملة", en: "Working increment" }, text: { ar: "تستوفي تعريف الإنجاز", en: "meets the Definition of Done" }, icon: "rocket" },
      ], { perRow: 3, boxH: 70, loop: true, loopLabel: { ar: "السباق التالي", en: "next sprint" } }),
      kanban: () => D.flow([
        { title: { ar: "قائمة الطلبات", en: "Backlog" }, icon: "doc" }, { title: { ar: "جاهز للعمل", en: "Ready" }, icon: "flag" },
        { title: { ar: "قيد التنفيذ", en: "In progress" }, text: { ar: "حد العمل الجاري", en: "WIP limit" }, icon: "code" },
        { title: { ar: "مراجعة واختبار", en: "Review and test" }, icon: "test" }, { title: { ar: "منجز", en: "Done" }, icon: "check" },
      ], { boxH: 64 }),
      waterfall: () => D.flow(["Requirements", "Design", "Implementation", "Testing", "Deployment", "Maintenance"].map((en, i) => ({ title: { ar: ["المتطلبات", "التصميم", "التنفيذ", "الاختبار", "النشر", "الصيانة"][i], en }, icon: ["doc", "layers", "code", "test", "rocket", "wrench"][i] })), { perRow: 3, boxH: 56 }),
      "v-model": () => D.graph({
        w: 800, h: 300, mirror: true,
        nodes: [
          ...[["req", { ar: "المتطلبات", en: "Requirements" }], ["sys", { ar: "تصميم النظام", en: "System design" }], ["arc", { ar: "تصميم المعمارية", en: "Architecture design" }], ["mod", { ar: "تصميم الوحدات", en: "Module design" }]]
            .map(([id, title], i) => ({ id, x: 10 + i * 55, y: 10 + i * 62, w: 170, h: 46, title, color: "sky" })),
          ...[["acc", { ar: "اختبار القبول", en: "Acceptance testing" }], ["syt", { ar: "اختبار النظام", en: "System testing" }], ["int", { ar: "اختبار التكامل", en: "Integration testing" }], ["unt", { ar: "اختبار الوحدة", en: "Unit testing" }]]
            .map(([id, title], i) => ({ id, x: 620 - i * 55, y: 10 + i * 62, w: 170, h: 46, title, color: "mint" })),
          { id: "code", x: 315, y: 250, w: 170, h: 44, title: { ar: "البرمجة", en: "Coding" }, color: "brand", icon: "code" },
        ],
        edges: [["req", "sys"], ["sys", "arc"], ["arc", "mod"], ["mod", "code"], ["code", "unt"], ["unt", "int"], ["int", "syt"], ["syt", "acc"]].map(([a, b]) => ({ from: a, to: b }))
          .concat([["req", "acc"], ["sys", "syt"], ["arc", "int"], ["mod", "unt"]].map(([a, b]) => ({ from: a, to: b, dash: true, head: "", color: "#9aa3b2" }))),
      }),
      incremental: () => (SPRINTS.length ? D.flow(SPRINTS.slice(0, 6).map((s, i) => ({ title: { ar: `الزيادة ${i + 1}`, en: `Increment ${i + 1}` }, text: T(s), icon: "layers" })), { perRow: 3, boxH: 64 })
        : D.flow([{ title: { ar: "معمارية أساسية", en: "Core architecture" }, icon: "layers" }, { title: { ar: "الزيادة الأولى", en: "First increment" }, icon: "code" }, { title: { ar: "الزيادات التالية", en: "Further increments" }, icon: "rocket" }], { boxH: 60 })),
      iterative: () => D.flow([{ title: { ar: "تخطيط", en: "Plan" }, icon: "calendar" }, { title: { ar: "تحليل وتصميم", en: "Analyse and design" }, icon: "layers" }, { title: { ar: "تنفيذ", en: "Implement" }, icon: "code" }, { title: { ar: "اختبار وتقييم", en: "Test and evaluate" }, icon: "test" }], { loop: true, loopLabel: { ar: "التكرار التالي", en: "next iteration" }, boxH: 60 }),
      spiral: () => D.flow([{ title: { ar: "تحديد الأهداف", en: "Determine objectives" }, icon: "target" }, { title: { ar: "تحليل المخاطر وحلها", en: "Analyse and resolve risks" }, icon: "warn" }, { title: { ar: "التطوير والاختبار", en: "Develop and test" }, icon: "code" }, { title: { ar: "تخطيط الدورة التالية", en: "Plan the next loop" }, icon: "calendar" }], { loop: true, loopLabel: { ar: "دورة حلزونية جديدة", en: "new spiral loop" }, boxH: 60 }),
      prototyping: () => D.flow([{ title: { ar: "جمع المتطلبات", en: "Gather requirements" }, icon: "doc" }, { title: { ar: "تصميم سريع", en: "Quick design" }, icon: "layers" }, { title: { ar: "بناء نموذج أولي", en: "Build prototype" }, icon: "code" }, { title: { ar: "تقييم المستخدم", en: "User evaluation" }, icon: "users" }, { title: { ar: "تحسين", en: "Refine" }, icon: "wrench" }], { loop: true, loopLabel: { ar: "حتى قبول النموذج", en: "until the prototype is accepted" }, boxH: 60 }),
      rad: () => D.flow([{ title: { ar: "نمذجة الأعمال", en: "Business modelling" }, icon: "chart" }, { title: { ar: "نمذجة البيانات", en: "Data modelling" }, icon: "db" }, { title: { ar: "نمذجة العمليات", en: "Process modelling" }, icon: "loop" }, { title: { ar: "توليد التطبيق", en: "Application generation" }, icon: "code" }, { title: { ar: "الاختبار والتسليم", en: "Testing and turnover" }, icon: "test" }], { boxH: 60 }),
    };
    flowFig.hybrid = flowFig.scrum;
    out.push(D.fig("c2-model", flowFig[key](), { caption: { ar: `النموذج المختار كما يُطبَّق في المشروع: ${t(chosen)}`, en: `The selected model as applied in the project: ${t(chosen)}` } }));
    if (key === "hybrid") out.push(k.note({
      ar: "في النموذج الهجين تُدار كل زيادة بإطار Scrum، ويقترن كل مستوى تصميم بمستوى اختبار مقابل وفق نموذج V، فيبقى التسليم مرنًا والتوثيق كاملًا.",
      en: "In the hybrid model each increment is run with Scrum, and every design level is paired with a matching test level as in the V-model, so delivery stays flexible while documentation stays complete.",
    }));

    // ------------------------------------------------------------ agile values; agile vs traditional
    out.push(
      k.section({ ar: "القيم الرشيقة ومقارنتها بالتطوير التقليدي", en: "Agile values compared with traditional development" }),
      k.p({
        ar: "يقوم التطوير الرشيق (Agile) على أربع قيم: تقديم الأفراد والتفاعل على العمليات والأدوات، والبرمجيات العاملة على التوثيق الشامل، والتعاون مع العميل على التفاوض التعاقدي، والاستجابة للتغيير على الالتزام الحرفي بالخطة. ولا تلغي هذه القيم ما يقابلها، لكنها تحدد ما يُقدَّم عند التعارض.",
        en: "Agile development rests on four values: individuals and interactions over processes and tools, working software over comprehensive documentation, customer collaboration over contract negotiation, and responding to change over following a plan. The values do not discard the items on the right; they decide which comes first when the two conflict.",
      }),
      D.fig("c2-values", D.cards([
        { icon: "users", title: { ar: "الأفراد والتفاعل", en: "Individuals and interactions" }, text: { ar: "قبل العمليات والأدوات", en: "over processes and tools" } },
        { icon: "rocket", title: { ar: "برمجيات عاملة", en: "Working software" }, text: { ar: "قبل التوثيق الشامل", en: "over comprehensive documentation" } },
        { icon: "chat", title: { ar: "التعاون مع العميل", en: "Customer collaboration" }, text: { ar: "قبل التفاوض التعاقدي", en: "over contract negotiation" } },
        { icon: "loop", title: { ar: "الاستجابة للتغيير", en: "Responding to change" }, text: { ar: "قبل اتباع الخطة حرفيًا", en: "over following a plan" } },
      ], { cols: 4, compact: true }), { caption: { ar: "القيم الأربع للتطوير الرشيق", en: "The four agile values" } }),
      k.table({
        caption: { ar: "التطوير الرشيق مقارنة بالتطوير التقليدي", en: "Agile versus traditional development" }, id: "c2-agile-trad", cls: "small", widths: ["20%", "27%", "27%", "26%"],
        head: [{ ar: "الجانب", en: "Aspect" }, { ar: "التقليدي (خطي)", en: "Traditional (plan-driven)" }, { ar: "الرشيق", en: "Agile" }, { ar: "في هذا المشروع", en: "In this project" }],
        rows: [
          [{ ar: "التخطيط", en: "Planning" }, { ar: "خطة كاملة في البداية", en: "Full plan up front" }, { ar: "تخطيط متدرج لكل دورة", en: "Rolling plan per cycle" }, agile ? { ar: `تخطيط لكل سباق مدته ${wkAr}`, en: `Planned per ${weeks}-week sprint` } : { ar: "خطة مرحلية مع بوابات", en: "Phase plan with gates" }],
          [{ ar: "تغيّر المتطلبات", en: "Requirement change" }, { ar: "مكلف بعد اعتماد المواصفات", en: "Costly after sign-off" }, { ar: "مرحَّب به بين الدورات", en: "Welcome between cycles" }, agile ? { ar: "يُعاد ترتيب قائمة المنتج", en: "The product backlog is re-ordered" } : { ar: "عبر طلب تغيير رسمي", en: "Through a formal change request" }],
          [{ ar: "مشاركة العميل", en: "Customer involvement" }, { ar: "في البداية وعند القبول", en: "At start and at acceptance" }, { ar: "مستمرة في كل مراجعة", en: "Continuous, at every review" }, agile ? { ar: "في مراجعة كل سباق", en: "At every sprint review" } : { ar: "عند بوابات المراحل", en: "At phase gates" }],
          [{ ar: "التوثيق", en: "Documentation" }, { ar: "شامل ومسبق", en: "Comprehensive, up front" }, { ar: "بالقدر الكافي", en: "Just enough" }, { ar: "هذه الوثيقة، بإصدارات مسجلة في سجل المراجعات", en: "This document, versioned in its revision history" }],
          [{ ar: "التسليم", en: "Delivery" }, { ar: "مرة واحدة في النهاية", en: "Once, at the end" }, { ar: "زيادات متكررة", en: "Frequent increments" }, SPRINTS.length ? { ar: unitN(SPRINTS.length), en: `${SPRINTS.length} ${t(unit)}${SPRINTS.length === 1 ? "" : "s"}` } : { ar: "تسليم واحد بعد اجتياز البوابات", en: "One delivery after the gates are passed" }],
          [{ ar: "الاختبار", en: "Testing" }, { ar: "مرحلة بعد البرمجة", en: "A phase after coding" }, { ar: "مستمر داخل كل دورة", en: "Continuous within each cycle" }, TESTS.length ? { ar: `${arN(TESTS.length, "حالة اختبار", "حالات اختبار")} مرتبطة بالمتطلبات`, en: `${TESTS.length} test case${TESTS.length === 1 ? "" : "s"} linked to requirements` } : plan({ ar: "تُعرَّف حالات الاختبار لكل متطلب", en: "Test cases to be defined for each requirement" })],
          [{ ar: "المخاطر", en: "Risk" }, { ar: "تظهر متأخرة", en: "Surface late" }, { ar: "تظهر مبكرًا مع كل زيادة", en: "Surface early with each increment" }, { ar: "مراجعة المخاطر عند نهاية كل دورة", en: "Risk review at the end of each cycle" }],
        ],
      }),
    );

    // ------------------------------------------------------------ Scrum (scrum / hybrid)
    if (scrumLike) {
      const roles = pr.roles ?? {};
      const held = (r) => (roles[r] ? t(roles[r]) : "—");
      const ev = (h) => (ar ? `${fmt(h)} ساعة كحد أقصى` : `max ${fmt(h)} h`);
      out.push(
        k.section({ ar: "تطبيق إطار Scrum", en: "Applying Scrum" }),
        k.p({
          ar: `يدير الفريق العمل بإطار Scrum في سباقات (Sprints) ثابتة المدة، مدة كل منها ${wkAr}، تنتهي كل منها بزيادة عاملة قابلة للعرض. ويتكون الإطار من ثلاثة أدوار وخمسة أحداث وثلاثة مخرجات.`,
          en: `The team runs the work with Scrum in fixed-length sprints of ${weeksEn}, each ending in a working, demonstrable increment. The framework consists of three roles, five events and three artefacts.`,
        }),
        k.sub({ ar: "الأدوار", en: "Roles" }),
        k.table({
          caption: { ar: "أدوار Scrum ومسؤولياتها", en: "Scrum roles and responsibilities" }, id: "c2-roles", cls: "small", widths: ["22%", "53%", "25%"],
          head: [{ ar: "الدور", en: "Role" }, { ar: "المسؤوليات", en: "Responsibilities" }, { ar: "يشغله", en: "Held by" }],
          rows: [
            [{ ar: "مالك المنتج (Product Owner)", en: "Product Owner" }, { ar: "يملك قائمة المنتج ويرتبها حسب القيمة ويقبل الزيادات", en: "Owns and orders the product backlog by value; accepts increments" }, held("po")],
            [{ ar: "قائد Scrum (Scrum Master)", en: "Scrum Master" }, { ar: "ييسّر الأحداث ويزيل العوائق ويحمي الفريق من المقاطعات", en: "Facilitates events, removes impediments, shields the team" }, held("sm")],
            [{ ar: "فريق التطوير", en: "Developers" }, { ar: "يحوّل عناصر القائمة إلى زيادة عاملة مختبرة", en: "Turn backlog items into a tested working increment" }, held("dev")],
          ],
        }),
        k.sub({ ar: "الأحداث", en: "Events" }),
        k.table({
          caption: { ar: "أحداث Scrum ومددها", en: "Scrum events and time-boxes" }, id: "c2-events", cls: "small", widths: ["24%", "50%", "26%"],
          head: [{ ar: "الحدث", en: "Event" }, { ar: "الغرض", en: "Purpose" }, { ar: "المدة", en: "Time-box" }],
          rows: [
            [{ ar: "السباق", en: "Sprint" }, { ar: "حاوية ثابتة المدة لإنتاج زيادة", en: "Fixed-length container that produces an increment" }, ar ? wkAr : weeksEn],
            [{ ar: "تخطيط السباق", en: "Sprint planning" }, { ar: "تحديد هدف السباق واختيار العناصر وتقسيمها إلى مهام", en: "Set the sprint goal, select items, split them into tasks" }, ev(Math.min(8, 2 * weeks))],
            [{ ar: "الاجتماع اليومي", en: "Daily scrum" }, { ar: "مزامنة الفريق وكشف العوائق", en: "Synchronise the team, expose impediments" }, ar ? "15 دقيقة" : "15 min"],
            [{ ar: "مراجعة السباق", en: "Sprint review" }, { ar: "عرض الزيادة وجمع الملاحظات وتحديث القائمة", en: "Show the increment, gather feedback, update the backlog" }, ev(Math.min(4, weeks))],
            [{ ar: "الاستعادة", en: "Retrospective" }, { ar: "تحسين طريقة العمل ومراجعة المخاطر", en: "Improve the way of working, review risks" }, ev(Math.min(3, 0.75 * weeks))],
          ],
        }),
      );
    }

    // ------------------------------------------------------------ backlogs and plan (agile)
    if (agile && STORIES.length) {
      out.push(
        k.section({ ar: "قائمة المنتج", en: "Product backlog" }),
        k.p({
          ar: `تضم قائمة المنتج (Product Backlog) ${arN(STORIES.length, "قصة مستخدم", "قصص مستخدم")}${totalPts ? ` بإجمالي ${arN(totalPts, "نقطة قصة", "نقاط قصة")}` : ""}، مرتبة حسب القيمة، وترتبط كل قصة بالمتطلبات الوظيفية التي تحققها.${totalPts ? " نقاط القصص تقدير نسبي من الفريق (افتراض)." : ""}`,
          en: `The product backlog holds ${STORIES.length} user stor${STORIES.length === 1 ? "y" : "ies"}${totalPts ? ` totalling ${totalPts} story points` : ""}, ordered by value; each story is linked to the functional requirements it delivers.${totalPts ? " Story points are the team's relative estimate (assumed)." : ""}`,
        }),
        k.table({
          caption: { ar: "قائمة المنتج", en: "Product backlog" }, id: "c2-backlog", cls: STORIES.length > 15 ? "xs" : "small", widths: totalPts ? ["10%", "52%", "18%", "9%", "11%"] : ["10%", "58%", "20%", "12%"],
          head: [{ ar: "الرمز", en: "ID" }, { ar: "قصة المستخدم", en: "User story" }, { ar: "المتطلبات", en: "Requirements" }, ...(totalPts ? [{ ar: "النقاط", en: "Points" }] : []), { ar: agile ? "السباق" : "الزيادة", en: agile ? "Sprint" : "Increment" }],
          rows: STORIES.map((s) => [k.ltr(s.id), t(T(s)), ids(k, s.fr), ...(totalPts ? [`<span class="num">${s.pts ?? "—"}</span>`] : []), sprintOf(s.id) ? k.ltr(sprintOf(s.id).id) : "—"]),
        }),
      );
    }
    if (SPRINTS.length) {
      const rows = SPRINTS.map((s, i) => { const [a, b] = sprintDates(i); return { s, a, b, p: pts(s.stories ?? []) }; });
      out.push(
        k.section({ ar: `خطة ${unitPl.ar} والمعالم`, en: `${unitPl.en} plan and milestones` }),
        k.p({
          ar: `قُسّم العمل إلى ${unitN(SPRINTS.length)} مدة كل منها ${wkAr}${day0 ? ` بدءًا من ${L(iso(day0))}` : ""}؛ ولكل منها هدف واضح ومجموعة قصص محددة.${day0 ? ` التواريخ مشتقة من تاريخ بدء المشروع ومدة ال${unit.ar}.` : ""}`,
          en: `The work is divided into ${SPRINTS.length} ${t(unit)}${SPRINTS.length === 1 ? "" : "s"} of ${weeksEn} each${day0 ? `, starting ${iso(day0)}` : ""}; each has a clear goal and a defined set of stories.${day0 ? ` Dates are derived from the project start date and the length of each ${t(unit)}.` : ""}`,
        }),
        k.table({
          caption: { ar: `خطة ${unitPl.ar}`, en: `${unitPl.en} plan` }, id: "c2-sprints", cls: "small",
          widths: ["9%", `${100 - 9 - 22 - (day0 ? 27 : 0) - (totalPts ? 12 : 0)}%`, ...(day0 ? ["27%"] : []), "22%", ...(totalPts ? ["12%"] : [])],
          head: [{ ar: "الرمز", en: "ID" }, { ar: "الهدف", en: "Goal" }, ...(day0 ? [{ ar: "الفترة", en: "Period" }] : []), { ar: "القصص", en: "Stories" }, ...(totalPts ? [{ ar: "النقاط", en: "Points" }] : [])],
          rows: rows.map(({ s, a, b, p }) => [k.ltr(s.id), t(T(s)), ...(day0 ? [`<span class="nw">${k.ltr(`${iso(a)} – ${iso(b)}`)}</span>`] : []), ids(k, s.stories), ...(totalPts ? [`<span class="num">${p}</span>`] : [])]),
        }),
        !day0 ? "" : D.fig("c2-roadmap", D.gantt(rows.map(({ s, a, b }) => ({ id: s.id, name: T(s), start: a, end: b })), { from: rows[0].a, to: rows.at(-1).b, labelW: 260 }),
          { caption: { ar: `خارطة ${unitPl.ar} على المحور الزمني`, en: `${unitPl.en} roadmap on the timeline` } }),
      );
      // burndown: planned (stories completed as planned) and actual when SPRINTS[i].done is recorded
      if (totalPts) {
        let rem = totalPts; const plan = [[0, totalPts]]; rows.forEach(({ p }, i) => { rem -= p; plan.push([i + 1, Math.max(0, rem)]); });
        const ideal = [[0, totalPts], [SPRINTS.length, 0]];
        const series = [{ label: "", points: ideal, dash: true, color: "grey" }, { label: "", points: plan, dots: true, color: "brand" }];
        if (SPRINTS.some((s) => s.done !== undefined)) {
          let r = totalPts; const act = [[0, totalPts]];
          SPRINTS.forEach((s, i) => { if (s.done !== undefined) { r -= s.done; act.push([i + 1, Math.max(0, r)]); } });
          series.push({ label: "", points: act, dots: true, color: "brand2" });
        }
        out.push(
          D.fig("c2-burndown", D.line({ series, xLabel: unitCol, yLabel: { ar: "النقاط المتبقية", en: "Points remaining" },
            xMax: SPRINTS.length, yMax: Math.ceil(totalPts / 5) * 5, xTicks: SPRINTS.length, yTicks: 5, h: 240 }),
          { caption: { ar: "مخطط الإنجاز التنازلي للإصدار (Release Burndown)", en: "Release burndown chart" },
            note: SPRINTS.some((s) => s.done !== undefined) ? { ar: "الخط المتقطع: الإنجاز المثالي؛ الخط بلون الهوية الأساسي: المخطط؛ الخط باللون الثانوي: الفعلي.", en: "Dashed line: ideal burn; primary colour: planned; secondary colour: actual." } : { ar: `الخط المتقطع: الإنجاز المثالي؛ الخط المتصل: المخطط وفق قصص كل ${unit.ar}.`, en: `Dashed line: ideal burn; solid line: planned, from each ${t(unit)}'s stories.` } }),
        );
      }
    }
    if (agile && SPRINTS.length && STORIES.length) {
      const ex = SPRINTS.find((s) => s.id === pr.exampleSprint) ?? [...SPRINTS].sort((a, b) => (b.stories?.length ?? 0) - (a.stories?.length ?? 0))[0];
      const tasks = ex.tasks ?? STORIES.filter((s) => (ex.stories ?? []).includes(s.id)).flatMap((s) => [
        ...(s.fr ?? []).map((f) => [s.id, { ar: `تنفيذ ${k.ltr(f)}: ${(M.FR.find((x) => x.id === f) ?? {}).ar ?? ""}`, en: `Implement ${f}: ${(M.FR.find((x) => x.id === f) ?? {}).en ?? ""}` }]),
        ...TESTS.filter((tc) => (tc.fr ?? []).some((f) => (s.fr ?? []).includes(f))).map((tc) => [s.id, { ar: `تنفيذ حالة الاختبار ${k.ltr(tc.id)}`, en: `Run test case ${tc.id}` }]),
      ]);
      out.push(
        k.section({ ar: `قائمة السباق: مثال السباق ${ex.id}`, en: `Sprint backlog: example of sprint ${ex.id}` }),
        k.p({
          ar: `تُشتق قائمة السباق (Sprint Backlog) من القصص المختارة في تخطيط السباق، وتُقسَّم كل قصة إلى مهام تنفيذ واختبار. ويعرض الجدول قائمة السباق ${k.ltr(ex.id)} (${t(T(ex))}).`,
          en: `The sprint backlog is derived from the stories selected at sprint planning; each story is split into implementation and test tasks. The table shows the backlog of sprint ${ex.id} (${t(T(ex))}).`,
        }),
        k.table({
          caption: { ar: `قائمة السباق ${ex.id}`, en: `Sprint ${ex.id} backlog` }, id: "c2-sprint-backlog", cls: "small", widths: ex.tasks ? ["14%", "70%", "16%"] : ["16%", "84%"],
          head: [{ ar: "القصة", en: "Story" }, { ar: "المهمة", en: "Task" }, ...(ex.tasks ? [{ ar: "الساعات", en: "Hours" }] : [])],
          rows: tasks.map((r) => (Array.isArray(r) ? [k.ltr(r[0]), t(r[1])] : [k.ltr(r.story), t(T(r)), `<span class="num">${r.h ?? "—"}</span>`])),
        }),
        k.section({ ar: "الزيادة وتعريف الإنجاز", en: "Increment and Definition of Done" }),
        k.p({
          ar: "الزيادة (Increment) مجموع العناصر المنجزة في السباق مضافًا إليها كل ما سبق، ويجب أن تكون قابلة للاستخدام. ولا يُعد العنصر منجزًا إلا إذا استوفى تعريف الإنجاز (Definition of Done) التالي:",
          en: "The increment is the sum of the items completed in the sprint plus all earlier ones, and it must be usable. An item counts as done only when it meets the following Definition of Done:",
        }),
        k.checklist(pr.dod ?? defaultDoD(), { caption: { ar: "تعريف الإنجاز", en: "Definition of Done" } }),
        k.section({ ar: "قائمة المنتج مقارنة بقائمة السباق", en: "Product backlog versus sprint backlog" }),
        k.table({
          caption: { ar: "الفرق بين قائمة المنتج وقائمة السباق", en: "Product backlog and sprint backlog compared" }, id: "c2-backlogs", cls: "small", widths: ["22%", "39%", "39%"],
          head: [{ ar: "الجانب", en: "Aspect" }, { ar: "قائمة المنتج", en: "Product backlog" }, { ar: "قائمة السباق", en: "Sprint backlog" }],
          rows: [
            [{ ar: "المالك", en: "Owner" }, { ar: "مالك المنتج", en: "Product Owner" }, { ar: "فريق التطوير", en: "Developers" }],
            [{ ar: "المحتوى", en: "Content" }, { ar: "كل القصص والمتطلبات المعروفة", en: "All known stories and requirements" }, { ar: "قصص السباق ومهامها", en: "The sprint's stories and their tasks" }],
            [{ ar: "الأفق الزمني", en: "Horizon" }, { ar: "المنتج كله", en: "The whole product" }, { ar: "سباق واحد", en: "One sprint" }],
            [{ ar: "التغيير", en: "Change" }, { ar: "يُعاد ترتيبها باستمرار", en: "Re-ordered continuously" }, { ar: "ثابتة الهدف خلال السباق", en: "Goal fixed during the sprint" }],
            [{ ar: "الحجم في المشروع", en: "Size in this project" }, { ar: `${arN(STORIES.length, "قصة", "قصص")}${totalPts ? `، ${arN(totalPts, "نقطة", "نقاط")}` : ""}`, en: `${STORIES.length} stor${STORIES.length === 1 ? "y" : "ies"}${totalPts ? `, ${totalPts} points` : ""}` }, { ar: `${arN((ex.stories ?? []).length, "قصة", "قصص")}${totalPts ? `، ${arN(pts(ex.stories ?? []), "نقطة", "نقاط")}` : ""} (${L(ex.id)})`, en: `${(ex.stories ?? []).length} stor${(ex.stories ?? []).length === 1 ? "y" : "ies"}${totalPts ? `, ${pts(ex.stories ?? [])} points` : ""} (${ex.id})` }],
          ],
        }),
      );
    }

    // ------------------------------------------------------------ XP practices (agile) or phases and gates (plan-driven)
    if (agile) {
      const XP = [
        ["pair", { ar: "البرمجة الثنائية", en: "Pair programming" }, { ar: "مبرمجان على مهمة واحدة لتقليل الأخطاء ونقل المعرفة", en: "Two developers on one task to cut defects and share knowledge" }],
        ["tdd", { ar: "التطوير الموجه بالاختبار", en: "Test-driven development" }, { ar: "كتابة الاختبار قبل الكود", en: "Write the test before the code" }],
        ["ci", { ar: "التكامل المستمر", en: "Continuous integration" }, { ar: "دمج وبناء واختبار تلقائي عدة مرات يوميًا", en: "Merge, build and test automatically several times a day" }],
        ["refactoring", { ar: "إعادة الهيكلة", en: "Refactoring" }, { ar: "تحسين بنية الكود دون تغيير سلوكه", en: "Improve the code's structure without changing behaviour" }],
        ["small", { ar: "إصدارات صغيرة", en: "Small releases" }, { ar: "تسليم زيادات قصيرة متكررة", en: "Deliver short, frequent increments" }],
        ["standard", { ar: "معيار كتابة موحد", en: "Coding standard" }, { ar: "أسلوب كتابة واحد يفرضه أداة فحص", en: "One coding style, enforced by a linter" }],
        ["ownership", { ar: "الملكية الجماعية للكود", en: "Collective code ownership" }, { ar: "أي عضو يمكنه تعديل أي جزء", en: "Anyone may improve any part" }],
        ["simple", { ar: "التصميم البسيط", en: "Simple design" }, { ar: "أبسط تصميم يحقق المطلوب الآن", en: "The simplest design that meets today's needs" }],
      ];
      // The name and meaning columns are the textbook definition (theory). "Adopted" comes from PROCESS.practices, but CI and
      // the linter-enforced coding standard count only when PRACTICES records them.
      const used = pr.practices;
      const adopted = (id) => (id === "ci" ? has("ci") : id === "standard" ? has("lint") : (used ?? []).includes(id));
      const showAdopted = !!used; // without PROCESS.practices the adoption of the other practices is unknown: no column
      out.push(
        k.section({ ar: "ممارسات البرمجة القصوى (XP)", en: "Extreme Programming (XP) practices" }),
        k.p({ ar: "تكمّل ممارسات البرمجة القصوى إطار Scrum على مستوى الهندسة اليومية، وتركز على جودة الكود والتغذية الراجعة السريعة.", en: "Extreme Programming practices complement Scrum at the level of day-to-day engineering, focusing on code quality and fast feedback." }),
        k.table({
          caption: { ar: "ممارسات البرمجة القصوى", en: "Extreme Programming practices" }, id: "c2-xp", cls: "small", widths: showAdopted ? ["26%", "56%", "18%"] : ["30%", "70%"],
          head: [{ ar: "الممارسة", en: "Practice" }, { ar: "المعنى", en: "Meaning" }, ...(showAdopted ? [{ ar: "معتمدة في المشروع", en: "Adopted" }] : [])],
          rows: XP.map(([id, n, d]) => [theory(t(n)), theory(t(d)), ...(showAdopted ? [adopted(id) ? "✓" : "—"] : [])]),
        }),
      );
    } else {
      const ROWS = [
        [{ ar: "المتطلبات", en: "Requirements" }, { ar: "مواصفات المتطلبات المعتمدة", en: "Approved requirements specification" }, { ar: "مراجعة المواصفات وتوقيعها", en: "Specification reviewed and signed off" }, { ar: "اختبار القبول", en: "Acceptance testing" }],
        [{ ar: "التصميم", en: "Design" }, { ar: "وثيقة المعمارية والبيانات والواجهات", en: "Architecture, data and interface design" }, { ar: "مراجعة التصميم مكتملة", en: "Design review completed" }, { ar: "اختبار النظام والتكامل", en: "System and integration testing" }],
        [{ ar: "التنفيذ", en: "Implementation" }, { ar: "الكود ونتائج اختبار الوحدات", en: "Code and unit-test results" }, { ar: "كل الوحدات مبنية ومراجَعة", en: "All modules built and reviewed" }, { ar: "اختبار الوحدة", en: "Unit testing" }],
        [{ ar: "الاختبار", en: "Testing" }, { ar: "تقرير الاختبار وسجل العيوب", en: "Test report and defect log" }, { ar: "لا عيوب حرجة مفتوحة", en: "No open critical defects" }, "—"],
        [{ ar: "النشر", en: "Deployment" }, { ar: "النظام في بيئة الإنتاج", en: "System in production" }, { ar: "قبول الجهة المالكة", en: "Owner's acceptance" }, "—"],
      ];
      out.push(
        k.section({ ar: "المراحل والمخرجات وبوابات المراجعة", en: "Phases, deliverables and review gates" }),
        k.p({
          ar: `لكل مرحلة مخرج محدد وبوابة مراجعة لا يُنتقل إلى المرحلة التالية قبل اجتيازها${key === "v-model" ? "؛ وفي نموذج V يقترن كل مستوى تصميم بمستوى اختبار مقابل" : "؛ ويبين العمود الأخير مستوى الاختبار الذي يتحقق لاحقًا من مخرج كل مرحلة"}.`,
          en: `Each phase has a defined deliverable and a review gate that must be passed before the next phase starts${key === "v-model" ? "; in the V-model every design level is paired with a matching test level" : "; the last column shows the test level that later verifies each phase's output"}.`,
        }),
        k.table({
          caption: { ar: "المراحل والمخرجات وبوابات المراجعة", en: "Phases, deliverables and review gates" }, id: "c2-gates", cls: "small", widths: ["18%", "30%", "28%", "24%"],
          head: [{ ar: "المرحلة", en: "Phase" }, { ar: "المخرج", en: "Deliverable" }, { ar: "بوابة الخروج", en: "Exit gate" }, { ar: "مستوى الاختبار المقابل", en: "Matching test level" }],
          rows: ROWS.map((r) => r.map((c) => t(c))),
        }),
      );
    }

    // ------------------------------------------------------------ risk handling in the process
    const top = [...RISKS].sort((a, b) => b.p * b.i - a.p * a.i).slice(0, 3);
    if (top.length) out.push(
      k.section({ ar: "معالجة المخاطر داخل العملية", en: "Risk handling within the process" }),
      k.p({
        ar: `يستعير المشروع من النموذج الحلزوني فكرة مراجعة المخاطر عند نهاية كل ${t(unit)}: تُراجع المخاطر المفتوحة، وتُحدّث احتمالاتها وآثارها، وتُضاف الإجراءات الوقائية إلى ${agile ? "قائمة العمل التالية" : `خطة ال${unit.ar} التالية`}.${chap(k, "10-risk-control") ? (ar ? ` ويفصّل ${chap(k, "10-risk-control")} سجل المخاطر كاملًا.` : ` ${chap(k, "10-risk-control")} details the full risk register.`) : ""}`,
        en: `From the spiral model the project borrows a risk review at the end of every ${t(unit)}: open risks are reviewed, their probability and impact updated, and preventive actions added to ${agile ? "the next backlog" : `the plan of the next ${t(unit)}`}.${chap(k, "10-risk-control") ? ` ${chap(k, "10-risk-control")} details the full risk register.` : ""}`,
      }),
    );
    if (top.length) out.push(k.table({
      caption: { ar: "أعلى المخاطر التي تُراجَع في كل دورة", en: "Top risks reviewed every cycle" }, id: "c2-risks", cls: "small", widths: ["11%", "53%", "12%", "24%"],
      head: [{ ar: "الرمز", en: "ID" }, { ar: "الخطر", en: "Risk" }, { ar: "الدرجة", en: "Score" }, { ar: "الاستجابة", en: "Response" }],
      rows: top.map((r) => [k.ltr(r.id), t(T(r)), `<span class="num">${r.p * r.i}</span>`, t(r.act ?? "—")]),
    }));
    return out;
  },
};
