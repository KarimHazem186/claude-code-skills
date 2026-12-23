// Chapter 8 — Size, effort and cost estimation. Built from N.fp (function points counted from TABLES / EXTERNAL / API),
// N.cocomo (basic, intermediate, reuse), N.staffing and ASSUMPTIONS (LOC/FP, GSC ratings, cost drivers, cost per person-month).
// A writer customises the inputs in data/model.mjs (ASSUMPTIONS, API kind/cx, FILES), never the numbers here; add a paragraph
// in "Estimates compared with planned staffing" when the project has a real reason for the gap (part-time team, partial scope …).
import { makeDiag } from "../diag.mjs";
import { ACTORS, API, ASSUMPTIONS as AS, N, SCREENS, UC } from "../data/model.mjs";
import { arN, assumed, chap, CX, fmt, illustrative, lcFirst, plan, RATING } from "./_lib.mjs";

const TYPE = {
  EI: { ar: "المدخلات الخارجية (EI)", en: "External inputs (EI)" },
  EO: { ar: "المخرجات الخارجية (EO)", en: "External outputs (EO)" },
  EQ: { ar: "الاستعلامات الخارجية (EQ)", en: "External inquiries (EQ)" },
  ILF: { ar: "الملفات المنطقية الداخلية (ILF)", en: "Internal logical files (ILF)" },
  EIF: { ar: "ملفات الواجهة الخارجية (EIF)", en: "External interface files (EIF)" },
};
const MODE = { organic: { ar: "عضوي", en: "Organic" }, semidetached: { ar: "شبه منفصل", en: "Semi-detached" }, embedded: { ar: "مدمج", en: "Embedded" } };
const MODE_DESC = {
  organic: { ar: "فريق صغير متمرس، متطلبات مرنة، بيئة مألوفة", en: "Small experienced team, flexible requirements, familiar environment" },
  semidetached: { ar: "فريق مختلط الخبرة، متطلبات متوسطة الصرامة", en: "Mixed-experience team, moderately rigid requirements" },
  embedded: { ar: "قيود صارمة على العتاد والبرمجيات والتشغيل", en: "Tight hardware, software and operational constraints" },
};

export default {
  title: { ar: "تقدير الحجم والجهد والتكلفة", en: "Size, Effort and Cost Estimation" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr;
    // Each result may be missing on its own: no LOC/FP factor → no LOC and no COCOMO; no cost rate → no cost; no plan or
    // team → no staffing comparison. Only function points always exist. Missing inputs become open items, never zeros.
    const fp = N.fp, co = N.cocomo ?? null, st = N.staffing ?? null, re = co?.reuse ?? null, mode = co?.mode;
    const cur = co?.currency ?? AS.costPerPM?.currency ?? "USD";
    const tiles = (items) => (items.length > 4 ? D.tiles(items.slice(0, Math.ceil(items.length / 2))) + D.tiles(items.slice(Math.ceil(items.length / 2))) : D.tiles(items));
    const iface = chap(k, "07-interface-design"), sched = chap(k, "09-planning-scheduling");
    const money = (x) => L(`${fmt(x)} ${cur}`);
    const pm = (x) => L(`${fmt(x)} PM`);
    const basis = (b) => (b ? t(b) : t(assumed));

    // ---- function-point tables
    const txRows = (type) => fp.tx.filter((x) => x.type === type).map((x, i) => [String(i + 1), t({ ar: x.ar, en: x.en }), `<span class="ltrcell">${k.esc(x.ep)}</span>`, t(CX[x.cx]), String(x.w)]);
    const txTotal = (type) => fp.tx.filter((x) => x.type === type).reduce((s, x) => s + x.w, 0);
    const txTable = (type, id) => {
      const rows = txRows(type);
      if (!rows.length) return k.p({ ar: `لا توجد في هذا النظام معاملات من نوع ${L(type)}.`, en: `The system has no ${type} transactions.` });
      return k.table({
        caption: { ar: `حصر ${t(TYPE[type])}`, en: `Count of ${lcFirst(t(TYPE[type]))}` }, id, cls: rows.length > 12 ? "xs" : "small", widths: ["7%", "37%", "34%", "12%", "10%"],
        head: [{ ar: "م", en: "#" }, { ar: "المعاملة", en: "Transaction" }, { ar: "نقطة الواجهة", en: "Endpoint" }, { ar: "التعقيد", en: "Complexity" }, { ar: "النقاط", en: "Points" }],
        rows: [...rows, ["", `<b>${t({ ar: "الإجمالي", en: "Total" })}</b>`, "", "", `<b>${txTotal(type)}</b>`]],
      });
    };

    // ---- use-case points sketch (Karner): actors and use cases from the model
    // external system via API = simple (1); human via a GUI = complex (3); with no screens a person reaches the system through
    // a client of its API (a protocol): average (2)
    const humanW = SCREENS.length ? 3 : 2;
    const actW = (a) => (a.kind === "system" ? 1 : humanW);
    const UAW = ACTORS.reduce((s, a) => s + actW(a), 0);
    const ucTx = (u) => Math.max(1, (u.fr ?? []).length * 2); // assumed: each linked requirement = two steps (request + response)
    const ucW = (n) => (n <= 3 ? 5 : n <= 7 ? 10 : 15);
    const UUCW = UC.reduce((s, u) => s + ucW(ucTx(u)), 0);
    const UCP = UUCW + UAW; // TCF = ECF = 1 (assumed neutral)
    const ucpHours = UCP * 20;
    // ---- object points sketch: screens and reports
    const reports = API.filter((a) => a.kind === "output").length;
    const OP = SCREENS.length * 2 + reports * 5;

    // ---- effort comparison bars
    const bars = !co ? [] : [
      ...Object.keys(co.basic).map((m, i) => [{ ar: `النموذج الأساسي — ${t(MODE[m])}`, en: `Basic — ${lcFirst(t(MODE[m]))}` }, co.basic[m].E, ["sky", "sand", "rose"][i]]),
      [{ ar: "النموذج المتوسط (EAF)", en: "Intermediate (EAF)" }, co.intermediate.E, "lav"],
      ...(re ? [[{ ar: "بعد تعديل إعادة الاستخدام", en: "Reuse-adjusted" }, re.E, "teal"]] : []),
      ...(st ? [[{ ar: "الطاقة المخططة — أشهر × أفراد", en: "Planned — months × people" }, st.calendarPM, "grey"],
        [{ ar: "الطاقة المخططة — الجهد الفعّال", en: "Planned — effective effort" }, st.effectivePM, "mint"]] : []),
    ];
    const maxE = Math.max(...bars.map((b) => b[1]), 0.1);
    const bw = 400, x0 = 300, rh = 34;
    const barNodes = bars.flatMap(([lab, v, c], i) => [
      { id: `l${i}`, x: 0, y: 6 + i * rh, w: 292, h: 26, shape: "plain", text: lab, fs: 13, align: "start" },
      { id: `b${i}`, x: x0, y: 9 + i * rh, w: Math.max(6, (v / maxE) * bw), h: 20, r: 4, color: c },
    ]);
    const barLabels = bars.map(([, v], i) => ({ x: x0 + Math.max(6, (v / maxE) * bw) + 8, y: 24 + i * rh, text: `${fmt(v)} PM`, anchor: "start" }));
    const ratio = co && st?.effectivePM ? co.intermediate.E / st.effectivePM : 1;
    const gap = ratio > 1.25 ? "over" : ratio < 0.8 ? "under" : "close";

    return [
      k.p({
        ar: `يقدّر هذا الفصل حجم النظام${co ? "، والجهد والزمن والتكلفة اللازمة لتطويره" : ""}. يبدأ التقدير بنقاط الوظائف (Function Points) لأنها تقيس الوظائف من منظور المستخدم ويمكن عدّها من المتطلبات ونموذج البيانات قبل كتابة الكود${co ? "، ثم يُحوَّل الحجم إلى أسطر كود (LOC) ويُغذّى به نموذج التكلفة البنائي (COCOMO) بصيغتيه الأساسية والمتوسطة" : "؛ أما تحويل الحجم إلى أسطر كود وتقدير الجهد بنموذج COCOMO فينتظران اعتماد معامل التحويل"}. وكل رقم في الفصل محسوب من نموذج بيانات المشروع، وتُعلَّم المدخلات المفترضة صراحة.`,
        en: `This chapter estimates the size of the system${co ? " and the effort, time and cost needed to build it" : ""}. Estimation starts with function points, because they measure functionality from the user's point of view and can be counted from the requirements and the data model before code exists. ${co ? "Size is then converted to lines of code (LOC) and fed into the Constructive Cost Model (COCOMO) in its basic and intermediate forms." : "Converting size to lines of code and estimating effort with COCOMO wait for an agreed conversion factor."} Every number in the chapter is computed from the project data model; assumed inputs are marked as such.`,
      }),

      k.section({ ar: "أساليب التقدير المستخدمة", en: "Estimation techniques used" }),
      k.p({
        ar: "تقدير الحجم هو أساس تخطيط الموارد والجدول الزمني وتقدير الجهد والتكلفة ومقارنة البدائل ومتابعة التنفيذ. ويلخص الجدول التالي الأساليب المتاحة ودور كل منها في هذا المشروع.",
        en: "Size estimation is the basis for planning resources and schedule, estimating effort and cost, comparing alternatives and tracking progress. The table summarises the available techniques and the role each one plays here.",
      }),
      k.table({
        caption: { ar: "أساليب التقدير ودورها في المشروع", en: "Estimation techniques and their role in the project" }, id: "c8-techniques", cls: "small", widths: ["18%", "27%", "28%", "27%"],
        head: [{ ar: "الأسلوب", en: "Technique" }, { ar: "المزايا", en: "Advantages" }, { ar: "القيود", en: "Limitations" }, { ar: "الاستخدام هنا", en: "Use in this project" }],
        rows: [
          [{ ar: "<b>أسطر الكود (LOC)</b>", en: "<b>Lines of code (LOC)</b>" }, { ar: "بسيط وسهل الحساب", en: "Simple and easy to compute" }, { ar: "يعتمد على اللغة ولا يتوفر مبكرًا ويتجاهل التعقيد", en: "Language-dependent, unavailable early, ignores complexity" }, co ? { ar: "مشتق من نقاط الوظائف بمعامل تحويل", en: "Derived from function points with a conversion factor" } : plan({ ar: "يُشتق من نقاط الوظائف عند اعتماد معامل التحويل", en: "To be derived from function points once a conversion factor is agreed" })],
          [{ ar: "<b>نقاط الوظائف (FP)</b>", en: "<b>Function points (FP)</b>" }, { ar: "مستقل عن اللغة ومبني على وظائف المستخدم", en: "Language-independent, based on user functionality" }, { ar: "يحتاج معرفة بالمجال وجهدًا في العد", en: "Needs domain knowledge and counting effort" }, { ar: "المقياس الأساسي للحجم", en: "Primary size measure" }],
          [{ ar: "<b>نموذج COCOMO</b>", en: "<b>COCOMO</b>" }, { ar: "تجريبي وسهل التطبيق ومعروف", en: "Empirical, easy to apply, widely known" }, { ar: "معاملاته ثابتة ومعايرته قديمة", en: "Fixed coefficients and an old calibration" }, co ? { ar: "الجهد والزمن وعدد الأفراد", en: "Effort, duration and staffing" } : plan({ ar: "يُطبق عند توفر الحجم بالأسطر", en: "To be applied once the size in lines of code is known" })],
          [{ ar: "<b>رأي الخبراء</b>", en: "<b>Expert judgement</b>" }, { ar: "سريع ويستوعب خصوصية المشروع", en: "Fast; captures project specifics" }, { ar: "ذاتي ويصعب تكراره", en: "Subjective and hard to repeat" }, { ar: "تقييم الخصائص العامة ومحركات التكلفة", en: "Rating system characteristics and cost drivers" }],
          [{ ar: "<b>القياس بالتناظر</b>", en: "<b>Analogy</b>" }, { ar: "يستند إلى مشروعات منفذة مماثلة", en: "Based on similar completed projects" }, { ar: "يحتاج بيانات تاريخية موثوقة", en: "Needs reliable historical data" }, { ar: "للمشروعات القادمة بعد معايرة هذا المشروع", en: "For later projects, once this one is calibrated" }],
        ],
      }),
      D.fig("c8-flow", D.flow([
        { title: { ar: "عدّ المكونات", en: "Count components" }, text: "EI · EO · EQ · ILF · EIF", icon: "doc" },
        { title: { ar: "ترجيح التعقيد", en: "Weight complexity" }, text: { ar: "منخفض / متوسط / مرتفع", en: "Low / Average / High" }, icon: "layers" },
        { title: { ar: "تعديل بالخصائص", en: "Adjust" }, text: "VAF = 0.65 + 0.01 ΣFi", icon: "gear" },
        { title: { ar: "التحويل إلى الحجم", en: "Convert to size" }, text: "FP × LOC/FP", icon: "code" },
        { title: { ar: "الجهد والزمن", en: "Effort and time" }, text: "COCOMO", icon: "target" },
      ], { boxH: 74 }), { caption: { ar: "مسار التقدير من المتطلبات إلى الجهد", en: "Estimation path from requirements to effort" } }),

      k.sub({ ar: "مقاييس حجم أخرى: نقاط الكائنات ونقاط حالات الاستخدام", en: "Other size measures: object points and use-case points" }),
      k.p({
        ar: `تقيس نقاط الكائنات (Object Points) الحجم بعدد الشاشات والتقارير والمكونات المكتوبة بلغات الجيل الثالث مرجّحة بتعقيدها، وتناسب التطوير السريع المعتمد على أدوات البناء. أما نقاط حالات الاستخدام (Use-Case Points) فتُحسب من أوزان الفاعلين وحالات الاستخدام ثم تُعدَّل بالعوامل التقنية والبيئية: ${L("UCP = (UUCW + UAW) × TCF × ECF")}. ويعرض الجدول التالي تطبيقًا تقريبيًا للأسلوبين على نموذج هذا المشروع للمقارنة فقط.`,
        en: "Object points measure size by the number of screens, reports and third-generation-language components, weighted by complexity; they suit rapid development with builder tools. Use-case points are computed from actor and use-case weights and adjusted by technical and environmental factors: UCP = (UUCW + UAW) × TCF × ECF. The table applies both measures roughly to this project's model, for comparison only.",
      }),
      k.table({
        caption: { ar: "تطبيق تقريبي لنقاط الكائنات ونقاط حالات الاستخدام", en: "Rough object-point and use-case-point counts" }, id: "c8-altsize", cls: "small", widths: ["30%", "40%", "12%", "18%"],
        head: [{ ar: "المقياس", en: "Measure" }, { ar: "طريقة العد", en: "How it is counted" }, { ar: "القيمة", en: "Value" }, { ar: "الأساس", en: "Basis" }],
        rows: [
          [{ ar: "وزن الفاعلين (UAW)", en: "Actor weight (UAW)" }, SCREENS.length ? { ar: `${arN(ACTORS.length, "فاعل", "فاعلين", "فاعلًا")}: النظام الخارجي = 1، المستخدم عبر واجهة رسومية = 3`, en: `${ACTORS.length} actors: external system = 1, human through a GUI = 3` } : { ar: `${arN(ACTORS.length, "فاعل", "فاعلين", "فاعلًا")}: النظام الخارجي = 1، المستخدم عبر عميل للواجهة البرمجية = 2`, en: `${ACTORS.length} actors: external system = 1, human through an API client = 2` }, String(UAW), t(assumed)],
          [{ ar: "وزن حالات الاستخدام (UUCW)", en: "Use-case weight (UUCW)" }, { ar: `${arN(UC.length, "حالة", "حالات")}؛ خطوتان لكل متطلب مرتبط؛ بسيطة 5 ومتوسطة 10 ومعقدة 15`, en: `${UC.length} use cases; two steps per linked requirement; simple 5, average 10, complex 15` }, String(UUCW), t(assumed)],
          [{ ar: "نقاط حالات الاستخدام (UCP)", en: "Use-case points (UCP)" }, { ar: `بعوامل تقنية وبيئية محايدة (1.0)؛ ${L("20")} ساعة لكل نقطة`, en: "With neutral technical and environmental factors (1.0); 20 hours per point" }, L(`${UCP} (${fmt(ucpHours)} h)`), t(illustrative)],
          ...(OP ? [[{ ar: "نقاط الكائنات (OP)", en: "Object points (OP)" }, { ar: `${[SCREENS.length && `${arN(SCREENS.length, "شاشة", "شاشات")} × 2`, reports && `${arN(reports, "تقرير", "تقارير", "تقريرًا")} × 5`].filter(Boolean).join(" + ")} (تعقيد متوسط)`, en: `${[SCREENS.length && `${SCREENS.length} screen${SCREENS.length === 1 ? "" : "s"} × 2`, reports && `${reports} report${reports === 1 ? "" : "s"} × 5`].filter(Boolean).join(" + ")} (average complexity)` }, String(OP), t(illustrative)]] : []),
        ],
      }),

      k.section({ ar: "تحليل نقاط الوظائف", en: "Function point analysis" }),
      k.p({
        ar: `يتبع العدّ منهجية IFPUG: تُحصى الملفات المنطقية الداخلية من جداول نموذج البيانات، وملفات الواجهة الخارجية من البيانات التي يقرؤها النظام من أنظمة لا يديرها، والمعاملات من نقاط الواجهة البرمجية؛ فالطلب الذي يغيّر البيانات مدخل خارجي، والذي يُنتج بيانات مشتقة أو تقريرًا مخرج خارجي، والاسترجاع المباشر استعلام خارجي. ويوضح الجدول أوزان التعقيد المعيارية.`,
        en: "The count follows the IFPUG method: internal logical files come from the tables of the data model, external interface files from data the system reads from systems it does not maintain, and transactions from the API endpoints. A request that changes data is an external input, one that produces derived data or a report is an external output, and a plain retrieval is an external inquiry. The table gives the standard complexity weights.",
      }),
      k.table({
        caption: { ar: "أوزان تعقيد مكونات نقاط الوظائف", en: "Function-point complexity weights" }, id: "c8-weights", widths: ["46%", "18%", "18%", "18%"],
        head: [{ ar: "المكوّن", en: "Component" }, t(CX.L), t(CX.A), t(CX.H)],
        rows: ["EI", "EO", "EQ", "ILF", "EIF"].map((ty) => [t(TYPE[ty]), String(fp.weights[ty].L), String(fp.weights[ty].A), String(fp.weights[ty].H)]),
      }),

      k.sub({ ar: "الملفات المنطقية الداخلية وملفات الواجهة الخارجية", en: "Internal logical files and external interface files" }),
      k.p({
        ar: `يُحدَّد تعقيد الملف من عدد أنواع السجلات (RET) وعدد عناصر البيانات (DET). ويضم النظام ${arN(fp.ilf.length, "ملفًا منطقيًا داخليًا", "ملفات منطقية داخلية", "ملفًا منطقيًا داخليًا")}${fp.eif.length ? ` و${arN(fp.eif.length, "ملف واجهة خارجية", "ملفات واجهة خارجية", "ملف واجهة خارجية")}` : ""}.`,
        en: `A file's complexity is set by its record element types (RET) and data element types (DET). The system has ${fp.ilf.length} internal logical file${fp.ilf.length === 1 ? "" : "s"}${fp.eif.length ? ` and ${fp.eif.length} external interface file${fp.eif.length === 1 ? "" : "s"}` : ""}.`,
      }),
      k.table({
        caption: { ar: "الملفات المنطقية الداخلية (ILF)", en: "Internal logical files (ILF)" }, id: "c8-ilf", cls: fp.ilf.length > 12 ? "xs" : "small", widths: ["30%", "30%", "9%", "9%", "12%", "10%"],
        head: [{ ar: "الملف المنطقي", en: "Logical file" }, { ar: "الجداول", en: "Tables" }, "RET", "DET", { ar: "التعقيد", en: "Complexity" }, { ar: "النقاط", en: "Points" }],
        rows: [...fp.ilf.map((f) => [t({ ar: f.ar, en: f.en }), `<span class="ltrcell">${k.esc(f.tables.join(", "))}</span>`, String(f.ret), String(f.det), t(CX[f.cx]), String(f.w)]),
          [`<b>${t({ ar: "الإجمالي", en: "Total" })}</b>`, "", "", "", "", `<b>${fp.ilf.reduce((s, f) => s + f.w, 0)}</b>`]],
      }),
      fp.eif.length ? k.table({
        caption: { ar: "ملفات الواجهة الخارجية (EIF)", en: "External interface files (EIF)" }, id: "c8-eif", cls: "small", widths: ["50%", "10%", "10%", "15%", "15%"],
        head: [{ ar: "الملف", en: "File" }, "RET", "DET", { ar: "التعقيد", en: "Complexity" }, { ar: "النقاط", en: "Points" }],
        rows: fp.eif.map((f) => [t({ ar: f.ar, en: f.en }), String(f.ret), String(f.det), t(CX[f.cx]), String(f.w)]),
      }) : k.p({ ar: "لا يقرأ النظام بيانات من أنظمة خارجية لا يديرها؛ فلا توجد ملفات واجهة خارجية.", en: "The system reads no data from systems it does not maintain, so there are no external interface files." }),

      k.sub({ ar: "المعاملات: المدخلات والمخرجات والاستعلامات", en: "Transactions: inputs, outputs and inquiries" }),
      k.p({
        ar: `تُعدّ المعاملات من ${arN(API.length, "نقطة واجهة برمجية", "نقاط واجهة برمجية", "نقطة واجهة برمجية")}${iface ? ` مذكورة في ${iface}` : ""}؛ وتُستبعد المسارات المكررة لنفس المعاملة. ويُحدَّد تعقيد كل معاملة من عدد الملفات المرجعية وعناصر البيانات التي تعالجها.`,
        en: `Transactions are counted from the ${API.length} API endpoint${API.length === 1 ? "" : "s"}${iface ? ` listed in ${iface}` : " of the system"}; duplicate routes for the same transaction are left out. Each transaction's complexity follows from the files it references and the data elements it handles.`,
      }),
      txTable("EI", "c8-ei"), txTable("EO", "c8-eo"), txTable("EQ", "c8-eq"),

      k.sub({ ar: "نقاط الوظائف غير المعدلة", en: "Unadjusted function points" }),
      k.table({
        caption: { ar: "ملخص نقاط الوظائف غير المعدلة (UFP)", en: "Summary of unadjusted function points (UFP)" }, id: "c8-ufp", widths: ["40%", "12%", "12%", "12%", "24%"],
        head: [{ ar: "المكوّن", en: "Component" }, t(CX.L), t(CX.A), t(CX.H), { ar: "النقاط", en: "Points" }],
        rows: [...fp.summary.map((s) => [t(TYPE[s.type]), String(s.L), String(s.A), String(s.H), String(s.total)]),
          [`<b>UFP</b>`, "", "", "", `<b>${fp.UFP}</b>`]],
      }),

      k.sub({ ar: "الخصائص العامة للنظام ومعامل الضبط", en: "General system characteristics and value adjustment factor" }),
      k.p({
        ar: `تُقيَّم الخصائص العامة الأربع عشرة للنظام من 0 (لا تأثير) إلى 5 (تأثير جوهري)، ثم يُحسب معامل الضبط ${L("VAF = 0.65 + 0.01 × ΣFi")}. أساس التقييم: ${basis(AS.gsc?.basis)}${AS.gsc ? "" : "، بتقييم اسمي 3 لكل خاصية"}.`,
        en: `The fourteen general system characteristics are rated from 0 (no influence) to 5 (essential), and the value adjustment factor is VAF = 0.65 + 0.01 × ΣFi. Basis of the ratings: ${basis(AS.gsc?.basis)}${AS.gsc ? "" : ", with a nominal rating of 3 for every characteristic"}.`,
      }),
      k.table({
        caption: { ar: "تقييم الخصائص العامة للنظام", en: "Rating of the general system characteristics" }, id: "c8-gsc", cls: "small", widths: ["8%", "72%", "20%"],
        head: [{ ar: "م", en: "#" }, { ar: "الخاصية", en: "Characteristic" }, { ar: "التقييم (0–5)", en: "Rating (0–5)" }],
        rows: [...fp.gsc.map((g, i) => [String(i + 1), t({ ar: g.ar, en: g.en }), String(g.f)]), ["", `<b>ΣFi</b>`, `<b>${fp.sumF}</b>`]],
      }),
      D.fig("c8-fp-formula", D.formula(`FP = UFP × VAF = ${fp.UFP} × ${fp.VAF} = <b>${fmt(fp.FP)}</b>`,
        { ar: `حيث ${L(`VAF = 0.65 + 0.01 × ${fp.sumF} = ${fp.VAF}`)}`, en: `where VAF = 0.65 + 0.01 × ${fp.sumF} = ${fp.VAF}` }),
        { caption: { ar: "حساب نقاط الوظائف المعدلة", en: "Adjusted function points" } }),

      k.section({ ar: "التحويل إلى أسطر الكود", en: "Conversion to lines of code" }),
      ...(fp.LOC ? [
        k.p({
          ar: `يُحوَّل الحجم الوظيفي إلى أسطر كود بمعامل تحويل (gearing factor) يعبّر عن متوسط عدد الأسطر لكل نقطة وظيفة في لغات المشروع: ${L(`LOC = ${fmt(fp.FP)} × ${fp.locPerFp} ≈ ${fmt(fp.LOC)}`)} سطرًا، أي ${L(`${fp.KLOC} KLOC`)}. أساس المعامل: ${basis(AS.locPerFp?.basis)}. ويتأثر هذا الرقم كثيرًا باللغة وأطر العمل، لذا يُعامل كتقدير وسيط لا كقياس.`,
          en: `Functional size is converted to code size with a gearing factor, the average number of lines per function point in the project's languages: LOC = ${fmt(fp.FP)} × ${fp.locPerFp} ≈ ${fmt(fp.LOC)} lines, i.e. ${fp.KLOC} KLOC. Basis of the factor: ${basis(AS.locPerFp?.basis)}. The figure depends heavily on language and frameworks, so it is an intermediate estimate, not a measurement.`,
        }),
      ] : [
        k.p({
          ar: "يُحوَّل الحجم الوظيفي إلى أسطر كود بمعامل تحويل (gearing factor) يعبّر عن متوسط عدد الأسطر لكل نقطة وظيفة في لغات المشروع. ولم يُعتمد هذا المعامل بعد، فلا يعرض الفصل حجمًا بالأسطر ولا تقديرًا للجهد أو التكلفة.",
          en: "Functional size is converted to code size with a gearing factor, the average number of lines per function point in the project's languages. No factor has been agreed yet, so the chapter gives no size in lines of code and no effort or cost estimate.",
        }),
        k.tbd({ ar: "حدد معامل التحويل (ASSUMPTIONS.locPerFp) وأساسه، ليُحسب الحجم بالأسطر وتقدير COCOMO.", en: "Set the gearing factor (ASSUMPTIONS.locPerFp) and its basis, so that the size in lines of code and the COCOMO estimate can be computed." }),
      ]),
      D.fig("c8-size-tiles", D.tiles([
        { value: String(fp.UFP), label: { ar: "نقاط غير معدلة", en: "unadjusted FP" } },
        { value: String(fp.VAF), label: { ar: "معامل الضبط", en: "adjustment factor" } },
        { value: fmt(fp.FP), label: { ar: "نقاط وظائف معدلة", en: "adjusted FP" } },
        ...(fp.LOC ? [{ value: fmt(fp.LOC), label: { ar: "سطر كود (تقديري)", en: "lines of code (est.)" } }] : []),
      ]), { caption: { ar: "نتائج تقدير الحجم", en: "Size estimation results" } }),

      ...(!co ? [] : [
      k.section({ ar: "نموذج COCOMO الأساسي", en: "Basic COCOMO" }),
      k.p({
        ar: `يقدّر النموذج الأساسي الجهد بالأشخاص-شهور ${L("E = a × KLOC^b")} والزمن بالأشهر ${L("T = c × E^d")} وعدد الأفراد ${L("S = E / T")}، بمعاملات تختلف باختلاف نمط المشروع. وصُنِّف هذا المشروع على النمط «${t(MODE[mode])}»، ويعرض الجدول الأنماط الثلاثة للمقارنة.`,
        en: `The basic model estimates effort in person-months E = a × KLOC^b, duration in months T = c × E^d and staffing S = E / T, with coefficients that depend on the project mode. This project is classed as "${t(MODE[mode])}"; the table shows all three modes for comparison.`,
      }),
      k.table({
        caption: { ar: "تقدير COCOMO الأساسي للأنماط الثلاثة", en: "Basic COCOMO estimate for the three modes" }, id: "c8-basic", cls: "small", widths: ["16%", "30%", "9%", "9%", "12%", "12%", "12%"],
        head: [{ ar: "النمط", en: "Mode" }, { ar: "الخصائص", en: "Characteristics" }, "a / b", "c / d", { ar: "الجهد (PM)", en: "Effort (PM)" }, { ar: "الزمن (شهر)", en: "Time (months)" }, { ar: "الأفراد", en: "Staff" }],
        rows: Object.entries(co.basic).map(([m, v]) => [`${m === mode ? "<b>" : ""}${t(MODE[m])}${m === mode ? "</b>" : ""}`, t(MODE_DESC[m]), `${v.a} / ${v.b}`, `${v.c} / ${v.d}`, fmt(v.E), fmt(v.T), fmt(v.staff)]),
      }),

      k.section({ ar: "نموذج COCOMO المتوسط", en: "Intermediate COCOMO" }),
      k.p({
        ar: `يضرب النموذج المتوسط الجهد الاسمي ${L(`E = ${co.intermediate.a} × KLOC^${co.intermediate.b}`)} في معامل ضبط الجهد (EAF)، وهو حاصل ضرب خمسة عشر محركًا للتكلفة في أربع فئات: المنتج والحاسب والأفراد والمشروع. وقيم المضاعفات من جداول COCOMO 81، أما التقييم فتقدير الفريق.`,
        en: `The intermediate model multiplies the nominal effort E = ${co.intermediate.a} × KLOC^${co.intermediate.b} by the effort adjustment factor (EAF), the product of fifteen cost drivers in four groups: product, computer, personnel and project. Multiplier values are those of the COCOMO 81 tables; the ratings are the team's judgement.`,
      }),
      k.table({
        caption: { ar: "محركات التكلفة ومعامل ضبط الجهد", en: "Cost drivers and effort adjustment factor" }, id: "c8-drivers", cls: "xs", widths: ["12%", "48%", "22%", "18%"],
        head: [{ ar: "المحرك", en: "Driver" }, { ar: "الوصف", en: "Description" }, { ar: "التقييم", en: "Rating" }, { ar: "المضاعف", en: "Multiplier" }],
        rows: [...co.drivers.map((d) => [d.id, t({ ar: d.ar, en: d.en }), t(RATING[d.rating] ?? { ar: d.rating, en: d.rating }), d.m.toFixed(2)]), ["", `<b>EAF</b>`, "", `<b>${co.EAF}</b>`]],
      }),
      D.fig("c8-int-tiles", tiles([
        { value: fmt(co.intermediate.Enom), label: { ar: "الجهد الاسمي (PM)", en: "nominal effort (PM)" } },
        { value: String(co.EAF), label: "EAF" },
        { value: fmt(co.intermediate.E), label: { ar: "الجهد المعدل (PM)", en: "adjusted effort (PM)" } },
        { value: fmt(co.intermediate.T), label: { ar: "الزمن (شهر)", en: "duration (months)" } },
        { value: fmt(co.intermediate.staff), label: { ar: "متوسط الأفراد", en: "average staff" } },
      ]), { caption: { ar: "نتائج COCOMO المتوسط", en: "Intermediate COCOMO results" } }),

      ...(re ? [
        k.section({ ar: "التقدير بعد تعديل إعادة الاستخدام", en: "Reuse-adjusted estimate" }),
        k.p({
          ar: `يُعدَّل الحجم عند إعادة استخدام كود قائم بمعامل التكييف ${L("AAF = 0.4 DM + 0.3 CM + 0.3 IM")}، حيث DM نسبة تعديل التصميم وCM نسبة تعديل الكود وIM نسبة جهد التكامل؛ ثم ${L("EKLOC = KLOC × (new + adapted × AAF)")}. القيم المستخدمة مفترضة.`,
          en: "When existing code is reused, size is adjusted with the adaptation factor AAF = 0.4 DM + 0.3 CM + 0.3 IM, where DM is the share of design modified, CM the share of code modified and IM the share of integration effort; then EKLOC = KLOC × (new + adapted × AAF). The values used are assumed.",
        }),
        k.table({
          caption: { ar: "حساب الحجم المكافئ مع إعادة الاستخدام", en: "Equivalent size with reuse" }, id: "c8-reuse", cls: "small", widths: ["60%", "20%", "20%"],
          head: [{ ar: "البند", en: "Item" }, { ar: "القيمة", en: "Value" }, { ar: "الأساس", en: "Basis" }],
          rows: [
            [{ ar: "نسبة الكود الجديد / المكيَّف", en: "New / adapted share" }, L(`${re.newShare} / ${re.adaptedShare}`), t(assumed)],
            ["DM / CM / IM", L(`${re.DM} / ${re.CM} / ${re.IM}`), t(assumed)],
            ["AAF", String(re.AAF), { ar: "محسوب", en: "computed" }],
            ["EKLOC", String(re.EKLOC), { ar: "محسوب", en: "computed" }],
            [{ ar: "الجهد / الزمن / الأفراد", en: "Effort / time / staff" }, L(`${fmt(re.E)} PM / ${fmt(re.T)} / ${fmt(re.staff)}`), { ar: "محسوب", en: "computed" }],
          ],
        }),
      ] : []),

      k.section({ ar: "تقدير التكلفة", en: "Cost estimate" }),
      ...(!co.cost ? [
        k.p({ ar: "تُحسب التكلفة بضرب الجهد في تكلفة الشخص-شهر المحمّلة، ولم تُحدد هذه التكلفة بعد.", en: "Cost is effort multiplied by the loaded cost of one person-month, which has not been set yet." }),
        k.tbd({ ar: "حدد تكلفة الشخص-شهر وعملتها وأساسها (ASSUMPTIONS.costPerPM) ليُحسب تقدير التكلفة.", en: "Set the cost of one person-month, its currency and basis (ASSUMPTIONS.costPerPM) to compute the cost estimate." }),
      ] : [
      k.p({
        ar: `تُحسب التكلفة بضرب الجهد في تكلفة الشخص-شهر المحمّلة (${money(co.costPerPM)}، ${basis(AS.costPerPM?.basis)}). ولا تشمل الأرقام تكاليف الاستضافة والتراخيص والخدمات الخارجية، وتُضاف عند إعداد الموازنة.`,
        en: `Cost is effort multiplied by the loaded cost of one person-month (${money(co.costPerPM)}; ${basis(AS.costPerPM?.basis)}). The figures exclude hosting, licences and external services, which are added when the budget is prepared.`,
      }),
      k.table({
        caption: { ar: "تقدير تكلفة التطوير", en: "Development cost estimate" }, id: "c8-cost", widths: ["46%", "18%", "36%"],
        head: [{ ar: "الأساس", en: "Basis" }, { ar: "الجهد (PM)", en: "Effort (PM)" }, { ar: "التكلفة", en: "Cost" }],
        rows: [
          [{ ar: `النموذج الأساسي — ${t(MODE[mode])}`, en: `Basic COCOMO — ${lcFirst(t(MODE[mode]))}` }, fmt(co.basic[mode].E), money(co.cost.basic)],
          [{ ar: "النموذج المتوسط", en: "Intermediate COCOMO" }, fmt(co.intermediate.E), money(co.cost.intermediate)],
          ...(re ? [[{ ar: "بعد تعديل إعادة الاستخدام", en: "Reuse-adjusted" }, fmt(re.E), money(Math.round(re.E * co.costPerPM))]] : []),
        ],
      }),
      ]),
      ]), // end COCOMO

      ...(!(co && st) ? [] : [

      k.section({ ar: "مقارنة التقدير بالطاقة المخططة للفريق", en: "Estimates compared with planned staffing" }),
      k.p({
        ar: `يملك الفريق ${arN(st.team, "فرد", "أفراد", "فردًا")} لمدة ${fmt(st.months)} شهرًا (من الجدول الزمني${sched ? ` في ${sched}` : ""})، أي ${fmt(st.calendarPM)} شخص-شهر تقويمي، وبنسبة تفرغ ${Math.round(st.availability * 100)}% يصبح الجهد الفعّال ${fmt(st.effectivePM)} شخص-شهر (${basis(AS.team?.basis)}). ${{
          over: `ويزيد تقدير النموذج المتوسط (${pm(co.intermediate.E)}) على هذه الطاقة بنسبة ${Math.round((ratio - 1) * 100)}%؛ فإما أن يُقلَّص النطاق، أو يُمدَّد الجدول، أو تُزاد نسبة التفرغ.`,
          under: `ويقل تقدير النموذج المتوسط (${pm(co.intermediate.E)}) عن هذه الطاقة؛ ويمثل الفرق هامشًا للمخاطر وإعادة العمل.`,
          close: `ويقارب تقدير النموذج المتوسط (${pm(co.intermediate.E)}) هذه الطاقة، فالخطة متسقة مع التقدير.`,
        }[gap]}`,
        en: `The team has ${st.team} people for ${fmt(st.months)} months (from the schedule${sched ? ` in ${sched}` : ""}), i.e. ${fmt(st.calendarPM)} calendar person-months; at ${Math.round(st.availability * 100)}% availability the effective effort is ${fmt(st.effectivePM)} person-months (${basis(AS.team?.basis)}). ${{
          over: `The intermediate estimate (${fmt(co.intermediate.E)} PM) exceeds this capacity by ${Math.round((ratio - 1) * 100)}%: the scope must shrink, the schedule stretch or availability rise.`,
          under: `The intermediate estimate (${fmt(co.intermediate.E)} PM) is below this capacity; the difference is a reserve for risk and rework.`,
          close: `The intermediate estimate (${fmt(co.intermediate.E)} PM) is close to this capacity, so the plan is consistent with the estimate.`,
        }[gap]}`,
      }),
      D.fig("c8-compare", D.graph({ w: 800, h: 12 + bars.length * rh, nodes: barNodes, labels: barLabels, maxH: 120 }),
        { caption: { ar: "الجهد المقدَّر مقارنة بالطاقة المخططة (شخص-شهر)", en: "Estimated effort compared with planned capacity (person-months)" } }),
      k.note({
        ar: "صُمِّم نموذج COCOMO 81 على شهر عمل كامل (نحو 152 ساعة) ودورة تطوير موثقة بالكامل؛ لذا تختلف نتائجه عن فرق التفرغ الجزئي أو التي تعتمد على أطر عمل جاهزة. والمقارنة هنا لاكتشاف الفجوة مبكرًا، لا للحكم على أحد الرقمين.",
        en: "COCOMO 81 assumes full-time person-months (about 152 hours) and a fully documented development cycle, so its results differ for part-time teams or teams that build on ready-made frameworks. The comparison is here to expose a gap early, not to declare one figure right.",
      }),
      ]),

      k.section({ ar: "دروس للتقديرات القادمة", en: "Lessons for future estimates" }),
      k.p({
        ar: "يوصى بالممارسات التالية لتحسين دقة التقديرات في بقية المشروع وفي المشروعات القادمة:",
        en: "The following practices are recommended to make the estimates more accurate for the rest of the project and for later projects:",
      }),
      k.list([
        { ar: "يُسجَّل الجهد الفعلي لكل نشاط أسبوعيًا، ليُعاد حساب الإنتاجية (نقطة وظيفة لكل شخص-شهر) في نهاية المشروع.", en: "Actual effort per activity is recorded weekly, so productivity (function points per person-month) can be recalculated at the end." },
        { ar: "يُعاد العدّ عند كل تغيير معتمد في النطاق، ويُقارن الحجم الجديد بخط الأساس.", en: "The count is repeated for every approved scope change and compared with the baseline." },
        { ar: "تُستبدل القيم المفترضة (معامل التحويل وتكلفة الشخص-شهر والتقييمات) بقيم مقيسة من هذا المشروع لمعايرة التقديرات اللاحقة.", en: "Assumed values (gearing factor, cost per person-month, ratings) are replaced by values measured on this project to calibrate later estimates." },
        { ar: "يُستخدم أكثر من أسلوب تقدير، ويُحقَّق في أي فرق يتجاوز 25% بينها.", en: "More than one technique is used, and any difference above 25% between them is investigated." },
      ].map(plan)),
    ];
  },
};
