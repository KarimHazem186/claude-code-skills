// Chapter 10 — Risk management and project control. Built from RISKS / OWNERS (register, heat map, responses), PROJECT.features
// (standard risks of AI, payments, personal data …), ASSUMPTIONS.ev and N.ev (earned value), N.cpm (planned value curve).
// A writer customises RISKS in data/model.mjs (optional per-risk `trigger` { ar, en } for the early-warning table) and the
// ASSUMPTIONS.ev status; the earned-value section disappears when ASSUMPTIONS.ev is null.
import { makeDiag } from "../diag.mjs";
import { ASSUMPTIONS as AS, N, OWNERS, PROJECT as P, RISKS } from "../data/model.mjs";
import { arN, assumed, chap, fmt, ids, illustrative, lcFirst, leadKey, leadRole, plan, RESP, T, theory } from "./_lib.mjs";

// Standard risks that come with a feature; shown only when PROJECT.features switches the feature on.
const FEATURE_RISKS = {
  ai: [{ ar: "إجابات غير صحيحة أو مختلقة من نموذج الذكاء الاصطناعي", en: "Wrong or invented answers from the AI model" }, { ar: "ارتفاع تكلفة استدعاءات النموذج وحقن التعليمات", en: "Runaway model cost and prompt injection" }],
  payments: [{ ar: "خصم مزدوج أو طلب مدفوع يظهر غير مدفوع", en: "Double charge, or a paid order shown as unpaid" }, { ar: "اختلاف التسويات مع مزود الدفع", en: "Settlements that do not match the payment provider" }],
  personalData: [{ ar: "تسرب البيانات الشخصية أو الوصول إليها دون صلاحية", en: "Leak of, or unauthorised access to, personal data" }, { ar: "مخالفة قوانين حماية البيانات", en: "Breach of data-protection law" }],
  mobile: [{ ar: "رفض التطبيق في متجري التطبيقات", en: "App rejected by the app stores" }],
  multiTenant: [{ ar: "ظهور بيانات عميل لعميل آخر", en: "One tenant's data shown to another" }],
  realtime: [{ ar: "فقد الرسائل أو تكرارها عند انقطاع الاتصال", en: "Lost or duplicated messages when the connection drops" }],
  publicApi: [{ ar: "إساءة استخدام الواجهة البرمجية العامة وتجاوز الحدود", en: "Abuse of the public API beyond its limits" }],
};
const FEATURE_NAME = {
  ai: { ar: "الذكاء الاصطناعي", en: "AI features" }, payments: { ar: "المدفوعات", en: "Payments" }, personalData: { ar: "البيانات الشخصية", en: "Personal data" },
  mobile: { ar: "تطبيق الجوال", en: "Mobile app" }, multiTenant: { ar: "تعدد العملاء", en: "Multi-tenancy" }, realtime: { ar: "الاتصال اللحظي", en: "Real-time" }, publicApi: { ar: "الواجهة البرمجية العامة", en: "Public API" },
};
// Monetary exposure scale (illustrative): probability level → probability, impact level → share of the budget.
const PROB = { 1: 0.1, 2: 0.3, 3: 0.5, 4: 0.7, 5: 0.9 };
const IMPACT = { 1: 0.01, 2: 0.03, 3: 0.05, 4: 0.1, 5: 0.2 };

export default {
  title: { ar: "إدارة المخاطر ومتابعة المشروع", en: "Risk Management and Project Control" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const role = (key) => t(OWNERS[key] ?? { ar: key ?? "—", en: key ?? "—" });
    const risks = [...(RISKS ?? [])].map((r) => ({ ...r, s: r.p * r.i })).sort((a, b) => b.s - a.s);
    const level = (s) => (s >= 15 ? "hi" : s >= 8 ? "md" : "lo");
    const LEVEL = { hi: { ar: "مرتفع", en: "High" }, md: { ar: "متوسط", en: "Medium" }, lo: { ar: "منخفض", en: "Low" } };
    const pill = (s) => `<span class="pill ${level(s)}">${s} · ${t(LEVEL[level(s)])}</span>`;
    const cats = [...new Map(risks.map((r) => [t(r.cat), r.cat])).values()];
    const flagged = Object.entries(P.features ?? {}).filter(([f, on]) => on && FEATURE_RISKS[f]);
    // the plan (N.cpm), the estimate (N.cocomo) and earned value (N.ev) may each be absent: no section, row or curve then
    const ev = N.ev && N.cpm ? N.ev : null; const cpm = N.cpm ?? null;
    const cur = N.cocomo?.currency ?? AS.costPerPM?.currency ?? "USD";
    const trace = chap(k, "A-traceability");
    const tiles = (items) => (items.length > 4 ? D.tiles(items.slice(0, Math.ceil(items.length / 2))) + D.tiles(items.slice(Math.ceil(items.length / 2))) : D.tiles(items));
    const money = (x) => L(`${fmt(x)} ${cur}`);
    const bac = AS.ev?.bac;
    // recipients: the team lead (OWNERS lead), and the quality role when the team has one other than the lead
    const lead = leadRole();
    const qaKey = Object.keys(OWNERS ?? {}).find((x) => x !== leadKey() && /\b(qa|quality|test)/i.test(`${x} ${OWNERS[x].en}`));
    // a table cell starts with a capital even when the lead's name is the lower-case fallback ("team lead")
    const cap = (x) => ({ ar: x.ar, en: x.en.charAt(0).toUpperCase() + x.en.slice(1) });
    const withQa = qaKey ? { ar: `${lead.ar} و${OWNERS[qaKey].ar}`, en: `${lead.en} and ${lcFirst(OWNERS[qaKey].en)}` } : lead;

    // planned value curve (cumulative, linear inside each activity) and EV / AC lines to the status day
    const pvAt = (d) => cpm.rows.reduce((s, r) => s + (bac * r.d / N.cpm.sumDurations) * Math.min(1, Math.max(0, (d - r.ES) / Math.max(1, r.d))), 0);
    const steps = 20, dur = cpm?.duration ?? 0;
    const pvPts = !ev ? [] : Array.from({ length: steps + 1 }, (_, i) => { const d = (dur * i) / steps; return [d, Math.round(pvAt(d))]; });

    return [
      k.p({
        ar: `يحدد هذا الفصل كيف تُدار المخاطر في المشروع، من تحديدها وتحليلها إلى الاستجابة لها ومتابعتها، ثم ${ev ? "كيف يُتابَع أداء المشروع بأسلوب القيمة المكتسبة و" : ""}كيف تُضبط التغييرات وتُرفع التقارير.`,
        en: `This chapter sets out how risks are managed, from identification and analysis to response and monitoring, then ${ev ? "how project performance is tracked with earned value, and " : ""}how changes are controlled and reported.`,
      }),

      k.section({ ar: "عملية إدارة المخاطر", en: "Risk management process" }),
      theory(k.p({
        ar: "الخطر حدث غير مؤكد إن وقع أثّر في هدف من أهداف المشروع. وتتكرر عملية إدارة المخاطر طوال المشروع في أربع خطوات: التحديد، ثم التحليل وتحديد الأولوية، ثم تخطيط الاستجابة، ثم المتابعة والضبط؛ ويُحدَّث السجل في كل دورة.",
        en: "A risk is an uncertain event that, if it occurs, affects a project objective. Risk management repeats throughout the project in four steps: identify, analyse and prioritise, plan the response, then monitor and control; the register is updated in every cycle.",
      })),
      D.fig("c10-process", D.flow([
        { title: { ar: "التحديد", en: "Identify" }, text: { ar: "جلسات العصف وقوائم الفحص", en: "Brainstorming and checklists" }, icon: "search" },
        { title: { ar: "التحليل", en: "Analyse" }, text: { ar: "الاحتمال × الأثر", en: "Probability × impact" }, icon: "chart" },
        { title: { ar: "تخطيط الاستجابة", en: "Plan response" }, text: { ar: "تجنب، تخفيف، نقل، قبول", en: "Avoid, mitigate, transfer, accept" }, icon: "shield" },
        { title: { ar: "المتابعة والضبط", en: "Monitor and control" }, text: { ar: "مؤشرات الإنذار المبكر", en: "Early-warning indicators" }, icon: "eye" },
      ], { loop: true, loopLabel: { ar: "كل تكرار أو أسبوعين", en: "every iteration or two weeks" }, boxH: 72 }), { caption: { ar: "دورة إدارة المخاطر", en: "Risk management cycle" } }),
      k.table({
        caption: { ar: "فئات المخاطر", en: "Risk categories" }, id: "c10-categories", cls: "small", widths: ["28%", "72%"],
        head: [{ ar: "الفئة", en: "Category" }, { ar: "ما تشمله", en: "What it covers" }],
        rows: [
          [{ ar: "مخاطر المشروع", en: "Project risks" }, { ar: "الجدول والموارد والميزانية والأفراد", en: "Schedule, resources, budget and people" }],
          [{ ar: "المخاطر التقنية", en: "Technical risks" }, { ar: "التصميم والتنفيذ والتكامل والأداء والأمن", en: "Design, implementation, integration, performance and security" }],
          [{ ar: "مخاطر الأعمال", en: "Business risks" }, { ar: "السوق والقبول والجهات الخارجية والالتزام", en: "Market, acceptance, third parties and compliance" }],
        ],
      }),
      risks.length ? "" : k.tbd({ ar: "لا توجد مخاطر في سجل المشروع: سجّل مخاطر المشروع في RISKS بنموذج البيانات.", en: "The project risk register is empty: record the project risks in RISKS in the data model." }),
      !cats.length ? "" : k.p({
        ar: `ويصنّف سجل هذا المشروع مخاطره في ${arN(cats.length, "فئة", "فئات", "فئةً")}: ${cats.map((c) => t(c)).join("، ")}.`,
        en: `This project's register groups its risks in ${cats.length} categor${cats.length === 1 ? "y" : "ies"}: ${cats.map((c) => t(c)).join(", ")}.`,
      }),

      k.section({ ar: "تحليل المخاطر وسجل المخاطر", en: "Risk analysis and risk register" }),
      k.p({
        ar: `يُقدَّر لكل خطر احتمال وقوعه وأثره على مقياس من 1 إلى 5، ودرجته حاصل ضربهما (${L("1–25")}): من 15 فأكثر مرتفع، ومن 8 إلى 14 متوسط، وأقل من 8 منخفض. ${risks.length ? ` ويضم السجل ${arN(risks.length, "خطر", "مخاطر", "خطرًا")} مرتبة حسب الدرجة.` : ""}`,
        en: `Each risk is rated for probability and impact on a 1–5 scale; its score is their product (1–25): 15 and above is high, 8 to 14 medium, below 8 low. ${risks.length ? ` The register holds ${risks.length} risk${risks.length === 1 ? "" : "s"}, ranked by score.` : ""}`,
      }),
      ...(!risks.length ? [] : [
      k.table({
        caption: { ar: "سجل المخاطر", en: "Risk register" }, id: "c10-register", cls: risks.length > 10 ? "xs" : "small", widths: ["9%", "37%", "14%", "7%", "7%", "14%", "12%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الخطر", en: "Risk" }, { ar: "الفئة", en: "Category" }, "P", "I", { ar: "الدرجة", en: "Score" }, { ar: "المالك", en: "Owner" }],
        rows: risks.map((r) => [L(r.id), t(T(r)), t(r.cat), String(r.p), String(r.i), pill(r.s), role(r.owner)]),
      }),
      D.fig("c10-heat", D.heat(risks, { pLabel: { ar: "الاحتمال", en: "Probability" }, iLabel: { ar: "الأثر", en: "Impact" } }),
        { caption: { ar: "خريطة المخاطر حسب الاحتمال والأثر", en: "Risk heat map by probability and impact" }, size: "wide" }),
      k.table({
        caption: { ar: "خطط الاستجابة للمخاطر", en: "Risk response plans" }, id: "c10-responses", cls: risks.length > 10 ? "xs" : "small", widths: ["10%", "16%", "74%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الاستجابة", en: "Response" }, { ar: "الإجراء", en: "Action" }],
        rows: risks.map((r) => [L(r.id), t(RESP[r.resp] ?? { ar: r.resp, en: r.resp }), t(r.act ?? "—")]),
      }),
      ]),
      ...(flagged.length ? [
        k.sub({ ar: "مخاطر معيارية لخصائص النظام", en: "Standard risks of the system's features" }),
        k.p(risks.length ? {
          ar: "لبعض خصائص النظام مخاطر معروفة تتكرر في أغلب المشروعات المماثلة؛ وتُراجَع القائمة التالية للتأكد من أن السجل يغطيها أو يبرر استبعادها.",
          en: "Some of the system's features carry well-known risks that recur in most similar projects; the list below is checked to confirm the register covers them or explains why not.",
        } : {
          ar: "لبعض خصائص النظام مخاطر معروفة تتكرر في أغلب المشروعات المماثلة؛ وهي مخاطر ينبغي النظر فيها عند إعداد السجل.",
          en: "Some of the system's features carry well-known risks that recur in most similar projects; they are risks to consider when the register is filled in.",
        }),
        k.table({
          caption: { ar: "المخاطر المعيارية حسب خصائص النظام", en: "Standard risks by system feature" }, id: "c10-feature-risks", cls: "small", widths: ["26%", "74%"],
          head: [{ ar: "الخاصية", en: "Feature" }, { ar: "الخطر المعياري", en: "Standard risk" }],
          rows: flagged.flatMap(([f]) => FEATURE_RISKS[f].map((x, i) => [i ? "" : t(FEATURE_NAME[f]), t(x)])),
        }),
      ] : []),
      ...(bac && risks.length ? [
        k.sub({ ar: "التحليل الكمي: القيمة المعرضة للخطر", en: "Quantitative analysis: monetary exposure" }),
        k.p({
          ar: `تُحسب القيمة المعرضة للخطر ${L("EMV = P × Impact")} بتحويل مستويات الاحتمال إلى نسب (${L("10%–90%")}) ومستويات الأثر إلى نسب من ميزانية المشروع (${L("1%–20%")} من ${money(bac)}). ومجموعها مؤشر لحجم احتياطي الطوارئ المناسب. المقياس توضيحي.`,
          en: `Monetary exposure EMV = P × impact is computed by mapping probability levels to percentages (10%–90%) and impact levels to shares of the budget (1%–20% of ${fmt(bac)} ${cur}). Their sum indicates a suitable contingency reserve. The scale is illustrative.`,
        }),
        k.table({
          caption: { ar: "القيمة المعرضة للخطر واحتياطي الطوارئ", en: "Monetary exposure and contingency reserve" }, id: "c10-monetary", cls: "xs", widths: ["12%", "40%", "14%", "17%", "17%"],
          head: [{ ar: "الرمز", en: "ID" }, { ar: "الخطر", en: "Risk" }, { ar: "الاحتمال", en: "Probability" }, { ar: "الأثر", en: "Impact" }, "EMV"],
          rows: [...risks.map((r) => [L(r.id), t(T(r)), L(`${Math.round(PROB[r.p] * 100)}%`), money(Math.round(IMPACT[r.i] * bac)), money(Math.round(PROB[r.p] * IMPACT[r.i] * bac))]),
            ["", `<b>${t({ ar: "احتياطي الطوارئ المقترح", en: "Suggested contingency reserve" })}</b>`, "", "", `<b>${money(Math.round(risks.reduce((s, r) => s + PROB[r.p] * IMPACT[r.i] * bac, 0)))}</b>`]],
        }),
      ] : []),

      k.section({ ar: "استراتيجيات الاستجابة للمخاطر", en: "Risk response strategies" }),
      k.table({
        caption: risks.length ? { ar: "استراتيجيات الاستجابة وعدد المخاطر في كل منها", en: "Response strategies and the number of risks in each" } : { ar: "استراتيجيات الاستجابة للمخاطر", en: "Risk response strategies" }, id: "c10-strategies", cls: "small", widths: risks.length ? ["16%", "52%", "14%", "18%"] : ["22%", "78%"],
        head: [{ ar: "الاستراتيجية", en: "Strategy" }, { ar: "المعنى", en: "Meaning" }, ...(risks.length ? [{ ar: "العدد", en: "Count" }, { ar: "المخاطر", en: "Risks" }] : [])],
        rows: [
          ["avoid", { ar: "تغيير الخطة أو التصميم لإزالة سبب الخطر", en: "Change the plan or design to remove the cause" }],
          ["mitigate", { ar: "خفض الاحتمال أو الأثر بإجراء استباقي", en: "Reduce probability or impact with a pre-emptive action" }],
          ["transfer", { ar: "نقل الأثر إلى طرف آخر بعقد أو تأمين أو خدمة مُدارة", en: "Shift the impact to another party by contract, insurance or a managed service" }],
          ["accept", { ar: "قبول الخطر مع خطة طوارئ واحتياطي", en: "Accept the risk with a contingency plan and reserve" }],
        ].map(([key, meaning]) => { const rs = risks.filter((r) => r.resp === key).map((r) => r.id); return [t(RESP[key]), t(meaning), ...(risks.length ? [String(rs.length), rs.length ? ids(k, rs) : "—"] : [])]; }),
      }),

      k.section({ ar: "متابعة المخاطر ومؤشرات الإنذار المبكر", en: "Risk monitoring and early-warning indicators" }),
      k.p(plan({
        ar: "ينبغي أن يُراجَع السجل في كل اجتماع متابعة، فيُغلق الخطر الذي زال سببه ويُضاف كل خطر جديد. وأن يكون لكل خطر مؤشر يدل على اقترابه من الوقوع، فإذا تجاوز المؤشر حده يُنفَّذ إجراء الاستجابة دون انتظار.",
        en: "The register should be reviewed at every progress meeting, closing risks whose cause is gone and adding new ones. Each risk should have an indicator that shows it is getting closer; when the indicator crosses its threshold the response is carried out without waiting.",
      })),
      risks.some((r) => r.trigger) ? k.table({
        caption: { ar: "مؤشرات الإنذار المبكر", en: "Early-warning indicators" }, id: "c10-triggers", cls: "small", widths: ["12%", "40%", "48%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الخطر", en: "Risk" }, { ar: "المؤشر", en: "Indicator" }],
        rows: risks.filter((r) => r.trigger).map((r) => [L(r.id), t(T(r)), t(r.trigger)]),
      }) : k.table({
        caption: { ar: "مؤشرات الإنذار المبكر العامة", en: "General early-warning indicators" }, id: "c10-triggers", cls: "small", widths: ["34%", "33%", "33%"],
        head: [{ ar: "المؤشر", en: "Indicator" }, { ar: "الحد", en: "Threshold" }, { ar: "يدل على", en: "Points to" }],
        rows: [
          ...(cpm ? [[{ ar: "مؤشر أداء الجدول (SPI)", en: "Schedule performance index (SPI)" }, L("< 0.90"), { ar: "تأخر في الجدول", en: "Schedule slip" }],
            [{ ar: "مؤشر أداء التكلفة (CPI)", en: "Cost performance index (CPI)" }, L("< 0.90"), { ar: "تجاوز في التكلفة", en: "Cost overrun" }]] : []),
          [{ ar: "عيوب مفتوحة عالية الخطورة", en: "Open high-severity defects" }, { ar: "تزايد لأسبوعين", en: "Rising for two weeks" }, { ar: "مشكلة جودة أو تصميم", en: "Quality or design problem" }],
          [{ ar: "طلبات التغيير المعتمدة", en: "Approved change requests" }, { ar: `أكثر من ${L("10%")} من المتطلبات`, en: "More than 10% of requirements" }, { ar: "تضخم النطاق", en: "Scope creep" }],
          [{ ar: "توفر أعضاء الفريق", en: "Team availability" }, { ar: `أقل من ${L("80%")} من المخطط`, en: "Below 80% of plan" }, { ar: "نقص الموارد", en: "Resource shortage" }],
        ],
      }),

      ...(ev ? [
        k.section({ ar: "متابعة الأداء بالقيمة المكتسبة", en: "Performance tracking with earned value" }),
        k.p({
          ar: `تقارن إدارة القيمة المكتسبة (EVM) ثلاث قيم في تاريخ المتابعة: القيمة المخططة (PV) للعمل الذي كان يجب إنجازه، والقيمة المكتسبة (EV) للعمل المنجز فعلًا بسعر الخطة، والتكلفة الفعلية (AC). وتُحسب الميزانية الإجمالية (BAC) ${money(ev.BAC)} موزعة على الأنشطة بنسبة مددها، وتاريخ المتابعة ${L(ev.statusDate)} (اليوم ${ev.statusDay} من الجدول).`,
          en: `Earned value management (EVM) compares three values at the status date: the planned value (PV) of the work that should be done, the earned value (EV) of the work actually done at planned cost, and the actual cost (AC). The budget at completion (BAC) of ${fmt(ev.BAC)} ${cur} is spread over the activities in proportion to their durations; the status date is ${ev.statusDate} (day ${ev.statusDay} of the schedule).`,
        }),
        D.fig("c10-ev-f", D.formula("SV = EV − PV &nbsp;·&nbsp; CV = EV − AC &nbsp;·&nbsp; SPI = EV / PV &nbsp;·&nbsp; CPI = EV / AC &nbsp;·&nbsp; EAC = BAC / CPI"),
          { caption: { ar: "معادلات القيمة المكتسبة", en: "Earned value formulas" } }),
        D.fig("c10-ev-tiles", tiles([
          { value: fmt(ev.PV), label: "PV", color: "sky" }, { value: fmt(ev.EV), label: "EV", color: "mint" }, { value: fmt(ev.AC), label: "AC", color: "sand" },
          { value: String(ev.SPI), label: "SPI", color: ev.SPI < 0.9 ? "rose" : "teal" }, { value: String(ev.CPI), label: "CPI", color: ev.CPI < 0.9 ? "rose" : "teal" },
        ]), { caption: { ar: `مؤشرات القيمة المكتسبة في تاريخ المتابعة (${cur})`, en: `Earned value indicators at the status date (${cur})` } }),
        k.table({
          caption: { ar: "حساب مؤشرات القيمة المكتسبة", en: "Earned value calculation" }, id: "c10-ev", cls: "small", widths: ["16%", "22%", "18%", "44%"],
          head: [{ ar: "المؤشر", en: "Indicator" }, { ar: "المعادلة", en: "Formula" }, { ar: "القيمة", en: "Value" }, { ar: "التفسير", en: "Meaning" }],
          rows: [
            ["SV", L("EV − PV"), money(ev.SV), ev.SV < 0 ? { ar: "متأخر عن الجدول بقيمة العمل المذكورة", en: "Behind schedule by this value of work" } : { ar: "في الموعد أو متقدم", en: "On or ahead of schedule" }],
            ["CV", L("EV − AC"), money(ev.CV), ev.CV < 0 ? { ar: "تجاوز في التكلفة", en: "Over budget" } : { ar: "ضمن الميزانية أو أقل", en: "On or under budget" }],
            ["SPI", L("EV / PV"), L(String(ev.SPI)), { ar: `يُنجز ${L(`${Math.round(ev.SPI * 100)}%`)} من العمل المخطط`, en: `${Math.round(ev.SPI * 100)}% of the planned work is being done` }],
            ["CPI", L("EV / AC"), L(String(ev.CPI)), { ar: `كل وحدة إنفاق تنتج ${L(String(ev.CPI))} من قيمة العمل`, en: `Each unit spent earns ${ev.CPI} of work` }],
            ["EAC", L("BAC / CPI"), money(ev.EAC), { ar: "التكلفة المتوقعة عند الإتمام إذا استمر الأداء", en: "Expected cost at completion if performance continues" }],
            ["ETC", L("EAC − AC"), money(ev.ETC), { ar: "التكلفة المتبقية المتوقعة", en: "Expected remaining cost" }],
            ["VAC", L("BAC − EAC"), money(ev.VAC), ev.VAC < 0 ? { ar: "تجاوز متوقع في نهاية المشروع", en: "Expected overrun at the end" } : { ar: "وفر متوقع", en: "Expected saving" }],
            ["TCPI", L("(BAC − EV) / (BAC − AC)"), L(String(ev.TCPI)), { ar: "الكفاءة المطلوبة في العمل المتبقي للبقاء ضمن الميزانية", en: "Efficiency the remaining work needs to stay within budget" }],
          ],
        }),
        D.fig("c10-scurve", D.line({
          series: [
            { label: "PV", points: pvPts, color: "sky" },
            { label: "EV", points: [[0, 0], [ev.statusDay, ev.EV]], color: "mint", dots: true },
            { label: "AC", points: [[0, 0], [ev.statusDay, ev.AC]], color: "sand", dots: true, dash: true },
          ],
          xLabel: { ar: "يوم الجدول", en: "Schedule day" }, yLabel: cur, xMax: dur, yMax: Math.ceil(bac / 1000) * 1000, xTicks: 5, yTicks: 4, fmtX: (v) => Math.round(v), fmtY: (v) => fmt(v),
        }), { caption: { ar: "منحنى القيمة المخططة والمكتسبة والتكلفة الفعلية", en: "Planned value, earned value and actual cost" }, note: { ar: "خط القيمة المكتسبة والتكلفة الفعلية مرسوم من البداية إلى تاريخ المتابعة.", en: "EV and AC are drawn from the start to the status date." } }),
        k.p({
          ar: `${ev.SPI < 0.95 ? "يدل مؤشر أداء الجدول على تأخر يستدعي إعادة ترتيب الأولويات أو تعزيز أنشطة المسار الحرج" : "يدل مؤشر أداء الجدول على أن التقدم مطابق للخطة تقريبًا"}، و${ev.CPI < 0.95 ? `يدل مؤشر أداء التكلفة على تجاوز؛ فإن استمر بلغت التكلفة عند الإتمام ${money(ev.EAC)}` : "يدل مؤشر أداء التكلفة على أن الإنفاق ضمن الميزانية"}.`,
          en: `${ev.SPI < 0.95 ? "The schedule performance index shows a slip that calls for re-prioritising or reinforcing critical-path activities" : "The schedule performance index shows progress close to plan"}; ${ev.CPI < 0.95 ? `the cost performance index shows an overrun which, if it continues, brings the estimate at completion to ${fmt(ev.EAC)} ${cur}` : "the cost performance index shows spending within budget"}.`,
        }),
        k.note({
          ar: `قيم حالة المشروع في تاريخ المتابعة (نسب الإنجاز والتكلفة الفعلية) ${t(illustrative)}: ${t(AS.ev?.basis ?? assumed)}. وتُستبدل بالقيم الفعلية عند كل تقرير حالة.`,
          en: `The status values at the status date (percent complete and actual cost) are ${t(illustrative)}: ${t(AS.ev?.basis ?? assumed)}. They are replaced by actual values in every status report.`,
        }),
      ] : []),

      k.section({ ar: "ضبط التغيير وتقارير الحالة", en: "Change control and status reporting" }),
      k.p(plan({
        ar: `يُوصى بألا يُنفَّذ تغيير في النطاق أو المتطلبات أو الجدول إلا بطلب تغيير يُقيَّم أثره ويعتمده ${lead.ar} قبل التنفيذ، ثم يُحدَّث خط الأساس${trace ? ` ومصفوفة التتبع (${trace})` : ""}${chap(k, "14-maintenance-scm") ? `؛ وتفصّل إدارة الإعدادات في ${chap(k, "14-maintenance-scm")} هذا الإجراء` : ""}.`,
        en: `Recommended: no change to scope, requirements or schedule is made without a change request whose impact is assessed and approved by the ${lcFirst(lead.en)} first; the baseline${trace ? ` and the traceability matrix (${trace})` : ""} ${trace ? "are" : "is"} then updated${chap(k, "14-maintenance-scm") ? `, as configuration management in ${chap(k, "14-maintenance-scm")} describes` : ""}.`,
      })),
      D.fig("c10-change", D.flow([
        { title: { ar: "طلب التغيير", en: "Change request" }, icon: "doc" },
        { title: { ar: "تحليل الأثر", en: "Impact analysis" }, text: { ar: "النطاق، الزمن، التكلفة، المخاطر", en: "Scope, time, cost, risk" }, icon: "search" },
        { title: { ar: "قرار الاعتماد", en: "Approval decision" }, icon: "check" },
        { title: { ar: "التنفيذ والتحقق", en: "Implement and verify" }, icon: "wrench" },
        { title: { ar: "تحديث خط الأساس", en: "Update baseline" }, icon: "git" },
      ], { boxH: 70 }), { caption: { ar: "مسار ضبط التغيير", en: "Change control path" } }),
      k.table({
        caption: { ar: "تقارير المتابعة المقترحة", en: "Proposed control reports" }, id: "c10-reports", cls: "small", widths: ["24%", "46%", "30%"],
        head: [{ ar: "التقرير", en: "Report" }, { ar: "المحتوى", en: "Content" }, { ar: "المستلم", en: "Recipient" }],
        rows: [
          [{ ar: "تقرير الحالة", en: "Status report" }, ev ? { ar: "المنجز، مؤشرات SPI وCPI، المعالم القادمة", en: "Progress, SPI and CPI, next milestones" } : { ar: "المنجز والمعالم القادمة", en: "Progress and next milestones" }, { ar: "الإدارة والجهة المالكة", en: "Management and owner" }],
          [{ ar: "تقرير المخاطر", en: "Risk report" }, { ar: "المخاطر المرتفعة الجديدة والمغلقة وحالة الاستجابات", en: "New and closed high risks and response status" }, cap(lead)],
          [{ ar: "سجل التغييرات", en: "Change log" }, { ar: "الطلبات وقراراتها وأثرها", en: "Requests, decisions and their impact" }, { ar: "كل الفريق", en: "Whole team" }],
          [{ ar: "تقرير الجودة", en: "Quality report" }, { ar: "العيوب المفتوحة ومقاييس الجودة", en: "Open defects and quality metrics" }, cap(withQa)],
        ],
      }),
    ];
  },
};
