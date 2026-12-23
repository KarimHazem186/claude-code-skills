// Chapter 13 — Deployment, DevOps and tools: deployment architecture, environments, CI/CD, DevOps practices, configuration
// and secrets, release and rollback, monitoring, CASE tools, reuse / CBSE and SOA, the documentation set, go-live checklist.
// Built from PROJECT.architecture (components + links), PROJECT.environments, PROJECT.stack, PROJECT.features, NFR, API,
// N.availability and PRACTICES (ci, cd, staging, envExample, secretsStore, docker, monitoring, structuredLogs, backups, https,
// codeReview, git, privacyPolicy). Optional: PROJECT.tools ([{ cat, name, use }]) for the CASE-tool table.
// As built: a practice is stated as fact only when PRACTICES has its evidence; otherwise the same place says what is
// recommended (plan()) and general explanations sit in theory(). Environments with planned: true are shown as planned.
// For a real project: make sure architecture.components / links and environments describe what is really deployed.
import { makeDiag } from "../diag.mjs";
import { API, N, NFR, PROJECT as P, SCREENS, TABLES, TESTS } from "../data/model.mjs";
import { arN, asBuilt, chap, chapNo, evidenceOf, has, ids, join, lcFirst, leadRole, pick, plan, T, theory } from "./_lib.mjs";

const ENV_ROLE = { // purpose and data by the usual environment ids; anything else falls back to "other"
  dev: [{ ar: "كتابة الشيفرة وتشغيلها محليًا", en: "Write and run the code locally" }, { ar: "بيانات تجريبية مولّدة", en: "Generated sample data" }],
  test: [{ ar: "الاختبار الآلي والتكامل", en: "Automated and integration testing" }, { ar: "بيانات اختبار ثابتة", en: "Fixed test data" }],
  qa: [{ ar: "اختبار النظام بواسطة فريق الجودة", en: "System testing by QA" }, { ar: "بيانات اختبار ثابتة", en: "Fixed test data" }],
  staging: [{ ar: "اختبار القبول والتجربة قبل الإنتاج بإعدادات مطابقة له", en: "Acceptance and rehearsal before production, with matching settings" }, { ar: "نسخة مموّهة من البيانات أو بيانات اختبار", en: "Masked copy of data or test data" }],
  uat: [{ ar: "اختبار القبول من المستخدمين", en: "User acceptance testing" }, { ar: "بيانات اختبار ممثلة", en: "Representative test data" }],
  prod: [{ ar: "خدمة المستخدمين الفعليين", en: "Serve real users" }, { ar: "البيانات الحقيقية", en: "Real data" }],
  other: [{ ar: "بيئة مساندة", en: "Supporting environment" }, { ar: "حسب الحاجة", en: "As needed" }],
};
const envRole = (e) => ENV_ROLE[e.id] ?? ENV_ROLE[/prod/i.test(e.id) ? "prod" : /stag/i.test(e.id) ? "staging" : /dev/i.test(e.id) ? "dev" : /uat/i.test(e.id) ? "uat" : /test|qa/i.test(e.id) ? "test" : "other"];
// Status labels for "what exists / what is recommended" tables.
const STATUS = { done: { ar: "قائم", en: "In place", cls: "lo" }, plan: { ar: "موصى به", en: "Recommended", cls: "md" }, planned: { ar: "مخطط", en: "Planned", cls: "md" } };
const CASE_CAT = {
  upper: { ar: "أدوات CASE العليا (التحليل والتصميم)", en: "Upper CASE (analysis and design)" },
  lower: { ar: "أدوات CASE الدنيا (البرمجة والاختبار)", en: "Lower CASE (coding and testing)" },
  integrated: { ar: "أدوات CASE المتكاملة", en: "Integrated CASE" },
  management: { ar: "إدارة المشروع والإعدادات", en: "Project and configuration management" },
};

export default {
  title: { ar: "النشر وممارسات DevOps والأدوات", en: "Deployment, DevOps and Tools" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const A = P.architecture ?? { components: [], links: [] };
    const internal = A.components.filter((c) => !c.external), external = A.components.filter((c) => c.external);
    const envs = P.environments ?? [];
    const built = envs.filter((e) => !e.planned), plannedEnvs = envs.filter((e) => e.planned);
    const prod = built.find((e) => /prod/i.test(e.id)) ?? built.at(-1) ?? envs.at(-1);
    // the pre-production environment, only when PRACTICES.staging says it exists (named after a built environment if one matches)
    const stg = has("staging") ? T(built.find((e) => e !== prod && /stag|uat|pre|qa|test/i.test(e.id)) ?? { ar: "بيئة ما قبل الإنتاج", en: "Staging" }) : null;
    const W = (e) => (e.where && typeof e.where === "object" ? e.where : { ar: e.where ?? "—", en: e.where ?? "—" });
    const avail = (N?.availability ?? []).find((a) => a.target);
    const perf = NFR.find((x) => x.cat === "performance"), sec = NFR.find((x) => x.cat === "security");
    const lead = leadRole();
    // an API or back-end service has no screens: its "front end" is the clients that call it
    const ui = (SCREENS ?? []).length > 0 || !!P.features?.mobile;
    const perfNfr = NFR.some((x) => x.cat === "performance"), availNfr = NFR.find((x) => x.cat === "availability");
    // evidence of a practice as {ar,en}; Latin evidence is isolated left-to-right inside Arabic text
    const ev = (key) => { const e = evidenceOf(key); if (!e) return { ar: "", en: "" }; return { ar: /[\u0600-\u06FF]/.test(e.ar) ? e.ar : L(e.ar), en: e.en }; };
    const evp = (key) => { const e = ev(key); return { ar: e.ar ? ` (${e.ar})` : "", en: e.en ? ` (${e.en})` : "" }; }; // " (evidence)" or nothing
    const evCell = (key) => (evidenceOf(key) ? { ar: `الدليل: ${ev(key).ar}`, en: ev(key).en } : { ar: "قائم في المشروع", en: "Present in the project" });
    const pill = (s) => `<span class="pill ${STATUS[s].cls}">${t(STATUS[s])}</span>`;
    // a row of a status table: in place → the cells as they are; otherwise every cell is marked as a recommendation
    const srow = (on, cells) => (on ? [...cells, pill("done")] : [...cells.map((c) => plan(t(c))), pill("plan")]);

    // ---------------- deployment diagram: users → internal components (production frame) → external services
    // components with client: true run on the user's device (browser or phone), the rest in the server environment
    const onClient = internal.filter((c) => c.client ?? /^(web|client|app|mobile|spa|frontend)$/i.test(c.id)), onServer = internal.filter((c) => !onClient.includes(c));
    const deployFig = () => {
      const rowH = 76, n = Math.max(onClient.length, onServer.length, external.length, 1), H = 44 + n * rowH;
      const y0 = (cnt) => 40 + ((n - cnt) * rowH) / 2;
      const gap = 92, cw = onClient.length && external.length ? 152 : 190, cols = []; let x = 124;
      if (onClient.length) { cols.push(["client", onClient, x, cw, ui ? { ar: "جهاز المستخدم", en: "User device" } : { ar: "جهة العميل", en: "Client side" }, "sky"]); x += cw + gap; }
      cols.push(["server", onServer, x, cw + 30, prod ? { ar: `بيئة ${t(prod)}`, en: `${t(prod)} environment` } : { ar: "الخادم", en: "Server" }, "brand"]); x += cw + 30 + gap;
      if (external.length) cols.push(["ext", external, x, Math.min(cw + 30, 784 - x), { ar: "خدمات خارجية", en: "External services" }, "teal"]);
      const nodes = [{ id: "__u", x: 8, y: H / 2 - 42, w: 90, h: 84, shape: "actor", title: ui ? { ar: "المستخدمون", en: "Users" } : { ar: "العملاء", en: "Clients" }, color: "brand" }];
      const frames = [];
      cols.forEach(([, list, cx, w, title, color]) => {
        frames.push({ x: cx - 12, y: 6, w: w + 24, h: H - 2, title: t(title), color });
        list.forEach((c, i) => nodes.push({ id: c.id, x: cx, y: y0(list.length) + i * rowH, w, h: 54, title: T(c), text: c.tech ?? "", icon: c.icon ?? "server", color }));
      });
      const firstHop = (onClient[0] ?? onServer[0]);
      const edges = firstHop ? [{ from: "__u", to: firstHop.id }] : [];
      (A.links ?? []).forEach(([a, b, proto]) => edges.push({ from: a, to: b, label: proto ?? "", dy: -5 }));
      return D.graph({ w: 800, h: H + 6, nodes, edges, frames, mirror: false });
    };

    const pipeline = [
      { icon: "git", title: { ar: "دفع الشيفرة", en: "Commit and push" }, text: { ar: "طلب دمج على فرع", en: "pull request on a branch" } },
      { icon: "gear", title: { ar: "البناء", en: "Build" }, text: { ar: "تثبيت الاعتماديات وتجميع النسخة", en: "install dependencies, compile" } },
      { icon: "test", title: { ar: "الاختبارات الآلية", en: "Automated tests" }, text: { ar: "وحدات وتكامل", en: "unit and integration" } },
      { icon: "eye", title: { ar: "الفحص الثابت والأمني", en: "Static and security scan" }, text: { ar: "تنسيق الشيفرة والثغرات", en: "lint, vulnerable packages" } },
      { icon: "layers", title: { ar: "تغليف النسخة", en: "Package" }, text: { ar: "حزمة أو صورة حاوية بإصدار", en: "versioned package or image" } },
      { icon: "rocket", title: { ar: "النشر على بيئة الاختبار", en: "Deploy to staging" }, text: { ar: "تلقائيًا بعد الدمج", en: "automatic after merge" } },
      { icon: "check", title: { ar: "اختبار الدخان والقبول", en: "Smoke and acceptance" }, text: { ar: "بوابة اعتماد", en: "approval gate" } },
      { icon: "globe", title: { ar: "النشر على الإنتاج", en: "Deploy to production" }, text: { ar: "بموافقة ثم مراقبة", en: "on approval, then monitor" } },
    ];

    const patterns = A.patterns ?? [], nTables = Object.keys(TABLES).length;
    const unitInt = TESTS.filter((x) => ["unit", "integration"].includes(x.level)).length;
    const plannedTxt = plannedEnvs.length ? plan({
      ar: `والمخطط ولم يُبنَ بعد: ${join(k, plannedEnvs.map((e) => ({ ar: `${e.ar} (${W(e).ar})`, en: `${e.en} (${W(e).en})` })))}.`,
      en: `Planned, not built yet: ${join(k, plannedEnvs.map((e) => ({ ar: `${e.ar} (${W(e).ar})`, en: `${e.en} (${W(e).en})` })))}.`,
    }) : null;
    const ciTxt = asBuilt("ci",
      { ar: `يعمل في المشروع خط تكامل مستمر${evp("ci").ar}.`, en: `The project has a continuous integration pipeline${evp("ci").en}.` },
      { ar: "لا يوجد في المشروع خط تكامل مستمر بعد؛ ويُوصى بخط يبني النسخة ويختبرها ويفحصها عند كل دفع للشيفرة، بالمراحل والبوابات المبينة أدناه.", en: "The project has no continuous integration pipeline yet. Recommended: a pipeline that builds, tests and scans the code on every push, with the stages and gates below." });
    const cdTxt = asBuilt("cd",
      { ar: `ويُنشر النظام آليًا بعد نجاح الخط${evp("cd").ar}.`, en: `Deployment runs automatically after the pipeline${evp("cd").en}.` },
      { ar: "ويُوصى بالتسليم المستمر مع بوابة موافقة قبل الإنتاج.", en: "Recommended: continuous delivery with an approval gate before production." });
    const httpsTxt = asBuilt("https",
      { ar: `وتُشفَّر الاتصالات عبر الشبكة${evp("https").ar}.`, en: `Network traffic is encrypted${evp("https").en}.` },
      { ar: "ويُوصى بتشفير كل الاتصالات عبر الشبكة (HTTPS)، إذ لا يوجد دليل عليه في المشروع بعد.", en: "Recommended: encrypt all network traffic (HTTPS); the project shows no evidence of it yet." });

    return [
      theory(k.p({
        ar: "يصف هذا الفصل كيف ينتقل النظام من الشيفرة إلى التشغيل: معمارية النشر، والبيئات، والتكامل والتسليم المستمرين، وإدارة الإعدادات والأسرار، وإجراءات الإصدار والتراجع، والمراقبة، ثم الأدوات وإعادة الاستخدام ومجموعة الوثائق. ويميّز في كل موضع بين ما هو قائم في المشروع اليوم وما يُوصى به.",
        en: "This chapter describes how the system moves from code to operation: the deployment architecture, environments, continuous integration and delivery, configuration and secrets, release and rollback, and monitoring; then tools, reuse and the documentation set. Throughout, it separates what the project has today from what is recommended.",
      })),
      !A.style && !A.components.length ? "" : k.p({
        ar: `يعتمد النظام معمارية ${t(ARCH[A.style] ?? { ar: A.style ?? "—", en: A.style ?? "—" })}${A.components.length ? ` من ${arN(A.components.length, "مكوّن", "مكونات", "مكوّنًا")}` : ""}.`,
        en: `The system follows a ${t(ARCH[A.style] ?? { ar: "", en: A.style ?? "—" })} architecture${A.components.length ? ` of ${A.components.length} component${A.components.length === 1 ? "" : "s"}` : ""}.`,
      }),

      // ======================================================= deployment architecture
      k.section({ ar: "معمارية النشر", en: "Deployment architecture" }),
      k.p({
        ar: `يبين مخطط النشر أين يعمل كل مكون وكيف تتصل المكونات: ${onClient.length ? `${ui ? "على جهاز المستخدم" : "في جهة العميل"} ${join(k, onClient.map(T))}، و` : ""}تعمل المكونات الأخرى (${join(k, onServer.map(T))}) ${prod ? `ضمن بيئة ${t(prod)}` : "على الخادم"}${external.length ? `، ويتكامل النظام مع ${external.length === 1 ? "خدمة خارجية واحدة" : arN(external.length, "خدمة خارجية", "خدمات خارجية")}` : ""}. ${t(httpsTxt)}`,
        en: `The deployment diagram shows where each component runs and how the components connect: ${onClient.length ? `${ui ? "on the user's device" : "on the client side"}, ${join(k, onClient.map(T))}; ` : ""}${prod ? `in the ${lcFirst(t(prod))} environment` : "on the server"}, ${join(k, onServer.map(T))}${external.length ? `; the system integrates with ${external.length} external service${external.length > 1 ? "s" : ""}` : ""}. ${t(httpsTxt)}`,
      }),
      A.components.length ? D.fig("c13-deploy", deployFig(), { caption: { ar: "مخطط النشر", en: "Deployment diagram" } }) : "",
      !(P.stack ?? []).length ? "" : k.table({
        caption: { ar: "مكدس التقنيات حسب الطبقة", en: "Technology stack by layer" }, id: "c13-stack", cls: "small", widths: ["22%", "30%", "48%"],
        head: [{ ar: "الطبقة", en: "Layer" }, { ar: "التقنية", en: "Technology" }, { ar: "سبب الاختيار", en: "Why" }],
        rows: (P.stack ?? []).map((s) => [t(s.layer), ar ? `تقنية ${L(s.tech)}` : s.tech, t(s.why)]),
      }),

      // ======================================================= environments
      k.section({ ar: "البيئات", en: "Environments" }),
      built.length ? k.p({
        ar: `يعمل النظام اليوم في ${arN(built.length, "بيئة", "بيئات")}: ${join(k, built.map(T))}.${plannedTxt ? ` ${t(plannedTxt)}` : ""}`,
        en: `The system runs today in ${built.length} environment${built.length === 1 ? "" : "s"}: ${join(k, built.map(T))}.${plannedTxt ? ` ${t(plannedTxt)}` : ""}`,
      }) : k.p({
        ar: `لم تُسجَّل بعد بيئة تشغيل قائمة.${plannedTxt ? ` ${t(plannedTxt)}` : ""}`,
        en: `No running environment has been recorded yet.${plannedTxt ? ` ${t(plannedTxt)}` : ""}`,
      }),
      built.length ? "" : k.tbd({ ar: "سجّل بيئات التشغيل القائمة والمخطط لها ومكان تشغيل كل منها (PROJECT.environments).", en: "Record the running and planned environments and where each runs (PROJECT.environments)." }),
      k.p(plan({
        ar: "ويُوصى بأن تكون لكل بيئة قاعدة بيانات وإعدادات وأسرار خاصة بها، وألا تنتقل نسخة إلى بيئة أعلى إلا بعد نجاحها في البيئة السابقة.",
        en: "Each environment should have its own database, settings and secrets, and a build should move to a higher environment only after it has passed in the one before.",
      })),
      envs.length ? D.fig("c13-promote", D.flow(envs.map((e, i) => ({ title: T(e), text: e.planned ? { ar: `${W(e).ar} (مخطط)`, en: `${W(e).en} (planned)` } : W(e), icon: ["code", "test", "check", "globe"][Math.min(i, 3)] })), { boxH: 70 }),
        { caption: plannedEnvs.length ? { ar: "ترقية النسخة عبر البيئات، ومنها المخطط", en: "Promotion of a build through the environments, planned ones included" } : { ar: "ترقية النسخة عبر البيئات", en: "Promotion of a build through the environments" } }) : "",
      !envs.length ? "" : k.table({
        caption: { ar: "البيئات وأغراضها", en: "Environments and their purpose" }, id: "c13-envs", cls: "small", widths: ["16%", "22%", "30%", "18%", "14%"],
        head: [{ ar: "البيئة", en: "Environment" }, { ar: "مكان التشغيل", en: "Where it runs" }, { ar: "الغرض", en: "Purpose" }, { ar: "البيانات", en: "Data" }, { ar: "الحالة", en: "Status" }],
        rows: envs.map((e) => {
          const r = envRole(e);
          const data = e === prod ? (has("backups") ? `${t(r[1])}${t({ ar: "، مع نسخ احتياطي", en: ", backed up" })}${t(evp("backups"))}` : `${t(r[1])} ${t(plan({ ar: "(يُوصى بنسخ احتياطي آلي)", en: "(automated backups recommended)" }))}`) : t(r[1]);
          const cells = [t(T(e)), t(W(e)), t(r[0]), data];
          return e.planned ? [...cells.map((c) => plan(c)), pill("planned")] : [...cells, pill("done")];
        }),
      }),

      // ======================================================= CI/CD
      k.section({ ar: "التكامل والتسليم المستمران (CI/CD)", en: "Continuous integration and delivery (CI/CD)" }),
      theory(k.p({
        ar: "التكامل المستمر (Continuous Integration) يعني دمج عمل المطورين في الفرع الرئيسي عدة مرات يوميًا مع بناء النسخة واختبارها آليًا عند كل دمج؛ والتسليم المستمر (Continuous Delivery) يعني أن كل نسخة تجتاز الخط قابلة للنشر في أي وقت بقرار واحد، أما النشر المستمر (Continuous Deployment) فينشرها تلقائيًا دون تدخل.",
        en: "Continuous integration means merging developers' work into the main branch several times a day, with the build compiled and tested automatically on every merge; continuous delivery means every build that passes the pipeline can be deployed at any time with one decision, while continuous deployment releases it automatically.",
      })),
      k.p({ ar: `${t(ciTxt)} ${t(cdTxt)}`, en: `${t(ciTxt)} ${t(cdTxt)}` }),
      D.fig("c13-cicd", D.flow(pipeline, { perRow: 4, boxH: 74 }), { caption: has("ci") ? { ar: "مراحل خط التكامل والتسليم المستمرين (نموذج مرجعي)", en: "Stages of a CI/CD pipeline (reference model)" } : { ar: "مراحل خط التكامل والتسليم المستمرين الموصى به", en: "Recommended CI/CD pipeline stages" } }),
      k.table({
        caption: has("ci") ? { ar: "بوابات الجودة في الخط", en: "Quality gates in the pipeline" } : { ar: "بوابات الجودة الموصى بها في الخط", en: "Recommended quality gates for the pipeline" }, id: "c13-gates", cls: "small", widths: ["19%", "41%", "26%", "14%"],
        head: [{ ar: "البوابة", en: "Gate" }, { ar: "الشرط", en: "Condition" }, { ar: "عند الإخفاق", en: "On failure" }, { ar: "الحالة", en: "Status" }],
        rows: [
          srow(has("ci"), [{ ar: "البناء", en: "Build" }, { ar: "تُبنى النسخة دون أخطاء أو تحذيرات حرجة.", en: "The build compiles with no errors or critical warnings." }, { ar: "يُرفض الدمج.", en: "Merge is blocked." }]),
          srow(has("ci") && has("autoTests"), [{ ar: "الاختبارات", en: "Tests" }, { ar: `تنجح كل الاختبارات الآلية (${arN(unitInt, "حالة", "حالات")} من اختبارات الوحدات والتكامل في الكتالوج).`, en: `All automated tests pass (${unitInt} unit and integration case${unitInt === 1 ? "" : "s"} in the catalogue).` }, { ar: "يُرفض الدمج.", en: "Merge is blocked." }]),
          srow(false, [{ ar: "الفحص الأمني", en: "Security scan" }, { ar: "لا توجد اعتماديات بثغرات حرجة ولا أسرار داخل الشيفرة.", en: "No dependency with a critical vulnerability and no secret in the code." }, { ar: "يُرفض الدمج حتى المعالجة.", en: "Merge blocked until fixed." }]),
          srow(false, [{ ar: "اختبار الدخان", en: "Smoke test" }, (() => { const what = ui ? { ar: "الشاشات والمسارات الرئيسية", en: "Main screens and routes" } : { ar: "نقاط الواجهة البرمجية الرئيسية", en: "The main API endpoints" }; return stg ? { ar: `تعمل ${what.ar} على بيئة ${stg.ar}.`, en: `${what.en} work on ${stg.en}.` } : { ar: `تعمل ${what.ar} في تشغيل للإصدار بإعدادات مماثلة للإنتاج.`, en: `${what.en} work in a run of the release with production-like settings.` }; })(), { ar: "لا يُرقّى الإصدار.", en: "The release is not promoted." }]),
          srow(false, [{ ar: "موافقة الإنتاج", en: "Production approval" }, { ar: `موافقة ${lead.ar} بعد اجتياز القبول.`, en: `The ${lcFirst(lead.en)} approves after acceptance.` }, stg ? { ar: `يبقى الإصدار على بيئة ${stg.ar}.`, en: `The release stays on ${stg.en}.` } : { ar: "لا يُنشر الإصدار.", en: "The release is not deployed." }]),
        ],
      }),

      // ======================================================= DevOps practices
      k.section({ ar: "ممارسات DevOps", en: "DevOps practices" }),
      theory(k.p({
        ar: "تجمع ثقافة DevOps فريقي التطوير والتشغيل حول هدف واحد: تسليم التغييرات بسرعة وأمان. وتقوم على الأتمتة، والقياس، والتغذية الراجعة السريعة، والمسؤولية المشتركة عن النظام في التشغيل.",
        en: "DevOps brings development and operations together around one goal: delivering change quickly and safely. It rests on automation, measurement, fast feedback and shared responsibility for the running system.",
      })),
      theory(D.fig("c13-devops", D.cards([
        { icon: "loop", title: { ar: "التكامل المستمر", en: "Continuous integration" }, text: { ar: "دمج صغير ومتكرر مع اختبار آلي", en: "small, frequent merges with automated tests" } },
        { icon: "rocket", title: { ar: "التسليم المستمر", en: "Continuous delivery" }, text: { ar: "كل نسخة ناجحة جاهزة للنشر", en: "every green build is releasable" } },
        { icon: "code", title: { ar: "البنية كشيفرة", en: "Infrastructure as code" }, text: { ar: "إعداد الخوادم والحاويات في ملفات مُصدَّرة", en: "servers and containers defined in versioned files" } },
        { icon: "chart", title: { ar: "المراقبة والتنبيه", en: "Monitoring and alerting" }, text: { ar: "قياس الإتاحة والأخطاء والأداء", en: "availability, errors and performance measured" } },
        { icon: "users", title: { ar: "التعاون والمسؤولية المشتركة", en: "Collaboration" }, text: { ar: "مراجعة الشيفرة ومشاركة المعرفة", en: "code review and shared knowledge" } },
        { icon: "shield", title: { ar: "الأمن ضمن الخط", en: "Security in the pipeline" }, text: { ar: "فحص الاعتماديات والأسرار آليًا", en: "dependencies and secrets scanned automatically" } },
      ], { cols: 3 }), { caption: { ar: "ممارسات DevOps", en: "DevOps practices" } })),
      k.table({
        caption: { ar: "ممارسات DevOps في المشروع: القائم والموصى به", en: "DevOps practices in the project: in place and recommended" }, id: "c13-devops-status", cls: "small", widths: ["28%", "56%", "16%"],
        head: [{ ar: "الممارسة", en: "Practice" }, { ar: "الدليل أو التوصية", en: "Evidence or recommendation" }, { ar: "الحالة", en: "Status" }],
        rows: [
          ["ci", { ar: "التكامل المستمر", en: "Continuous integration" }, { ar: "بناء الشيفرة واختبارها آليًا عند كل دفع", en: "Build and test the code automatically on every push" }],
          ["cd", { ar: "التسليم المستمر", en: "Continuous delivery" }, { ar: "نشر آلي بعد نجاح الخط، مع موافقة قبل الإنتاج", en: "Automatic deployment after the pipeline, with approval before production" }],
          ["docker", { ar: "البنية كشيفرة والحاويات", en: "Infrastructure as code and containers" }, { ar: "تعريف الخادم والحاويات في ملفات تحت التحكم في الإصدارات", en: "Server and containers defined in versioned files" }],
          ["monitoring", { ar: "المراقبة والتنبيه", en: "Monitoring and alerting" }, { ar: "فحص خارجي للإتاحة وتتبع للأخطاء مع تنبيهات", en: "External uptime check and error tracking with alerts" }],
          ["codeReview", { ar: "مراجعة الشيفرة", en: "Code review" }, { ar: "مراجعة كل تغيير قبل دمجه", en: "Every change reviewed before it is merged" }],
          ["backups", { ar: "النسخ الاحتياطي الآلي", en: "Automated backups" }, { ar: "نسخ يومي لقاعدة البيانات مع اختبار استعادة دوري", en: "Daily database backups with a periodic restore test" }],
        ].map(([key, name, rec]) => srow(has(key), [name, has(key) ? evCell(key) : rec])),
      }),

      // ======================================================= configuration and secrets
      k.section({ ar: "الإعدادات والأسرار", en: "Configuration and secrets" }),
      theory(k.p({
        ar: "القاعدة أن تُفصل الإعدادات عن الشيفرة: تُقرأ عناوين الخدمات ومفاتيح الربط وكلمات مرور قاعدة البيانات من متغيرات البيئة أو من مخزن أسرار، ولا تُكتب في الشيفرة ولا تُحفظ في نظام التحكم في الإصدارات، ويذكر ملف مثال أسماء المتغيرات دون قيمها.",
        en: "The rule is to keep configuration out of the code: service addresses, integration keys and database passwords are read from environment variables or a secret store, never written into the code or committed to version control, and an example file lists the variable names without their values.",
      })),
      k.p(`${t(asBuilt("envExample",
        { ar: `ويحتوي المشروع على ملف مثال${evp("envExample").ar} يذكر أسماء المتغيرات دون قيمها.`, en: `The project has an example file${evp("envExample").en} that lists the variable names without their values.` },
        { ar: `ويُوصى بإضافة ملف مثال (${L(".env.example")}) يذكر أسماء المتغيرات دون قيمها.`, en: "Recommended: add an example file (.env.example) that lists the variable names without their values." }))} ${t(asBuilt("secretsStore",
        { ar: `وتُحفظ أسرار الإنتاج في ${ev("secretsStore").ar || "مدير أسرار"}.`, en: `Production secrets are kept in ${ev("secretsStore").en || "a secrets manager"}.` },
        { ar: "ويُوصى بحفظ أسرار الإنتاج في مخزن الأسرار لدى منصة الاستضافة أو في مدير أسرار، لا في ملفات داخل الشيفرة.", en: "Recommended: keep production secrets in the hosting platform's secret store or a secrets manager, not in files inside the code." }))}`),
      k.table({
        caption: { ar: "قواعد إدارة الإعدادات والأسرار", en: "Configuration and secret rules" }, id: "c13-secrets", cls: "small", widths: ["22%", "62%", "16%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "القاعدة أو الدليل", en: "Rule or evidence" }, { ar: "الحالة", en: "Status" }],
        rows: [
          srow(has("secretsStore"), [{ ar: "مكان الحفظ", en: "Where kept" }, has("secretsStore") ? evCell("secretsStore") : { ar: "متغيرات البيئة على الخادم أو مخزن الأسرار في منصة الاستضافة؛ لكل بيئة قيمها الخاصة.", en: "Environment variables on the server or the hosting platform's secret store; each environment has its own values." }]),
          srow(has("envExample"), [{ ar: "ملف المثال", en: "Example file" }, has("envExample") ? evCell("envExample") : { ar: `ملف ${L(".env.example")} بأسماء المتغيرات دون قيمها.`, en: "A .env.example file with the variable names and no values." }]),
          srow(false, [{ ar: "الصلاحيات", en: "Access" }, { ar: "يطّلع على أسرار الإنتاج أقل عدد ممكن من الأشخاص، ويُسجَّل كل تغيير عليها.", en: "As few people as possible can read production secrets; every change is recorded." }]),
          srow(false, [{ ar: "التدوير", en: "Rotation" }, { ar: "تُغيَّر المفاتيح دوريًا وفورًا عند خروج عضو من الفريق أو الاشتباه في تسربها.", en: "Keys are rotated periodically, and at once when a member leaves or a leak is suspected." }]),
          ...(ui ? [srow(false, [{ ar: "شيفرة الواجهة", en: "Client code" }, { ar: "كل ما يُرسل إلى المتصفح أو التطبيق علني؛ فلا يوضع فيه أي سر.", en: "Anything shipped to the browser or app is public, so no secret goes there." }])] : []),
          srow(false, [{ ar: "الفحص", en: "Scanning" }, { ar: "فحص كل تغيير بحثًا عن أسرار مكتوبة في الشيفرة، آليًا ضمن الخط حين يوجد.", en: "Every change scanned for secrets written in the code, automatically in the pipeline once there is one." }]),
        ],
      }),

      // ======================================================= release and rollback
      k.section({ ar: "إجراءات الإصدار والتراجع", en: "Release and rollback procedures" }),
      k.procedure({
        title: { ar: "إصدار نسخة جديدة على الإنتاج", en: "Releasing a new version to production" },
        who: { ar: `المسؤول عن النشر، بموافقة ${lead.ar}`, en: `The person responsible for deployment, with the ${lcFirst(lead.en)}'s approval` },
        prerequisites: [
          { ar: `اجتياز النسخة ${has("ci") ? "الخط" : "حالات الاختبار المقررة للإصدار"} واختبار القبول${stg ? ` على بيئة ${stg.ar}` : ""}.`, en: `The build has passed ${has("ci") ? "the pipeline" : "the test cases planned for the release"} and acceptance testing${stg ? ` on ${stg.en}` : ""}.` },
          has("backups") ? { ar: `نسخة احتياطية حديثة${evp("backups").ar} تم التحقق من استعادتها.`, en: `A recent backup${evp("backups").en} whose restore has been checked.` } : { ar: "نسخة احتياطية من قاعدة البيانات تؤخذ قبل الإصدار مباشرة ويُتحقق من استعادتها.", en: "A database backup taken just before the release, with its restore checked." },
        ],
        steps: [
          { ar: "إعلان نافذة الإصدار للمستخدمين إن كان سيؤثر عليهم.", en: "Announce the release window to users if it affects them." },
          { ar: "تطبيق ترحيلات قاعدة البيانات المتوافقة مع النسختين القديمة والجديدة.", en: "Apply database migrations that work with both the old and the new version." },
          { ar: "نشر النسخة الجديدة دون إيقاف الخدمة (تبديل تدريجي أو أزرق/أخضر).", en: "Deploy the new version without downtime (rolling or blue/green switch)." },
          { ar: "تنفيذ اختبار الدخان على الإنتاج ومراقبة الأخطاء والأداء ثلاثين دقيقة.", en: "Run the smoke test on production and watch errors and performance for thirty minutes." },
          has("git") ? { ar: "وسم الإصدار في نظام التحكم بالإصدارات وتحديث ملاحظات الإصدار.", en: "Tag the release in version control and update the release notes." } : { ar: "تسجيل رقم الإصدار وتاريخه وتغييراته في ملاحظات الإصدار.", en: "Record the version number, date and changes in the release notes." },
        ],
        result: { ar: `النسخة الجديدة تعمل على الإنتاج، ومسجلة ${has("git") ? "بوسم وملاحظات إصدار" : "في ملاحظات الإصدار"}.`, en: `The new version runs in production, recorded ${has("git") ? "with a tag and release notes" : "in the release notes"}.` },
      }),
      k.procedure({
        title: { ar: "التراجع عن إصدار", en: "Rolling back a release" },
        who: { ar: "المسؤول عن النشر", en: "The person responsible for deployment" },
        steps: [
          { ar: "إيقاف الترقية فور ظهور خطأ حرج أو تدهور في الأداء بعد النشر.", en: "Stop the rollout as soon as a critical error or performance drop appears after deployment." },
          has("git") ? { ar: "إعادة نشر الوسم السابق المعروف بسلامته.", en: "Redeploy the previous known-good tag." } : { ar: "إعادة نشر النسخة السابقة المعروفة بسلامتها، المحفوظة قبل الإصدار.", en: "Redeploy the previous known-good version, kept aside before the release." },
          { ar: "عدم التراجع عن ترحيل قاعدة البيانات إلا بخطة مختبرة؛ فالترحيلات مصممة لتعمل مع النسختين.", en: "Do not reverse a database migration without a tested plan; migrations are designed to work with both versions." },
          { ar: "تسجيل العيب وتحليل سببه قبل إعادة المحاولة.", en: "Log the defect and analyse its cause before trying again." },
        ],
        result: { ar: "عودة الخدمة إلى آخر نسخة سليمة خلال دقائق.", en: "The service is back on the last good version within minutes." },
      }),

      // ======================================================= monitoring
      k.section({ ar: "المراقبة والسجلات", en: "Monitoring and logging" }),
      k.p(asBuilt("monitoring",
        { ar: `المراقبة قائمة في المشروع${evp("monitoring").ar}، وتبين الجدول التالي المؤشرات وحدود التنبيه.`, en: `Monitoring is in place${evp("monitoring").en}; the table gives the signals and alert thresholds.` },
        { ar: "لا توجد مراقبة في المشروع بعد؛ ويُوصى بفحص خارجي للإتاحة وتتبع للأخطاء، مع حدود التنبيه المبينة في الجدول التالي.", en: "No monitoring is set up yet. Recommended: an external uptime check and error tracking, with the alert thresholds in the table below." })),
      k.table({
        caption: has("monitoring") ? { ar: "مؤشرات المراقبة وحدود التنبيه", en: "Monitoring signals and alert thresholds" } : { ar: "مؤشرات المراقبة وحدود التنبيه الموصى بها", en: "Monitoring signals and recommended alert thresholds" }, id: "c13-monitor", cls: "small", widths: ["22%", "44%", "34%"],
        head: [{ ar: "المؤشر", en: "Signal" }, { ar: "الحد المستهدف", en: "Target" }, { ar: "التنبيه", en: "Alert" }],
        rows: [
          [{ ar: "الإتاحة", en: "Availability" }, avail ? { ar: `${L(`${avail.a}%`)}، أي توقف لا يتجاوز ${L(`${avail.day30Min}`)} دقيقة في كل 30 يومًا`, en: `${avail.a}%, i.e. at most ${avail.day30Min} minutes of downtime per 30 days` } : availNfr ? { ar: `${t(availNfr.measure)} ${ids(k, [availNfr.id])}`, en: `${t(availNfr.measure)} (${availNfr.id})` } : plan({ ar: "يُحدد هدف للإتاحة (لا يوجد متطلب إتاحة بعد)", en: "A target to be set (no availability requirement yet)" }), { ar: "فحص صحة كل دقيقة؛ تنبيه بعد إخفاقين متتاليين.", en: "Health check every minute; alert after two failures in a row." }],
          [{ ar: "زمن الاستجابة", en: "Response time" }, perf ? { ar: `${t(perf.measure)} ${ids(k, [perf.id])}`, en: `${t(perf.measure)} (${perf.id})` } : plan({ ar: "يُحدد هدف لزمن الاستجابة (لا يوجد متطلب أداء بعد)", en: "A target to be set (no performance requirement yet)" }), { ar: "تنبيه عند تجاوز الحد خمس دقائق متصلة.", en: "Alert when the target is exceeded for five minutes." }],
          [{ ar: "معدل الأخطاء", en: "Error rate" }, { ar: `أخطاء الخادم أقل من ${L("1%")} من الطلبات (هدف مفترض).`, en: "Server errors below 1% of requests (assumed target)." }, { ar: "تنبيه فوري عند تجاوزه.", en: "Immediate alert when exceeded." }],
          [{ ar: "الموارد", en: "Resources" }, { ar: `استخدام المعالج والذاكرة والقرص أقل من ${L("80%")}.`, en: "CPU, memory and disk below 80%." }, { ar: "تنبيه قبل الامتلاء لا بعده.", en: "Alert before the disk fills, not after." }],
          [{ ar: "الأمن", en: "Security" }, sec ? { ar: `${t(sec.measure)} ${ids(k, [sec.id])}`, en: `${t(sec.measure)} (${sec.id})` } : { ar: "محاولات الدخول الفاشلة والطلبات المرفوضة", en: "Failed sign-ins and rejected requests" }, { ar: "تنبيه عند نمط غير معتاد.", en: "Alert on an unusual pattern." }],
        ].map(([s, target, alert]) => [s, target, has("monitoring") ? alert : plan(t(alert))]),
      }),
      k.p(`${t(asBuilt("structuredLogs",
        { ar: `تُكتب السجلات بصيغة منظمة${evp("structuredLogs").ar} تتضمن وقت الطلب ومعرّفه والمستخدم والنتيجة.`, en: `Logs are structured${evp("structuredLogs").en}, with the request time, request id, user and outcome.` },
        { ar: "يُوصى بكتابة السجلات بصيغة منظمة تتضمن وقت الطلب ومعرّفه والمستخدم والنتيجة.", en: "Recommended: structured logs with the request time, request id, user and outcome." }))} ${t({
        ar: `ولا يجوز أن تحمل السجلات كلمات مرور أو بيانات دفع أو بيانات شخصية كاملة، وتُحفظ مدة محددة ثم تُحذف.${chap(k, "15-reliability-metrics") ? ` وتُناقش مقاييس الإتاحة والاعتمادية بالتفصيل في ${chap(k, "15-reliability-metrics")}.` : ""}`,
        en: `Logs must never hold passwords, payment data or full personal data, and are kept for a fixed period, then deleted.${chap(k, "15-reliability-metrics") ? ` Availability and reliability measures are discussed in ${chap(k, "15-reliability-metrics")}.` : ""}`,
      })}`),

      // ======================================================= mobile (conditional)
      ...(P.features?.mobile ? [
        k.section({ ar: "إصدار تطبيق الجوال على المتاجر", en: "Mobile app store release" }),
        k.p({
          ar: "يمر تطبيق الجوال بمسار إصدار إضافي لأن نسخه تُراجع من متجري Apple وGoogle قبل وصولها للمستخدمين، ولا يمكن سحبها من أجهزتهم بعد التثبيت؛ لذلك تبقى الواجهة البرمجية متوافقة مع الإصدارات الأقدم من التطبيق.",
          en: "The mobile app has an extra release path: Apple and Google review each version before users get it, and an installed version cannot be pulled back from devices, so the API stays compatible with older app versions.",
        }),
        theory(k.table({
          caption: { ar: "مراحل إصدار تطبيق الجوال", en: "Mobile release stages" }, id: "c13-mobile", cls: "small", widths: ["26%", "74%"],
          head: [{ ar: "المرحلة", en: "Stage" }, { ar: "ما يحدث", en: "What happens" }],
          rows: [
            [{ ar: "بناء موقَّع", en: "Signed build" }, { ar: "بناء نسخة موقعة بمفاتيح المشروع مع رقم إصدار ورقم بناء جديدين.", en: "A build signed with the project's keys, with new version and build numbers." }],
            [{ ar: "اختبار داخلي", en: "Internal testing" }, { ar: "توزيع على مختبرين عبر قنوات الاختبار في المتجرين.", en: "Distributed to testers through the stores' testing tracks." }],
            [{ ar: "بيانات المتجر", en: "Store listing" }, { ar: "الوصف والصور وسياسة الخصوصية وإفصاحات جمع البيانات وطريقة حذف الحساب.", en: "Description, screenshots, privacy policy, data-collection disclosures and account deletion." }],
            [{ ar: "المراجعة والإطلاق", en: "Review and launch" }, { ar: "إرسال للمراجعة، ثم إطلاق تدريجي لنسبة من المستخدمين مع مراقبة الأعطال.", en: "Submitted for review, then a staged rollout to a share of users while crashes are watched." }],
          ],
        })),
      ] : []),

      // ======================================================= CASE tools
      k.section({ ar: "أدوات هندسة البرمجيات بمساعدة الحاسوب (CASE)", en: "Computer-aided software engineering (CASE) tools" }),
      theory(k.p({
        ar: "أدوات CASE برمجيات تدعم أنشطة هندسة البرمجيات نفسها: أدوات عليا للتحليل والتصميم ورسم النماذج، وأدوات دنيا للبرمجة والتنقيح والاختبار، وأدوات متكاملة تغطي دورة الحياة كاملة وتربط مخرجاتها بمستودع واحد.",
        en: "CASE tools are software that supports software engineering itself: upper CASE for analysis, design and modelling; lower CASE for coding, debugging and testing; and integrated CASE that covers the whole life cycle around one repository.",
      })),
      P.tools?.length ? k.table({
        caption: { ar: "الأدوات المستخدمة في المشروع", en: "Tools used in the project" }, id: "c13-tools", cls: "small", widths: ["32%", "26%", "42%"],
        head: [{ ar: "الفئة", en: "Category" }, { ar: "الأداة", en: "Tool" }, { ar: "الاستخدام", en: "Used for" }],
        rows: P.tools.map((x) => [t(CASE_CAT[x.cat] ?? { ar: x.cat, en: x.cat }), ar ? `أداة ${L(x.name)}` : x.name, t(x.use)]),
      }) : theory(k.table({
        caption: { ar: "فئات أدوات CASE", en: "CASE tool categories" }, id: "c13-tools", cls: "small", widths: ["34%", "66%"],
        head: [{ ar: "الفئة", en: "Category" }, { ar: "أمثلة على الأنشطة المدعومة", en: "Activities supported" }],
        rows: [
          [t(CASE_CAT.upper), { ar: "إدارة المتطلبات، ورسم مخططات UML والكيانات والعلاقات، ونماذج الواجهات.", en: "Requirements management, UML and ER diagrams, interface mock-ups." }],
          [t(CASE_CAT.lower), { ar: "بيئات التطوير، والمترجمات، والمنقِّحات، وأطر الاختبار، وأدوات التحليل الثابت.", en: "IDEs, compilers, debuggers, test frameworks, static analysers." }],
          [t(CASE_CAT.integrated), { ar: "منصات تجمع إدارة العمل والمستودع والخط والوثائق.", en: "Platforms combining work tracking, repository, pipeline and documentation." }],
          [t(CASE_CAT.management), { ar: "التحكم في الإصدارات، وتتبع المهام والعيوب، والتخطيط.", en: "Version control, task and defect tracking, planning." }],
        ],
      })),

      // ======================================================= reuse, CBSE, SOA
      k.section({ ar: "إعادة الاستخدام والهندسة القائمة على المكونات", en: "Reuse and component-based engineering" }),
      theory(k.p({
        ar: "تبني الهندسة القائمة على المكونات (CBSE) النظام من مكونات مستقلة ذات واجهات محددة بدل كتابة كل شيء من الصفر، فتقل التكلفة والعيوب ويقصر زمن التسليم مقابل الاعتماد على موردي المكونات. وتمر العملية بالمراحل التالية:",
        en: "Component-based software engineering (CBSE) builds the system from independent components with defined interfaces instead of writing everything from scratch, lowering cost and defects and shortening delivery at the price of depending on component suppliers. The process runs through these stages:",
      })),
      D.fig("c13-cbse", D.flow([
        { icon: "search", title: { ar: "البحث عن مكونات", en: "Search for components" } },
        { icon: "check", title: { ar: "التأهيل", en: "Qualification" }, text: { ar: "الترخيص والأمان والصيانة", en: "licence, security, upkeep" } },
        { icon: "wrench", title: { ar: "التكييف", en: "Adaptation" }, text: { ar: "إعداد وتغليف", en: "configure, wrap" } },
        { icon: "layers", title: { ar: "التركيب", en: "Composition" }, text: { ar: "ربط المكونات بالواجهات", en: "wire components together" } },
        { icon: "loop", title: { ar: "التحديث", en: "Update" }, text: { ar: "متابعة الإصدارات الجديدة", en: "track new versions" } },
      ], { boxH: 70 }), { caption: { ar: "مراحل الهندسة القائمة على المكونات", en: "CBSE process" } }),
      k.table({
        caption: { ar: "أنواع إعادة الاستخدام", en: "Types of reuse" }, id: "c13-reuse", cls: "small", widths: ["26%", "40%", "34%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "المعنى", en: "Meaning" }, { ar: "في هذا المشروع", en: "In this project" }],
        rows: [
          [{ ar: "إعادة استخدام النظام أو التطبيق", en: "Application system reuse" }, { ar: "استخدام منتج جاهز كما هو أو بعد إعداده.", en: "Using a ready product as is or configured." }, external.length ? { ar: `الخدمات الخارجية: ${external.map((c) => t(T(c))).join("، ")}`, en: `External services: ${external.map((c) => t(T(c))).join(", ")}` } : { ar: "لا يوجد", en: "None" }],
          [{ ar: "إعادة استخدام المكونات والأطر", en: "Component and framework reuse" }, { ar: "مكتبات وأطر جاهزة تُبنى عليها الشيفرة.", en: "Ready libraries and frameworks the code is built on." }, { ar: (P.stack ?? []).map((s) => L(s.tech)).join("، "), en: (P.stack ?? []).map((s) => s.tech).join(", ") }],
          [{ ar: "إعادة استخدام التصميم والأنماط", en: "Design and pattern reuse" }, { ar: "تطبيق أنماط تصميم ومعماريات معروفة.", en: "Applying known design patterns and architectures." }, { ar: `معمارية ${t(ARCH[A.style] ?? { ar: A.style ?? "—", en: "" })}${patterns.length ? `، والأنماط: ${patterns.map((x) => L(x.name)).join("، ")}` : ""}`, en: `${t(ARCH[A.style] ?? { ar: "", en: A.style ?? "—" })} architecture${patterns.length ? `; patterns: ${patterns.map((x) => x.name).join("; ")}` : ""}` }],
          [{ ar: "إعادة استخدام الدوال والأصناف", en: "Function and class reuse" }, { ar: "وحدات داخلية مشتركة بين أجزاء النظام.", en: "Internal units shared across the system." }, patterns.length ? { ar: `الوحدات المشتركة في: ${patterns.map((x) => t(x.where)).join("؛ ")}`, en: `Shared units in: ${patterns.map((x) => t(x.where)).join("; ")}` } : plan({ ar: "يُوصى بوحدات مشتركة للخدمات والوصول إلى البيانات.", en: "Recommended: shared service and data-access modules." })],
          [{ ar: "الصندوق الأسود مقابل الأبيض", en: "Black-box vs white-box reuse" }, { ar: "استخدام المكون عبر واجهته فقط، أو تعديل شيفرته.", en: "Using a component only through its interface, or changing its code." }, { ar: "يُفضَّل الصندوق الأسود لتسهيل التحديث.", en: "Black-box preferred to keep updates easy." }],
          [{ ar: "أفقي مقابل رأسي", en: "Horizontal vs vertical reuse" }, { ar: "مكونات عامة لكل المجالات، أو خاصة بمجال عمل واحد.", en: "Generic components for any domain, or specific to one business domain." }, { ar: "معظم المكونات المستخدمة أفقية عامة.", en: "Most components used are horizontal." }],
        ],
      }),
      k.sub({ ar: "منظور المعمارية الموجهة بالخدمات", en: "Service-oriented (SOA) view" }),
      k.p({
        ar: `تنظر المعمارية الموجهة بالخدمات (SOA) إلى النظام كمجموعة خدمات مستقلة تتواصل عبر عقود واجهات معلنة.${API.length ? ` ويقدم النظام واجهة برمجية من ${arN(API.length, "نقطة", "نقاط")} تمثل عقد الخدمة الذي يعتمد عليه ${ui ? "الواجهات" : "العملاء"}،` : ""} ويبين الجدول الخصائص التي ينبغي أن يحققها عقد الخدمة:`,
        en: `Service-oriented architecture (SOA) sees the system as a set of independent services that communicate through published interface contracts.${API.length ? ` The system's API of ${API.length} endpoint${API.length === 1 ? "" : "s"} is the service contract the clients rely on; the table gives` : " The table gives"} the characteristics a service contract should have:`,
      }),
      theory(k.table({
        caption: { ar: "خصائص الخدمة في المعمارية الموجهة بالخدمات", en: "SOA service characteristics" }, id: "c13-soa", cls: "small", widths: ["28%", "72%"],
        head: [{ ar: "الخاصية", en: "Characteristic" }, { ar: "المعنى", en: "Meaning" }],
        rows: [
          [{ ar: "عقد خدمة موحد", en: "Standardised contract" }, { ar: "مدخلات ومخرجات ورموز أخطاء موثقة لكل نقطة.", en: "Documented inputs, outputs and error codes for each endpoint." }],
          [{ ar: "الاقتران الضعيف", en: "Loose coupling" }, { ar: "يتغير تنفيذ الخدمة دون أن يتأثر مستخدموها ما دام العقد ثابتًا.", en: "A service's implementation can change without affecting its consumers while the contract holds." }],
          [{ ar: "التجريد", en: "Abstraction" }, { ar: "تخفي الخدمة تفاصيلها الداخلية وقاعدة بياناتها.", en: "The service hides its internals and database." }],
          [{ ar: "قابلية إعادة الاستخدام", en: "Reusability" }, { ar: "يمكن أن تخدم الواجهة نفسها أكثر من عميل.", en: "The same interface can serve more than one client." }],
          [{ ar: "الاستقلالية", en: "Autonomy" }, { ar: "تتحكم الخدمة في مواردها وتُنشر مستقلة.", en: "The service controls its own resources and is deployed on its own." }],
          [{ ar: "انعدام الحالة", en: "Statelessness" }, { ar: "لا تحتفظ الخدمة بحالة المحادثة بين الطلبات؛ كل طلب يحمل ما يحتاجه.", en: "The service keeps no conversation state between requests; each request carries what it needs." }],
          [{ ar: "قابلية الاكتشاف", en: "Discoverability" }, { ar: "وصف الخدمة منشور، كتوثيق الواجهة البرمجية.", en: "The service description is published, for example as API documentation." }],
          [{ ar: "قابلية التركيب", en: "Composability" }, { ar: "تُجمع الخدمات لبناء عمليات أكبر.", en: "Services are combined to build larger processes." }],
        ],
      })),

      // ======================================================= documentation set
      k.section({ ar: "مجموعة الوثائق", en: "Documentation set" }),
      k.table({
        caption: { ar: "وثائق المشروع وموقعها", en: "Project documents and where they are" }, id: "c13-docs", cls: "small", widths: ["30%", "40%", "30%"],
        head: [{ ar: "الوثيقة", en: "Document" }, { ar: "المحتوى", en: "Content" }, { ar: "الموقع", en: "Where" }],
        rows: [
          // a row that points into this document appears only when the chapters it names are present
          ...[
          [{ ar: "مواصفات المتطلبات (SRS)", en: "Requirements specification (SRS)" }, { ar: "المتطلبات الوظيفية وغير الوظيفية وحالات الاستخدام", en: "Functional and non-functional requirements, use cases" }, ["03-requirements", "04-analysis-models"]],
          [{ ar: "وثيقة التصميم (SDD)", en: "Design description (SDD)" }, { ar: "المعمارية والبيانات والواجهات", en: "Architecture, data and interfaces" }, ["05-architecture-design", "06-data-design", "07-interface-design"]],
          [{ ar: "خطة الاختبار", en: "Test plan" }, { ar: "الاستراتيجية وحالات الاختبار والمعايير", en: "Strategy, test cases and criteria" }, ["11-quality", "12-testing"]],
          ].map(([d, c, stems]) => { const ns = stems.map((x) => chapNo(k, x)).filter(Boolean); return ns.length ? [d, c, { ar: `هذه الوثيقة، ${ns.length > 1 ? "الفصول" : "الفصل"} ${ns.join("، ")}`, en: `This document, chapter${ns.length > 1 ? "s" : ""} ${ns.join(", ")}` }] : null; }).filter(Boolean),
          ...(!API.length ? [] : [[{ ar: "مرجع الواجهة البرمجية", en: "API reference" }, { ar: `${arN(API.length, "نقطة", "نقاط")} بمدخلاتها ومخرجاتها`, en: `${API.length} endpoint${API.length === 1 ? "" : "s"} with inputs and outputs` }, plan({ ar: "يُوصى بتوليده من الشيفرة ونشره مع كل إصدار.", en: "Recommended: generated from the code and published with each release." })]]),
          ui ? [{ ar: "دليل المستخدم ودليل المسؤول", en: "User and administrator guides" }, { ar: "استخدام النظام وإدارته خطوة بخطوة", en: "Using and running the system step by step" }, plan({ ar: "مخطط: وثيقة مستقلة عند التسليم.", en: "Planned: a separate document at handover." })]
            : [{ ar: "دليل المطوّر المستخدم للواجهة البرمجية", en: "API client developer guide" }, { ar: "المصادقة والطلبات الشائعة والأخطاء", en: "Authentication, common requests and errors" }, plan({ ar: "مخطط: وثيقة مستقلة عند التسليم.", en: "Planned: a separate document at handover." })],
          [{ ar: "ملاحظات الإصدار", en: "Release notes" }, { ar: "ما تغيّر في كل إصدار", en: "What changed in each release" }, has("git") ? plan({ ar: "يُوصى بحفظها في المستودع مع كل وسم إصدار.", en: "Recommended: kept in the repository with each release tag." }) : plan({ ar: "يُوصى بحفظها مع الشيفرة لكل إصدار.", en: "Recommended: kept with the code for each release." })],
          [{ ar: "دليل التشغيل", en: "Operations runbook" }, { ar: "النشر والتراجع والنسخ الاحتياطي والاستعادة", en: "Deployment, rollback, backup and restore" }, `${t({ ar: "مُلخَّص في هذا الفصل.", en: "Summarised in this chapter." })} ${t(plan({ ar: "ويُوصى بدليل كامل يُحفظ مع الشيفرة.", en: "A full runbook kept with the code is recommended." }))}`],
        ],
      }),

      // ======================================================= go-live checklist
      k.section({ ar: "قائمة التحقق قبل الإطلاق", en: "Go-live checklist" }),
      k.checklist([
        { ar: "اجتياز كل حالات الاختبار الإلزامية وعدم وجود عيوب حرجة أو عالية مفتوحة.", en: "All Must test cases passed; no open critical or high defects." },
        { ar: `إعداد أسرار الإنتاج ومتغيراته، وعدم وجود أي سر في ${has("git") ? "المستودع" : "الشيفرة"}.`, en: `Production secrets and variables set; no secret in the ${has("git") ? "repository" : "code"}.` },
        pick("backups", { ar: `نسخ احتياطي لقاعدة البيانات${evp("backups").ar} يشمل ${arN(nTables, "جدول", "جداول", "جدولًا")}، مع اختبار استعادة ناجح.`, en: `Database backups${evp("backups").en} covering ${nTables} table${nTables === 1 ? "" : "s"}, with a successful restore test.` },
          plan({ ar: `إعداد نسخ احتياطي آلي لقاعدة البيانات يشمل ${arN(nTables, "جدول", "جداول", "جدولًا")}، مع اختبار استعادة ناجح.`, en: `Automated database backups set up for the ${nTables} table${nTables === 1 ? "" : "s"}, with a successful restore test.` })),
        { ar: "شهادة TLS سارية وتحويل كل الطلبات إلى HTTPS.", en: "A valid TLS certificate and every request redirected to HTTPS." },
        pick("monitoring", { ar: "المراقبة والتنبيهات تعمل وتصل إلى المسؤول المناوب.", en: "Monitoring and alerts work and reach the person on call." }, plan({ ar: "إعداد المراقبة والتنبيهات والتأكد من وصولها إلى المسؤول المناوب.", en: "Monitoring and alerts set up and reaching the person on call." })),
        stg ? { ar: `إجراء التراجع مجرَّب على بيئة ${stg.ar}.`, en: `The rollback procedure rehearsed on ${stg.en}.` } : { ar: "إجراء التراجع مجرَّب مرة واحدة على الأقل قبل الإطلاق.", en: "The rollback procedure rehearsed at least once before launch." },
        ...(P.features?.personalData ? [pick("privacyPolicy", { ar: `سياسة الخصوصية منشورة${evp("privacyPolicy").ar}، ومدد الاحتفاظ بالبيانات محددة.`, en: `Privacy policy published${evp("privacyPolicy").en} and data retention periods set.` },
          plan({ ar: "كتابة سياسة الخصوصية ونشرها، وتحديد مدد الاحتفاظ بالبيانات.", en: "Privacy policy written and published; data retention periods set." }))] : []),
        { ar: "توقيع الجهة المالكة على محضر القبول.", en: "The owner has signed the acceptance record." },
      ], { caption: { ar: "قائمة التحقق قبل الإطلاق", en: "Go-live checklist" } }),
    ];
  },
};

const ARCH = {
  layered: { ar: "الطبقات", en: "layered" }, "client-server": { ar: "العميل والخادم", en: "client-server" }, mvc: { ar: "النموذج والعرض والمتحكم", en: "MVC" },
  microservices: { ar: "الخدمات المصغرة", en: "microservices" }, "event-driven": { ar: "القائمة على الأحداث", en: "event-driven" }, serverless: { ar: "بدون خادم", en: "serverless" },
};
