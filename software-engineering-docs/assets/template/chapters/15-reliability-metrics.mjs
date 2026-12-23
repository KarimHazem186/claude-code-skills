// Chapter 15 — Reliability and software metrics. Built from N.reliability, N.availability, N.growth (ASSUMPTIONS.reliability /
// availabilityTarget / growth), N.halstead + ASSUMPTIONS.codeSample, N.fp, N.vg, N.quality and the NFR registry.
// A writer customises: real MTTF/MTTR and defect counts in ASSUMPTIONS once measured (the "assumed" markers then go),
// the monitoring tools table (MONITOR below) to the project's actual stack. Its status column reads PRACTICES (monitoring,
// structuredLogs, backups): a category the project does not have is shown as recommended, never as running.
import { makeDiag } from "../diag.mjs";
import { ASSUMPTIONS as AS, N, NFR } from "../data/model.mjs";
import { arN, assumed, chap, evidenceOf, fmt, has, illustrative, NFRCAT, plan, T } from "./_lib.mjs";

// GQM question and SLI per NFR category (the metric itself is the NFR's measure).
const GQM = {
  performance: { q: { ar: "هل يستجيب النظام بالسرعة المطلوبة تحت الحمل المتوقع؟", en: "Does the system respond fast enough under the expected load?" }, sli: { ar: "زمن الاستجابة (النسبة المئوية 95)", en: "Response time (95th percentile)" } },
  availability: { q: { ar: "هل الخدمة متاحة حين يحتاجها المستخدمون؟", en: "Is the service available when users need it?" }, sli: { ar: "نسبة الطلبات الناجحة إلى الكلية", en: "Successful requests / all requests" } },
  reliability: { q: { ar: "كم مرة يخفق النظام وكم يستغرق إصلاحه؟", en: "How often does the system fail and how long does repair take?" }, sli: { ar: "عدد الإخفاقات ومتوسط زمن الإصلاح", en: "Failure count and mean time to repair" } },
  security: { q: { ar: "هل تمنع الضوابط الوصول غير المصرح به؟", en: "Do the controls prevent unauthorised access?" }, sli: { ar: "محاولات الوصول المرفوضة والثغرات المفتوحة", en: "Rejected access attempts and open vulnerabilities" } },
  usability: { q: { ar: "هل ينجز المستخدمون مهامهم دون مساعدة؟", en: "Do users complete their tasks unaided?" }, sli: { ar: "نسبة إتمام المهام وزمنها", en: "Task completion rate and time" } },
  compatibility: { q: { ar: "هل يعمل النظام على البيئات المستهدفة؟", en: "Does the system work on the target environments?" }, sli: { ar: "نسبة البيئات التي تجتاز الاختبار", en: "Share of environments passing the test" } },
  maintainability: { q: { ar: "هل يسهل تعديل النظام دون آثار جانبية؟", en: "Can the system be changed without side effects?" }, sli: { ar: "زمن إنجاز التغيير ونسبة الانحدار", en: "Change lead time and regression rate" } },
  portability: { q: { ar: "هل ينتقل النظام إلى بيئة جديدة بجهد محدود؟", en: "Does the system move to a new environment with limited effort?" }, sli: { ar: "زمن إعداد بيئة جديدة", en: "Time to set up a new environment" } },
  scalability: { q: { ar: "هل يتحمل النظام نمو الاستخدام؟", en: "Does the system absorb growth in use?" }, sli: { ar: "الإنتاجية عند ضعف الحمل", en: "Throughput at double the load" } },
  accessibility: { q: { ar: "هل يستطيع جميع المستخدمين استخدام الواجهة؟", en: "Can every user operate the interface?" }, sli: { ar: "مخالفات معايير الإتاحة", en: "Accessibility-standard violations" } },
  legal: { q: { ar: "هل يلتزم النظام بالمتطلبات القانونية؟", en: "Does the system meet its legal obligations?" }, sli: { ar: "بنود الامتثال المستوفاة", en: "Compliance items satisfied" } },
};
// Monitoring tool categories (generic; replace the examples with what the project actually runs). The first element is
// the PRACTICES key that says whether the project has it.
const MONITOR = [
  ["monitoring", { ar: "مراقبة التوافر", en: "Uptime monitoring" }, { ar: "فحص دوري لنقطة صحة الخدمة من خارج الخادم وتنبيه فوري عند الإخفاق", en: "Periodic external check of a health endpoint with an immediate alert on failure" }, { ar: "الإتاحة", en: "Availability" }],
  ["monitoring", { ar: "تتبع الأخطاء", en: "Error tracking" }, { ar: "تجميع الاستثناءات في الخادم والواجهة مع سياق الطلب", en: "Collects server and client exceptions with request context" }, { ar: "الاعتمادية", en: "Reliability" }],
  ["monitoring", { ar: "مقاييس الأداء", en: "Performance metrics" }, { ar: "زمن الاستجابة ومعدل الطلبات والأخطاء لكل نقطة واجهة", en: "Latency, request and error rate per endpoint" }, { ar: "الأداء", en: "Performance" }],
  ["structuredLogs", { ar: "السجلات المركزية", en: "Central logs" }, { ar: "سجلات منظمة بلا بيانات شخصية، مع مدة احتفاظ محددة", en: "Structured logs without personal data, with a set retention period" }, { ar: "التشخيص والتدقيق", en: "Diagnosis and audit" }],
  ["backups", { ar: "النسخ الاحتياطي", en: "Backups" }, { ar: "نسخ يومية لقاعدة البيانات مع اختبار استعادة دوري", en: "Daily database backups with a periodic restore test" }, { ar: "الاستمرارية", en: "Continuity" }],
];
const STATUS = { done: { ar: "قائم", en: "In place", cls: "lo" }, plan: { ar: "موصى به", en: "Recommended", cls: "md" } };
// Bands for the Halstead / McCabe reading: V(G) ≤ 10 simple, 11–20 moderate, > 20 complex; difficulty D ≤ 15 low,
// ≤ 30 moderate, above high (small functions usually score 5–15); volume V ≤ 1000 bits small for one function, ≤ 4000 moderate, above large.
const band = (x, lo, hi) => (x <= lo ? 0 : x <= hi ? 1 : 2);

export default {
  title: { ar: "الاعتمادية ومقاييس البرمجيات", en: "Reliability and Software Metrics" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr;
    const R = N.reliability, AV = N.availability ?? [], G = N.growth, H = N.halstead, VG = N.vg, Q = N.quality, FP = N.fp;
    const nb = (s) => `<bdi dir="ltr" class="nw">${s}</bdi>`;
    const cell = (s) => `<span class="ltrcell">${s}</span>`;
    const COMPUTED = { ar: "محسوب", en: "computed" };
    const ASM = { ar: `<b>${assumed.ar}</b>`, en: `<b>${assumed.en}</b>` };
    const target = AV.find((a) => a.target);
    // defect counts: compute.mjs falls back to illustrative 40/3 when ASSUMPTIONS.defects is missing. They are shown (and
    // marked illustrative) only beside an estimate that gives a defect density; with no defects and no size, nothing is shown.
    const realQ = Q && (AS.defects || Q.DD != null) ? Q : null;
    const KLOC = FP?.KLOC ?? null;
    const availNfr = NFR.find((n) => n.cat === "availability");
    const out = [];

    out.push(k.p({
      ar: "يتناول هذا الفصل قياس المنتج: الاعتمادية والإتاحة ونماذج نمو الاعتمادية أولًا، ثم أنواع مقاييس البرمجيات، ومقاييس الحجم والتعقيد، وخطة قياس مبنية على منهج الهدف – السؤال – المقياس، وأخيرًا مؤشرات مستوى الخدمة والمراقبة للتشغيل.",
      en: "This chapter covers product measurement: reliability, availability and reliability-growth models first, then the kinds of software metric, size and complexity measures, a measurement plan built on the Goal–Question–Metric approach, and finally service levels and monitoring for operation.",
    }));

    // ---------------------------------------------------------------- Reliability
    out.push(k.section({ ar: "اعتمادية البرمجيات", en: "Software reliability" }));
    out.push(k.p({
      ar: "اعتمادية البرمجيات هي احتمال أن يعمل البرنامج دون إخفاق مدة محددة في بيئة تشغيل محددة. وتختلف عن اعتمادية العتاد في أن البرمجيات لا تبلى؛ فالإخفاق ينتج عن عيوب كامنة تظهر حين يصل التنفيذ إليها، ولذلك تتحسن الاعتمادية بإزالة العيوب لا بمرور الزمن. وبافتراض معدل إخفاق ثابت (التوزيع الأسي) تُستخدم العلاقات التالية:",
      en: "Software reliability is the probability that the software operates without failure for a specified period in a specified environment. Unlike hardware, software does not wear out: failures come from latent faults that show when execution reaches them, so reliability improves by removing faults, not with time. Assuming a constant failure rate (exponential distribution), the following relations apply:",
    }));
    out.push(D.formula("R(t) = e<sup>−λt</sup> &nbsp;·&nbsp; λ = 1 / MTTF", { ar: "R(t): احتمال عدم الإخفاق حتى الزمن t؛ λ: معدل الإخفاق؛ MTTF: متوسط الزمن حتى الإخفاق", en: "R(t): probability of no failure up to time t; λ: failure rate; MTTF: mean time to failure" }));
    out.push(D.formula("MTBF = MTTF + MTTR &nbsp;·&nbsp; A = MTTF / (MTTF + MTTR)", { ar: "MTTR: متوسط زمن الإصلاح؛ MTBF: متوسط الزمن بين الإخفاقات؛ A: الإتاحة", en: "MTTR: mean time to repair; MTBF: mean time between failures; A: availability" }));
    if (R) {
      const basis = AS.reliability?.basis ? t(AS.reliability.basis) : t(assumed);
      out.push(k.table({
        caption: { ar: "قيم الاعتمادية للنظام", en: "Reliability values for the system" }, id: "c15-rel", cls: "small", widths: ["30%", "28%", "18%", "24%"],
        head: [{ ar: "المقياس", en: "Measure" }, { ar: "الحساب", en: "Calculation" }, { ar: "القيمة", en: "Value" }, { ar: "الأساس", en: "Basis" }],
        rows: [
          [{ ar: `متوسط الزمن حتى الإخفاق ${nb("MTTF")}`, en: "Mean time to failure (MTTF)" }, { ar: "مُدخل", en: "input" }, cell(`${fmt(R.MTTF)} h`), basis],
          [{ ar: `متوسط زمن الإصلاح ${nb("MTTR")}`, en: "Mean time to repair (MTTR)" }, { ar: "مُدخل", en: "input" }, cell(`${fmt(R.MTTR)} h`), basis],
          [{ ar: "معدل الإخفاق λ", en: "Failure rate λ" }, cell(`1 / ${fmt(R.MTTF)}`), cell(`${R.lambda} /h`), COMPUTED],
          [{ ar: `متوسط الزمن بين الإخفاقات ${nb("MTBF")}`, en: "Mean time between failures (MTBF)" }, cell(`${fmt(R.MTTF)} + ${fmt(R.MTTR)}`), cell(`${fmt(R.MTBF)} h`), COMPUTED],
          [{ ar: "<b>الإتاحة A</b>", en: "<b>Availability A</b>" }, cell(`${fmt(R.MTTF)} / ${fmt(R.MTBF)}`), `<b>${cell(`${R.A}%`)}</b>`, COMPUTED],
          ...R.R.map((r) => [{ ar: `الاعتمادية ${nb(`R(${r.t} h)`)}`, en: `Reliability R(${r.t} h)` }, cell(`e<sup>−${r.t}/${fmt(R.MTTF)}</sup>`), cell(`${r.R}%`), COMPUTED]),
        ],
      }));
      const xMax = Math.max(720, R.MTTF * 2), step = xMax / 24;
      const pts = Array.from({ length: 25 }, (_, i) => [i * step, Math.round(Math.exp((-i * step) / R.MTTF) * 1000) / 10]);
      out.push(D.fig("c15-rt", D.line({
        series: [{ label: "R(t)", color: "brand", points: pts }],
        xLabel: { ar: "زمن التشغيل (ساعة)", en: "Operating time (hours)" }, yLabel: "R(t) %",
        w: 800, h: 250, xMax, yMax: 100, xTicks: 6, yTicks: 5, fmtX: (v) => fmt(Math.round(v)), fmtY: (v) => `${v}%`,
      }), { caption: { ar: `منحنى الاعتمادية ${nb("R(t)")} عند ${nb(`MTTF = ${fmt(R.MTTF)} h`)}`, en: `Reliability curve R(t) for MTTF = ${fmt(R.MTTF)} h` }, note: AS.reliability?.basis ?? assumed }));
      const r30 = R.R.find((r) => r.t === 720);
      out.push(k.p({
        ar: `التفسير: الإتاحة المحسوبة من هذه القيم ${nb(`${R.A}%`)}${target ? `، مقابل هدف ${nb(`${target.a}%`)}${availNfr ? ` في ${nb(availNfr.id)}` : ""}؛ ${R.A >= target.a ? "فالهدف متحقق بهذه الافتراضات" : "فالهدف غير متحقق ويلزم خفض زمن الإصلاح أو رفع متوسط الزمن حتى الإخفاق"}` : ""}.${r30 ? ` وتعني القيمة ${nb(`R(720 h) = ${r30.R}%`)} أن احتمال مرور شهر تشغيل كامل دون أي إخفاق هو ${nb(`${r30.R}%`)}.` : ""}`,
        en: `Interpretation: these values give an availability of ${R.A}%${target ? ` against a target of ${target.a}%${availNfr ? ` in ${availNfr.id}` : ""}, so the target is ${R.A >= target.a ? "met under these assumptions" : "not met: repair time must fall or the mean time to failure must rise"}` : ""}.${r30 ? ` R(720 h) = ${r30.R}% is the probability of a whole month of operation without any failure.` : ""}`,
      }));
    } else {
      out.push(k.p({ ar: "لا تتوفر بعد بيانات تشغيل أو افتراضات معتمدة لمتوسط الزمن حتى الإخفاق ومتوسط زمن الإصلاح، فلا تُعرض هنا قيم اعتمادية محسوبة للنظام.", en: "No operating data or agreed assumptions exist yet for the mean time to failure and the mean time to repair, so no computed reliability values are given for the system here." }));
      out.push(k.tbd({ ar: `أضف متوسط الزمن حتى الإخفاق ومتوسط زمن الإصلاح وأساسهما (${nb("ASSUMPTIONS.reliability")}).`, en: "Add the mean time to failure, the mean time to repair and their basis (ASSUMPTIONS.reliability)." }));
    }

    if (AV.length) {
      out.push(k.sub({ ar: "الإتاحة وزمن التوقف المسموح", en: "Availability and allowed downtime" }));
      out.push(k.p({
        ar: "يترجم الجدول التالي كل مستوى إتاحة إلى زمن توقف مسموح. وتوجد طريقتان شائعتان لحساب الزمن الشهري: قسمة الزمن السنوي على 12، أو الحساب على نافذة ثابتة من 30 يومًا؛ ويُذكر دائمًا أيهما المقصود لأن الفرق بينهما يظهر في اتفاقيات مستوى الخدمة.",
        en: "The table translates each availability level into allowed downtime. Two monthly conventions are common: the yearly figure divided by 12, or a fixed 30-day window; the one meant is always stated because the difference matters in service-level agreements.",
      }));
      out.push(k.table({
        caption: { ar: "زمن التوقف المسموح لكل مستوى إتاحة", en: "Allowed downtime per availability level" }, id: "c15-avail", cls: "small", widths: ["16%", "21%", "21%", "21%", "21%"],
        head: [{ ar: "الإتاحة", en: "Availability" }, { ar: "في السنة (ساعة)", en: "Per year (hours)" }, { ar: "في الشهر = السنة ÷ 12 (دقيقة)", en: "Per month = year/12 (min)" }, { ar: "لكل 30 يومًا (دقيقة)", en: "Per 30 days (min)" }, { ar: "في الأسبوع (دقيقة)", en: "Per week (min)" }],
        rows: AV.map((a) => { const b = (v) => (a.target ? `<b>${v}</b>` : v); return [b(cell(`${a.a}%`)), b(fmt(a.yearH, 2)), b(fmt(a.monthMin, 1)), b(fmt(a.day30Min, 1)), b(fmt(a.weekMin, 1))]; }),
      }));
      if (target) out.push(k.note({
        ar: `الصف المميز هو هدف النظام ${nb(`${target.a}%`)}${availNfr ? ` (${nb(availNfr.id)})` : ""}: ${nb(fmt(target.day30Min, 1))} دقيقة لكل 30 يومًا، أو ${nb(fmt(target.monthMin, 1))} دقيقة إذا حُسب الشهر بقسمة السنة على 12.`,
        en: `The highlighted row is the system target of ${target.a}%${availNfr ? ` (${availNfr.id})` : ""}: ${fmt(target.day30Min, 1)} minutes per 30 days, or ${fmt(target.monthMin, 1)} minutes when the month is taken as a twelfth of the year.`,
      }));
    }

    out.push(k.sub({ ar: "نماذج نمو الاعتمادية", en: "Reliability-growth models" }));
    out.push(k.p({
      ar: "تصف نماذج نمو الاعتمادية كيف تتحسن الاعتمادية مع اكتشاف العيوب وإصلاحها أثناء الاختبار، وتُستخدم لتقدير العيوب المتبقية وتحديد متى يكفي الاختبار. وأشهرها نموذج Goel–Okumoto الذي يفترض أن معدل اكتشاف العيوب يتناسب مع عدد العيوب المتبقية.",
      en: "Reliability-growth models describe how reliability improves as faults are found and fixed during testing; they estimate the remaining faults and help decide when testing is sufficient. The best known is the Goel–Okumoto model, which assumes the detection rate is proportional to the number of faults remaining.",
    }));
    out.push(k.table({
      caption: { ar: "نماذج نمو الاعتمادية الشائعة", en: "Common reliability-growth models" }, id: "c15-models", cls: "small", widths: ["22%", "30%", "48%"],
      head: [{ ar: "النموذج", en: "Model" }, { ar: "الفكرة", en: "Idea" }, { ar: "متى يُستخدم", en: "When it is used" }],
      rows: [
        [{ ar: `نموذج ${nb("Jelinski–Moranda")}`, en: "Jelinski–Moranda" }, { ar: "كل إصلاح يخفض معدل الإخفاق بمقدار ثابت", en: "Each fix lowers the failure rate by a fixed amount" }, { ar: "عدد عيوب أولي محدود وإصلاح فوري لكل عيب", en: "A finite initial fault count and immediate fixing" }],
        [{ ar: `نموذج ${nb("Goel–Okumoto")}`, en: "Goel–Okumoto" }, { ar: "عملية بواسون غير متجانسة بمتوسط أسي", en: "Non-homogeneous Poisson process with an exponential mean" }, { ar: "بيانات عيوب تراكمية أسبوعية أثناء الاختبار", en: "Weekly cumulative defect data during testing" }],
        [{ ar: `نموذج ${nb("Musa")} الأساسي`, en: "Musa basic execution time" }, { ar: "يقاس الزمن بزمن التنفيذ الفعلي لا بالزمن التقويمي", en: "Time is measured in execution time, not calendar time" }, { ar: "أنظمة يُسجَّل فيها زمن التشغيل بدقة", en: "Systems whose execution time is logged precisely" }],
        [{ ar: `نموذج ${nb("Littlewood–Verrall")}`, en: "Littlewood–Verrall" }, { ar: "الإصلاح قد يحسّن الاعتمادية أو يسوئها", en: "A fix may improve or worsen reliability" }, { ar: "حين تُدخل الإصلاحات عيوبًا جديدة", en: "When fixes introduce new faults" }],
      ],
    }));
    if (G) {
      out.push(D.formula("m(t) = a (1 − e<sup>−bt</sup>) &nbsp;·&nbsp; λ(t) = a b e<sup>−bt</sup>", {
        ar: `m(t): العدد المتوقع للعيوب المكتشفة حتى الأسبوع t؛ a = ${G.a} إجمالي العيوب المتوقع؛ b = ${G.b} معدل الاكتشاف لكل أسبوع`,
        en: `m(t): expected faults found by week t; a = ${G.a} total expected faults; b = ${G.b} detection rate per week`,
      }));
      out.push(D.fig("c15-go", D.line({
        series: [
          { label: `a = ${G.a}`, color: "grey", dash: true, points: [[0, G.a], [G.weeks, G.a]] },
          { label: "m(t)", color: "brand2", dots: true, points: G.points },
        ],
        xLabel: { ar: "أسبوع الاختبار", en: "Testing week" }, yLabel: { ar: "العيوب التراكمية", en: "Cumulative faults" },
        w: 800, h: 260, xMax: G.weeks, yMax: Math.ceil((G.a * 1.15) / 10) * 10, xTicks: Math.min(G.weeks, 6), yTicks: 5,
      }), { caption: { ar: "منحنى Goel–Okumoto للعيوب التراكمية", en: "Goel–Okumoto curve of cumulative faults" }, note: AS.growth?.basis ?? illustrative }));
      const weeks = [...new Set([0, Math.round(G.weeks / 4), G.half, Math.round((3 * G.weeks) / 4), G.weeks])];
      out.push(k.table({
        caption: { ar: "العيوب المكتشفة والمتبقية وفق النموذج", en: "Faults found and remaining per the model" }, id: "c15-growth", cls: "small",
        head: [{ ar: "الأسبوع t", en: "Week t" }, { ar: "المكتشفة m(t)", en: "Found m(t)" }, { ar: "المتبقية a − m(t)", en: "Remaining a − m(t)" }, { ar: "شدة الإخفاق λ(t) لكل أسبوع", en: "Intensity λ(t) per week" }],
        rows: weeks.map((w) => { const m = G.points.find((p) => p[0] === w)[1]; return [String(w), fmt(m, 1), fmt(G.a - m, 1), fmt(G.a * G.b * Math.exp(-G.b * w), 2)]; }),
      }));
      out.push(k.p({
        ar: `يتوقع النموذج بقاء ${nb(fmt(G.remainingAtHalf, 1))} عيبًا في منتصف فترة الاختبار و${nb(fmt(G.remainingAtEnd, 1))} في نهايتها (الأسبوع ${G.weeks}). وتُستبدل المعاملات ${nb("a")} و${nb("b")} بقيم مقدّرة من بيانات العيوب الفعلية بمجرد توفر أربعة أسابيع منها على الأقل.`,
        en: `The model expects ${fmt(G.remainingAtHalf, 1)} faults to remain at mid-testing and ${fmt(G.remainingAtEnd, 1)} at the end (week ${G.weeks}). Parameters a and b are replaced by values fitted to actual defect data as soon as at least four weeks of it exist.`,
      }));
    }

    // ---------------------------------------------------------------- Metric types
    out.push(k.section({ ar: "أنواع مقاييس البرمجيات", en: "Types of software metric" }));
    out.push(k.p({
      ar: "تُقسم مقاييس البرمجيات إلى ثلاث فئات: مقاييس المنتج التي تصف البرنامج نفسه، ومقاييس العملية التي تصف كفاءة طريقة التطوير، ومقاييس المشروع التي تصف الالتزام بالخطة والموارد. كما تُميَّز المقاييس المباشرة (تُعد أو تُقاس مباشرة مثل عدد الأسطر) من غير المباشرة (تُشتق من غيرها مثل كثافة العيوب)، والداخلية (تُقاس من الكود) من الخارجية (تُلاحظ أثناء الاستخدام).",
      en: "Software metrics fall into three groups: product metrics describe the software itself, process metrics describe how well the development process works, and project metrics describe adherence to plan and resources. Metrics are also direct (counted or measured, such as lines of code) or indirect (derived, such as defect density), and internal (measured from the code) or external (observed in use).",
    }));
    const ev = N.ev, cpm = N.cpm;
    const ex = (v, en, ar) => ({ ar: `${ar}: ${nb(v)}`, en: `${en}: ${v}` });
    out.push(k.table({
      caption: { ar: "أنواع المقاييس وأمثلتها من المشروع", en: "Metric types with examples from the project" }, id: "c15-types", cls: "small", widths: ["18%", "36%", "46%"],
      head: [{ ar: "الفئة", en: "Group" }, { ar: "ما تقيسه", en: "What it measures" }, { ar: "أمثلة من هذا المشروع", en: "Examples in this project" }],
      rows: [
        [{ ar: "مقاييس المنتج", en: "Product" }, { ar: "الحجم والتعقيد والجودة الداخلية", en: "Size, complexity and internal quality" },
          [FP && t(ex(`${fmt(FP.FP, 1)} FP`, "Function points", "نقاط الوظائف")), KLOC && t(ex(`${fmt(KLOC, 2)} KLOC`, "Estimated size", "الحجم المقدر")), VG?.VG !== undefined && t(ex(`V(G) = ${VG.VG}`, `Complexity of ${VG.name}`, "تعقيد الدالة")), realQ?.DD != null && t(ex(`${fmt(realQ.DD, 2)} / KLOC`, "Defect density", "كثافة العيوب"))].filter(Boolean).join(k.lang === "ar" ? "؛ " : "; ")],
        [{ ar: "مقاييس العملية", en: "Process" }, { ar: "فعالية إزالة العيوب وسرعة التسليم", en: "Defect removal and delivery flow" },
          [realQ && t(ex(`DRE = ${fmt(realQ.DRE, 1)}%`, "Defect removal efficiency", "كفاءة إزالة العيوب")), t({ ar: "نسبة العيوب المكتشفة في المراجعات", en: "share of defects found in reviews" }), t({ ar: "زمن إنجاز التغيير", en: "change lead time" })].filter(Boolean).join(k.lang === "ar" ? "؛ " : "; ")],
        ...(cpm ? [[{ ar: "مقاييس المشروع", en: "Project" }, { ar: "الالتزام بالجدول والتكلفة والجهد", en: "Schedule, cost and effort adherence" },
          [cpm && t(ex(`${cpm.duration}`, `Planned duration (${cpm.unit === "calendar" ? "calendar" : "working"} days)`, cpm.unit === "calendar" ? "المدة المخططة بالأيام" : "المدة المخططة بأيام العمل")), ev && t(ex(`SPI = ${ev.SPI}`, "Schedule performance", "أداء الجدول")), ev && t(ex(`CPI = ${ev.CPI}`, "Cost performance", "أداء التكلفة"))].filter(Boolean).join(k.lang === "ar" ? "؛ " : "; ")]] : []),
      ].map((r) => (r[2] ? r : [r[0], r[1], t({ ar: "تُجمع بعد بدء القياس", en: "collected once measurement starts" })])),
    }));
    if (realQ?.illustrative) out.push(k.note({ ar: `قيم العيوب المستخدمة في كثافة العيوب وكفاءة إزالتها ${illustrative.ar} إلى أن تتوفر أعداد فعلية من سجل العيوب.`, en: `The defect counts behind defect density and removal efficiency are ${illustrative.en} until real counts exist in the defect log.` }));

    // ---------------------------------------------------------------- Halstead
    if (H) {
      const CS = AS.codeSample;
      out.push(k.section({ ar: `مقاييس ${nb("Halstead")}`, en: "Halstead metrics" }));
      out.push(k.p({
        ar: `تعامل مقاييس ${nb("Halstead")} البرنامج كسلسلة من المعاملات (Operators) والمعاملات عليها (Operands)، وتشتق منها الحجم والصعوبة والجهد. وطُبقت على الدالة ${k.code(CS.name)} من الملف ${k.code(CS.file)}:`,
        en: `Halstead metrics treat a program as a sequence of operators and operands and derive volume, difficulty and effort from their counts. They are applied to the function ${k.code(CS.name)} in ${k.code(CS.file)}:`,
      }));
      out.push(`<pre class="code" dir="ltr">${k.esc(CS.code)}</pre>`);
      const list = (xs) => `<span class="ltrcell">${xs.map((x) => `<code>${k.esc(x)}</code>`).join(" ")}</span>`;
      out.push(k.table({
        caption: { ar: "المعاملات والمعاملات عليها المميزة", en: "Distinct operators and operands" }, id: "c15-tokens", cls: "small", widths: ["22%", "78%"],
        head: [{ ar: "النوع", en: "Kind" }, { ar: "الرموز", en: "Tokens" }],
        rows: [[{ ar: `المعاملات (${H.n1})`, en: `Operators (${H.n1})` }, list(H.operators)], [{ ar: `المعاملات عليها (${H.n2})`, en: `Operands (${H.n2})` }, list(H.operands)]],
      }));
      out.push(k.table({
        caption: { ar: `حساب مقاييس Halstead للدالة ${CS.name}`, en: `Halstead metrics computed for ${CS.name}()` }, id: "c15-halstead", cls: "small", widths: ["34%", "38%", "28%"],
        head: [{ ar: "المقياس", en: "Metric" }, { ar: "المعادلة", en: "Formula" }, { ar: "القيمة", en: "Value" }],
        rows: [
          [{ ar: "المفردات n", en: "Vocabulary n" }, cell("n = n1 + n2"), cell(`${H.n1} + ${H.n2} = ${H.n}`)],
          [{ ar: "الطول N", en: "Length N" }, cell("N = N1 + N2"), cell(`${H.N1} + ${H.N2} = ${H.N}`)],
          [{ ar: "الطول المقدر", en: "Estimated length" }, cell("N̂ = n1 log2 n1 + n2 log2 n2"), cell(fmt(H.Nhat, 1))],
          [{ ar: "الحجم V", en: "Volume V" }, cell("V = N log2 n"), cell(`${fmt(H.V, 1)} bits`)],
          [{ ar: "الصعوبة D", en: "Difficulty D" }, cell("D = (n1 / 2) × (N2 / n2)"), cell(fmt(H.D, 2))],
          [{ ar: "الجهد E", en: "Effort E" }, cell("E = D × V"), cell(fmt(H.E))],
          [{ ar: "الزمن T", en: "Time T" }, cell("T = E / 18"), cell(`${fmt(H.T)} s`)],
          [{ ar: "العيوب المتوقعة B", en: "Delivered bugs B" }, cell("B = V / 3000"), cell(fmt(H.B, 2))],
        ],
      }));
      const vB = band(H.V, 1000, 4000), dB = band(H.D, 15, 30), gB = VG?.VG !== undefined ? band(VG.VG, 10, 20) : null;
      const worst = Math.max(vB, dB, gB ?? 0);
      const VW = [{ ar: "صغير لدالة واحدة", en: "small for one function" }, { ar: "متوسط", en: "moderate" }, { ar: "كبير لدالة واحدة", en: "large for one function" }];
      const DW = [{ ar: "منخفضة", en: "low" }, { ar: "متوسطة", en: "moderate" }, { ar: "مرتفعة", en: "high" }];
      const GW = [{ ar: "بسيط", en: "simple" }, { ar: "متوسط", en: "moderate" }, { ar: "معقد", en: "complex" }];
      const VERDICT = [
        { ar: "أن الدالة صغيرة ومفهومة", en: "a small, readable function" },
        { ar: "أن الدالة متوسطة التعقيد، فتحتاج اختبار كل فروعها ومراجعة أي تعديل عليها", en: "a function of moderate complexity, whose every branch needs a test and whose changes need review" },
        { ar: "أن الدالة معقدة، ويُفضَّل تبسيطها أو تقسيمها قبل أي تعديل كبير", en: "a complex function that should be simplified or split before any large change" },
      ];
      out.push(k.p({
        ar: `يعني الحجم ${nb(fmt(H.V, 1))} (${VW[vB].ar}) والصعوبة ${nb(fmt(H.D, 2))} (${DW[dB].ar})${gB !== null ? ` مع تعقيد دوري ${nb(`V(G) = ${VG.VG}`)} (${GW[gB].ar})` : ""} ${VERDICT[worst].ar}، والعيوب المتوقعة ${nb(fmt(H.B, 2))} ${H.B < 1 ? "أقل من عيب واحد" : "تتجاوز عيبًا واحدًا"}. وتفيد هذه القيم في المقارنة بين الدوال واختيار ما يحتاج تبسيطًا، لا كحكم مطلق على الجودة.`,
        en: `A volume of ${fmt(H.V, 1)} (${VW[vB].en}) and a difficulty of ${fmt(H.D, 2)} (${DW[dB].en})${gB !== null ? `, with a cyclomatic complexity V(G) = ${VG.VG} (${GW[gB].en}),` : ""} describe ${VERDICT[worst].en}; the expected ${fmt(H.B, 2)} delivered bugs is ${H.B < 1 ? "below one" : "above one"}. The values are useful to compare functions and pick those that need simplifying, not as an absolute verdict on quality.`,
      }));
    }

    // ---------------------------------------------------------------- Size and complexity
    if (FP) {
      out.push(k.section({ ar: "مقاييس الحجم والتعقيد", en: "Size and complexity measures" }));
      out.push(D.fig("c15-size", D.tiles([
        { value: fmt(FP.FP, 1), label: { ar: "نقطة وظيفية (FP)", en: "function points (FP)" } },
        ...(KLOC ? [{ value: fmt(KLOC, 2), label: { ar: "ألف سطر مقدّرة (KLOC)", en: "estimated KLOC" } }] : []),
        ...(VG?.VG !== undefined ? [{ value: String(VG.VG), label: { ar: `التعقيد الدوري ${VG.name}`, en: `cyclomatic complexity of ${VG.name}` } }] : []),
        ...(H ? [{ value: fmt(H.V, 0), label: { ar: "حجم Halstead (بت)", en: "Halstead volume (bits)" } }] : []),
      ]), { caption: { ar: "مقاييس الحجم والتعقيد الرئيسية", en: "Key size and complexity measures" }, note: KLOC ? { ar: `يُشتق عدد الأسطر من نقاط الوظائف بمعامل ${arN(FP.locPerFp, "سطر", "أسطر", "سطرًا")} لكل نقطة (${t(AS.locPerFp?.basis ?? assumed)}).`, en: `Lines of code are derived from function points at ${FP.locPerFp} lines per point (${t(AS.locPerFp?.basis ?? assumed)}).` }
        : AS.gsc ? undefined : { ar: "نقاط الوظائف معدلة بتقييم اسمي (3) لكل الخصائص العامة للنظام (افتراض).", en: "Function points adjusted with a nominal rating (3) for every general system characteristic (assumed)." } }));
      out.push(k.table({
        caption: { ar: "مقارنة مقاييس الحجم والتعقيد", en: "Size and complexity measures compared" }, id: "c15-size-cmp", cls: "small", widths: ["22%", "39%", "39%"],
        head: [{ ar: "المقياس", en: "Measure" }, { ar: "المزايا", en: "Strengths" }, { ar: "القيود", en: "Limitations" }],
        rows: [
          [{ ar: `عدد الأسطر ${nb("LOC")}`, en: "Lines of code (LOC)" }, { ar: "سهل العد آليًا ومفهوم للجميع", en: "Easy to count automatically and widely understood" }, { ar: "يعتمد على اللغة وأسلوب الكتابة، ولا يُعرف إلا بعد البرمجة", en: "Depends on language and style; known only after coding" }],
          [{ ar: `نقاط الوظائف ${nb("FP")}`, en: "Function points (FP)" }, { ar: "مستقلة عن اللغة وتُحسب من المتطلبات مبكرًا", en: "Language-independent and available early, from requirements" }, { ar: "تحتاج حكمًا بشريًا في تصنيف التعقيد", en: "Needs human judgement to rate complexity" }],
          ...(VG ? [[{ ar: "التعقيد الدوري V(G)", en: "Cyclomatic complexity V(G)" }, { ar: "يحدد الحد الأدنى لمسارات الاختبار المستقلة", en: "Gives the minimum number of independent test paths" }, { ar: "يتجاهل تعقيد البيانات وطول الكود", en: "Ignores data complexity and code length" }]] : []),
          ...(H ? [[{ ar: `مقاييس ${nb("Halstead")}`, en: "Halstead metrics" }, { ar: "تقيس الحجم والجهد من الرموز مباشرة", en: "Measure volume and effort from the tokens themselves" }, { ar: "حساسة لطريقة عد الرموز ولا تعكس البنية", en: "Sensitive to token-counting rules; blind to structure" }]] : []),
        ],
      }));
    }

    // ---------------------------------------------------------------- GQM
    // a "reliability" NFR may be about data integrity rather than failures: the failure/repair question and SLI apply only
    // when its name or measure is about failure, recovery or uptime
    const failureLike = (n) => /fail|crash|recover|uptime|downtime|outage|restart|mttr|mtbf|mttf|إخفاق|تعطل|توقف|استعادة/i.test(`${n.en ?? ""} ${n.ar ?? ""} ${n.measure?.en ?? ""} ${n.measure?.ar ?? ""}`);
    const gqmOf = (n) => (n.cat === "reliability" && !failureLike(n) ? null : GQM[n.cat]);
    if (NFR.length) {
      out.push(k.section({ ar: "خطة القياس (الهدف – السؤال – المقياس)", en: "Measurement plan (Goal–Question–Metric)" }));
      out.push(k.p({
        ar: "يبدأ منهج الهدف – السؤال – المقياس (GQM) بهدف واضح، ثم الأسئلة التي تبيّن تحقق الهدف، ثم المقاييس التي تجيب عنها؛ فلا يُجمع مقياس لا يخدم قرارًا. وتُبنى خطة القياس التالية على المتطلبات غير الوظيفية للنظام.",
        en: "The Goal–Question–Metric (GQM) approach starts from a clear goal, then the questions that show whether it is met, then the metrics that answer them, so no metric is collected that serves no decision. The plan below is built on the system's non-functional requirements.",
      }));
      out.push(k.table({
        caption: { ar: "خطة القياس للمتطلبات غير الوظيفية", en: "Measurement plan for the non-functional requirements" }, id: "c15-gqm", cls: "xs", widths: ["11%", "22%", "33%", "34%"],
        head: [{ ar: "المتطلب", en: "Requirement" }, { ar: "الهدف", en: "Goal" }, { ar: "السؤال", en: "Question" }, { ar: "المقياس والحد المستهدف", en: "Metric and target" }],
        rows: NFR.map((n) => [`<span class="nw">${n.id}</span>`, `${t(NFRCAT[n.cat] ?? { ar: n.cat, en: n.cat })}: ${t(T(n))}`, t(gqmOf(n)?.q ?? { ar: "هل يتحقق المتطلب كما صيغ؟", en: "Is the requirement met as stated?" }), t(n.measure)]),
      }));
    }

    // ---------------------------------------------------------------- SLO and monitoring
    const sloN = NFR.filter((n) => ["performance", "availability"].includes(n.cat) || (n.cat === "reliability" && failureLike(n)));
    out.push(k.section({ ar: "مؤشرات مستوى الخدمة والمراقبة", en: "Service levels and monitoring" }));
    out.push(k.p({
      ar: "مؤشر مستوى الخدمة (SLI) قياس فعلي لجانب من الخدمة، وهدف مستوى الخدمة (SLO) الحد الذي يجب أن يبقى المؤشر ضمنه، والفرق بين الهدف والكمال هو «ميزانية الأخطاء» التي تُستهلك بالأعطال والتغييرات. حين تنفد الميزانية تتقدم أعمال الاعتمادية على الميزات الجديدة.",
      en: "A service-level indicator (SLI) is a real measurement of one aspect of the service; a service-level objective (SLO) is the bound the indicator must stay within; the gap between the objective and perfection is the error budget that outages and changes consume. When the budget runs out, reliability work takes priority over new features.",
    }));
    if (!sloN.length) out.push(k.p(plan({
      ar: "ولا يحدد أي متطلب غير وظيفي بعد حدًا لمستوى الخدمة؛ ويُوصى بتحديد هدف للإتاحة وآخر لزمن الاستجابة قبل التشغيل، ليُقاس كل منهما بمؤشر.",
      en: "No non-functional requirement sets a service-level bound yet. Recommended: set an availability objective and a response-time objective before operation, each measured by an indicator.",
    })));
    if (sloN.length) out.push(k.table({
      caption: { ar: "مؤشرات مستوى الخدمة وأهدافها", en: "Service-level indicators and objectives" }, id: "c15-slo", cls: "small", widths: ["13%", "35%", "52%"],
      head: [{ ar: "المتطلب", en: "Requirement" }, { ar: "المؤشر", en: "Indicator (SLI)" }, { ar: "الهدف", en: "Objective (SLO)" }],
      rows: sloN.map((n) => [`<span class="nw">${n.id}</span>`, t(GQM[n.cat].sli), t(n.measure)]),
    }));
    out.push(D.fig("c15-monitor", D.flow([
      { icon: "chart", title: { ar: "قياس", en: "Measure" }, text: { ar: "جمع المؤشرات والسجلات", en: "collect indicators and logs" } },
      { icon: "warn", title: { ar: "تنبيه", en: "Alert" }, text: { ar: "عند تجاوز الحد", en: "when a bound is crossed" } },
      { icon: "wrench", title: { ar: "استجابة", en: "Respond" }, text: { ar: "تشخيص واستعادة الخدمة", en: "diagnose and restore service" } },
      { icon: "doc", title: { ar: "مراجعة", en: "Review" }, text: { ar: "تحليل السبب الجذري دون لوم", en: "blameless root-cause review" } },
    ], { boxH: 84, loop: true, loopLabel: { ar: "تحسين مستمر", en: "continuous improvement" } }), { caption: { ar: "دورة المراقبة والاستجابة للحوادث", en: "Monitoring and incident-response cycle" } }));
    const evOf = (key) => { const e = evidenceOf(key); return e ? { ar: /[\u0600-\u06FF]/.test(e.ar) ? e.ar : L(e.ar), en: e.en } : null; };
    const pill = (st) => `<span class="pill ${STATUS[st].cls}">${t(STATUS[st])}</span>`;
    out.push(k.table({
      caption: { ar: "فئات أدوات المراقبة: القائم والموصى به", en: "Monitoring tool categories: in place and recommended" }, id: "c15-tools", cls: "small", widths: ["20%", "46%", "18%", "16%"],
      head: [{ ar: "الفئة", en: "Category" }, { ar: "ما تقدمه", en: "What it provides" }, { ar: "الخاصية المدعومة", en: "Quality supported" }, { ar: "الحالة", en: "Status" }],
      rows: MONITOR.map(([key, cat, what, q]) => (has(key)
        ? [t(cat), `${t(what)}${evOf(key) ? ` (${t(evOf(key))})` : ""}`, t(q), pill("done")]
        : [plan(t(cat)), plan(t(what)), plan(t(q)), pill("plan")])),
    }));
    const sec = chap(k, "16-security-ethics");
    if (sec) out.push(k.p({ ar: `وتُعالج المراقبة الأمنية والاستجابة للحوادث الأمنية في ${sec}.`, en: `Security monitoring and security-incident response are covered in ${sec}.` }));
    return out;
  },
};
