// Chapter 12 — Testing: fundamentals, V-model, levels, black-box and white-box design, test catalogue, criteria, defects.
// Built from TESTS, FR / NFR, ASSUMPTIONS.codeSample (listing + flow graph), N.vg, N.halstead, N.trace, N.cpm, and the
// optional TESTDESIGN registry (EP / BVA ranges, a decision table, a state machine) for the worked black-box examples.
// For a real project: fill TESTS from the real test plan, put one real 10–30 line function in codeSample with its flow
// graph, and fill TESTDESIGN from a real input range, a real business rule and a real entity life cycle.
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { ACTIVITIES, ASSUMPTIONS as AS, FR, N, NFR, OWNERS, PROJECT as P, SCREENS, TESTS } from "../data/model.mjs";
import { arN, asBuilt, chap, evidenceOf, fmt, has, ids, LEVEL, plan, TECH, T } from "./_lib.mjs";

// optional: { ranges:[…], decision:{…}, states:{…} } — see model.mjs. Without TESTDESIGN.states, the first state machine
// of STATES (chapter 4) is used, so a project describes each life cycle once.
const fromStates = (m) => m && { entity: { ar: m.ar, en: m.en }, states: [...m.states].sort((x, y) => (y.id === m.initial) - (x.id === m.initial)).map((x) => ({ id: x.id, label: { ar: x.ar, en: x.en } })),
  transitions: m.transitions.map(([from, to, ev]) => [from, ev, to]), finals: m.final ?? [], perRow: m.perRow };
const TD = M.TESTDESIGN || M.STATES?.length ? { ...(M.TESTDESIGN ?? {}), states: M.TESTDESIGN?.states ?? fromStates(M.STATES?.[0]) } : null;
const LEVEL_PURPOSE = {
  unit: { ar: "تتحقق من كل وحدة برمجية (دالة أو صنف) معزولة عن بقية النظام.", en: "Verifies each code unit (function or class) in isolation from the rest of the system." },
  integration: { ar: "تتحقق من الواجهات وتبادل البيانات بين الوحدات والخدمات.", en: "Verifies the interfaces and data exchange between units and services." },
  system: { ar: "تتحقق من النظام كاملًا مقابل المتطلبات الوظيفية وغير الوظيفية.", en: "Verifies the complete system against the functional and non-functional requirements." },
  acceptance: { ar: "يتحقق المستخدم أو الجهة المالكة من أن النظام يلبي احتياج العمل.", en: "The user or owner validates that the system meets the business need." },
  inspection: { ar: "مراجعة ثابتة للمخرجات دون تشغيل (وثائق، إعدادات، شيفرة).", en: "Static review of work products without execution (documents, configuration, code)." },
};
const LEVEL_ORDER = ["unit", "integration", "system", "acceptance", "inspection"];
// planned versus run: a test counts as run only with evidence (TESTS[].evidence or .result) and without planned: true or
// status: "planned"; until then it is a planned case, never "tested"
const ran = (x) => !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result);
const ARCH = {
  layered: { ar: "الطبقات", en: "layered" }, "client-server": { ar: "العميل والخادم", en: "client-server" }, mvc: { ar: "النموذج والعرض والمتحكم", en: "MVC" },
  microservices: { ar: "الخدمات المصغرة", en: "microservices" }, "event-driven": { ar: "القائمة على الأحداث", en: "event-driven" }, serverless: { ar: "بدون خادم", en: "serverless" },
};
// key: the PRACTICES entry whose evidence names the tool (null = no practice key: the row stays a recommendation)
const DEFAULT_TOOLS = [
  { key: "autoTests", purpose: { ar: "اختبار الوحدات", en: "Unit tests" }, level: { ar: "وحدة", en: "Unit" } },
  { key: null, purpose: { ar: "اختبار الواجهة البرمجية والتكامل", en: "API and integration tests" }, level: { ar: "تكامل", en: "Integration" } },
  { key: "e2e", purpose: { ar: "اختبار الواجهة من طرف إلى طرف", en: "End-to-end UI tests" }, level: { ar: "نظام", en: "System" } },
  { key: null, purpose: { ar: "اختبار الحمل والأداء", en: "Load and performance tests" }, level: { ar: "نظام", en: "System" } },
  { key: "coverage", purpose: { ar: "قياس التغطية", en: "Coverage measurement" }, level: { ar: "وحدة", en: "Unit" } },
  { key: "lint", purpose: { ar: "التحليل الثابت", en: "Static analysis" }, level: { ar: "وحدة", en: "Unit" } },
  { key: null, purpose: { ar: "تتبع العيوب", en: "Defect tracking" }, level: { ar: "كل المستويات", en: "All levels" } },
];
// the environment system and acceptance tests run on: a built (not planned) staging/test environment, and only when
// PRACTICES.staging says one exists; otherwise null and the chapter recommends one
const stagingEnv = () => {
  if (!has("staging")) return null;
  const e = (P.environments ?? []).find((x) => !x.planned && /stag|test|qa|uat|pre/i.test(`${x.id} ${x.en}`));
  return e ? { ar: e.ar, en: e.en } : { ar: "التجهيز", en: "staging" };
};
// where tests run until a staging environment exists: the first built environment that is not production
const devEnv = () => { const envs = P.environments ?? []; return envs.find((x) => !x.planned && x !== envs.at(-1) && !/prod|live/i.test(`${x.id} ${x.en}`)) ?? null; };

export default {
  title: { ar: "الاختبار وضمان صحة البرمجيات", en: "Software Testing" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const V = N?.vg, H = N?.halstead, CS = AS.codeSample;
    const levels = LEVEL_ORDER.filter((l) => TESTS.some((x) => x.level === l));
    const byLevel = (l) => TESTS.filter((x) => x.level === l);
    const techs = [...new Set(TESTS.map((x) => x.technique))];
    const frM = FR.filter((f) => f.pri === "M").length;
    const hasUI = SCREENS.length > 0, nRun = TESTS.filter(ran).length, anyRun = nRun > 0;
    const lvlList = (ls) => ls.filter((l) => byLevel(l).length).map((l) => t(LEVEL[l]).toLowerCase());
    const countIn = (ls) => ls.reduce((s, l) => s + byLevel(l).length, 0);
    // as built: tools, environments and automation are stated only when PRACTICES has them
    const isLatin = (x) => /^[\x00-\x7F]*$/.test(String(x));
    const evd = (key) => { const e = evidenceOf(key); return e ? { ar: isLatin(e.ar) ? L(e.ar) : e.ar, en: e.en } : null; };
    const evIn = (key) => { const e = evd(key); return e ? { ar: ` (${e.ar})`, en: ` (${e.en})` } : { ar: "", en: "" }; };
    const status = (ok) => (ok ? `<span class="pill lo">${t({ ar: "قائم", en: "In place" })}</span>` : `<span class="pill md">${t({ ar: "موصى به", en: "Recommended" })}</span>`);
    const stg = stagingEnv(), dev = devEnv();
    const envName = stg ?? dev ?? null;
    const stgFact = stg && asBuilt("staging", { ar: `تُنفَّذ اختبارات النظام والقبول على بيئة «${stg.ar}» المطابقة للإنتاج`, en: `System and acceptance tests run on the ${stg.en} environment, which mirrors production` });
    const autoAdvice2 = plan({ ar: "ويُوصى بأتمتة اختبارات الوحدات والتكامل لتُشغَّل بأمر واحد قبل كل إصدار.", en: "Recommended: automate the unit and integration tests so they run with one command before every release." });
    const ciAdvice = plan({ ar: "ويُوصى بتشغيله آليًا في خط تكامل مستمر قبل كل دمج.", en: "Recommended: run it automatically in a continuous-integration pipeline before every merge." });
    const autoAdvice = plan({ ar: "ويُوصى بأتمتة حالاته الإلزامية لتُشغَّل بأمر واحد.", en: "Recommended: automate its Must cases so they run with one command." });
    const stagingAdvice = plan({ ar: `ويُوصى بإعداد خادم تجهيز (Staging) مطابق للإنتاج${chap(k, "13-deployment-devops") ? ` (${chap(k, "13-deployment-devops")})` : ""}`, en: `Recommended: set up a staging server that mirrors production${chap(k, "13-deployment-devops") ? ` (${chap(k, "13-deployment-devops")})` : ""}` });
    // the cases on one side of verification / validation, by the levels that have any ("none yet" when empty)
    const vvCell = (ls) => { const n = countIn(ls); return n ? { ar: `${arN(n, "حالة", "حالات", "حالة")} (${lvlList(ls).join("، ")})`, en: `${n} case${n === 1 ? "" : "s"} (${lvlList(ls).join(", ")})` } : { ar: "لا حالات بعد", en: "None yet" }; };
    const metricsAt = chap(k, "11-quality") || chap(k, "15-reliability-metrics"); // defect density and DRE: chapter 11, else 15, else no clause
    const stateLabel = (id) => { const s = (TD?.states?.states ?? []).find((x) => (x.id ?? x) === id); return s?.label ? t(s.label) : L(id); };

    // ---------------- V-model (generic left/right pairs with test counts from TESTS)
    const vPairs = [
      [{ ar: "المتطلبات والاحتياج", en: "Requirements and need" }, { ar: "اختبار القبول", en: "Acceptance testing" }, "acceptance"],
      [{ ar: "مواصفات النظام", en: "System specification" }, { ar: "اختبار النظام", en: "System testing" }, "system"],
      [{ ar: "تصميم المعمارية", en: "Architecture design" }, { ar: "اختبار التكامل", en: "Integration testing" }, "integration"],
      [{ ar: "التصميم التفصيلي", en: "Detailed design" }, { ar: "اختبار الوحدات", en: "Unit testing" }, "unit"],
    ];
    const vNodes = [], vEdges = [];
    vPairs.forEach(([l, r, lvl], i) => {
      const y = 8 + i * 58, x = 10 + i * 50, cnt = byLevel(lvl).length;
      vNodes.push({ id: `l${i}`, x, y, w: 200, h: 46, title: l, color: "brand" });
      vNodes.push({ id: `r${i}`, x: 800 - x - 200, y, w: 200, h: 46, title: r, ...(cnt ? { text: { ar: `${arN(cnt, "حالة", "حالات", "حالة")}`, en: `${cnt} test case${cnt === 1 ? "" : "s"}` } } : {}), color: cnt ? "mint" : "grey" });
      vEdges.push({ from: `l${i}`, to: `r${i}`, dash: true, label: { ar: "يتحقق منه", en: "verified by" } });
      if (i) { vEdges.push({ from: `l${i - 1}`, to: `l${i}` }); vEdges.push({ from: `r${i}`, to: `r${i - 1}` }); }
    });
    vNodes.push({ id: "code", x: 290, y: 8 + 4 * 58, w: 220, h: 44, title: { ar: "البرمجة", en: "Coding" }, color: "sand", icon: "code" });
    vEdges.push({ from: "l3", to: "code" }, { from: "code", to: "r3" });

    // ---------------- flow graph of the code sample (layered by longest path from the entry node)
    const cfgFig = () => {
      const { nodes, edges } = CS.cfg; const out = (n) => edges.filter(([a]) => a === n).map(([, b]) => b);
      const depth = Object.fromEntries(nodes.map((n) => [n, 0]));
      for (let pass = 0; pass < nodes.length; pass++) edges.forEach(([a, b]) => { if (depth[b] < depth[a] + 1) depth[b] = depth[a] + 1; });
      const nLev = Math.max(...Object.values(depth)) + 1, rows = Array.from({ length: nLev }, () => []);
      nodes.forEach((n) => rows[depth[n]].push(n));
      const W = 600, rowH = 54, g = [];
      rows.forEach((r, y) => r.forEach((n, i) => {
        const dec = out(n).length > 1, sink = !out(n).length;
        g.push({ id: n, x: (W / (r.length + 1)) * (i + 1) - 22, y: 6 + y * rowH, w: 44, h: 34, shape: "circle", title: n, color: sink ? "grey" : dec ? "brand2" : "brand", fs: 11.5 });
      }));
      const pos = Object.fromEntries(g.map((n) => [n.id, n])); let lane = 0;
      const es = edges.map(([a, b]) => {
        if (depth[b] - depth[a] <= 1) return { from: a, to: b };
        const x = 70 - (lane++ % 5) * 11, ya = pos[a].y + pos[a].h / 2, yb = pos[b].y + pos[b].h / 2; // a lane left of every node
        return { from: a, to: b, fs: "l", ts: "l", via: [[x, ya], [x, yb]] };
      });
      return D.graph({ w: W, h: 12 + nLev * rowH, nodes: g, edges: es, width: 72, maxH: 200 });
    };
    // basis paths: all simple entry→exit paths, shortest first, keeping those that add an unused edge, up to V(G)
    const basisPaths = () => {
      const { nodes, edges } = CS.cfg; const entry = nodes[0]; const exits = nodes.filter((n) => !edges.some(([a]) => a === n));
      const all = []; const walk = (n, path) => { if (all.length > 400) return; if (exits.includes(n)) { all.push(path); return; } edges.filter(([a]) => a === n).forEach(([, b]) => { if (!path.includes(b)) walk(b, [...path, b]); }); };
      walk(entry, [entry]); all.sort((a, b) => a.length - b.length);
      const used = new Set(), keep = [];
      for (const p of all) {
        const es = p.slice(1).map((b, i) => `${p[i]}>${b}`); const fresh = es.filter((e) => !used.has(e));
        if (fresh.length || !keep.length) { keep.push({ p, fresh }); es.forEach((e) => used.add(e)); }
        if (keep.length >= (V?.VG ?? V?.VGd ?? 99)) break;
      }
      return keep;
    };
    const decisionBranches = CS?.cfg ? CS.cfg.edges.filter(([a]) => CS.cfg.edges.filter(([x]) => x === a).length > 1).length : 2 * (V?.decisions ?? 0);

    // ---------------- BVA values for one range variable
    const bva = (r) => { const st = r.step ?? 1; const nom = r.nominal ?? Math.round((r.min + r.max) / 2 / st) * st; const f = (x) => Number(x.toFixed(6)); return { normal: [r.min, f(r.min + st), nom, f(r.max - st), r.max], robust: [f(r.min - st), f(r.max + st)] }; };
    const nR = TD?.ranges?.length ?? 0;

    // ---------------- state machine diagram
    const stateFig = () => {
      const S = TD.states; const n = S.states.length; const per = Math.min(4, S.perRow ?? 4, n); const rows = Math.ceil(n / per);
      const bw = 138, gapX = per > 1 ? (750 - per * bw) / (per - 1) : 0;
      const rowY = (r) => 56 + r * 140, idx = Object.fromEntries(S.states.map((s, i) => [s.id ?? s, i]));
      const nodes = S.states.map((s, i) => ({ id: s.id ?? s, x: 30 + (i % per) * (bw + gapX), y: rowY(Math.floor(i / per)), w: bw, h: 46, shape: "ellipse", title: s.label ?? s.id ?? s, color: (S.finals ?? []).includes(s.id ?? s) ? "grey" : "brand" }));
      const first = nodes[0];
      nodes.push({ id: "__s", x: 4, y: first.y + 15, w: 16, h: 16, shape: "start" });
      const cx = (n) => n.x + n.w / 2; let up = 0, down = 0;
      const edges = [{ from: "__s", to: first.id }].concat(S.transitions.map(([a, ev, b]) => {
        const A = nodes[idx[a]], B = nodes[idx[b]], ca = idx[a] % per, cb = idx[b] % per;
        if (A.y !== B.y || cb - ca === 1) return { from: a, to: b, label: ev, dy: -6 };
        if (cb > ca) { const y = A.y - 16 - 12 * (up++ % 2); return { from: a, to: b, label: ev, fs: "t", ts: "t", via: [[cx(A) + 12, y], [cx(B) - 12, y]], dy: -6 }; }
        const y = A.y + A.h + 16 + 12 * (down++ % 2); return { from: a, to: b, label: ev, fs: "b", ts: "b", via: [[cx(A) - 12, y], [cx(B) + 12, y]], dy: 12 };
      }));
      return D.graph({ w: 800, h: rowY(rows - 1) + 46 + (down ? 44 : 10), nodes, edges });
    };

    // ---------------- test activities in the plan (name or owner about testing)
    const testActs = (N?.cpm?.rows ?? []).filter((r) => { const a = ACTIVITIES.find((x) => x.id === r.id); return a && /test|qa|quality/i.test(`${a.en} ${a.owner}`); });
    const archName = ARCH[P.architecture?.style] ?? { ar: P.architecture?.style ?? "", en: P.architecture?.style ?? "" };

    return [
      k.p({
        ar: `يحدد هذا الفصل استراتيجية الاختبار وتصميم حالات الاختبار ومعايير البدء والانتهاء وإدارة العيوب. يضم كتالوج الاختبار ${arN(TESTS.length, "حالة", "حالات", "حالة")} ${anyRun ? `نُفذت منها ${nRun}` : "مخططة لم يُنفَّذ أي منها بعد"}، ولـ${L(`${N?.trace?.frTested ?? 0}/${FR.length}`)} من المتطلبات الوظيفية${NFR.length ? ` و${L(`${N?.trace?.nfrTested ?? 0}/${NFR.length}`)} من المتطلبات غير الوظيفية` : ""} حالة اختبار واحدة على الأقل.`,
        en: `This chapter sets out the test strategy, the design of test cases, the entry and exit criteria and defect management. The test catalogue holds ${TESTS.length} test case${TESTS.length === 1 ? "" : "s"}, ${anyRun ? `${nRun} of them run` : "all planned and none run yet"}; ${N?.trace?.frTested ?? 0} of ${FR.length} functional${NFR.length ? ` and ${N?.trace?.nfrTested ?? 0} of ${NFR.length} non-functional` : ""} requirements have at least one test case.`,
      }),

      // ======================================================= fundamentals
      k.section({ ar: "أساسيات الاختبار", en: "Testing fundamentals" }),
      k.p({
        ar: "الاختبار هو تشغيل البرنامج بقصد اكتشاف العيوب وتقديم دليل موضوعي على جودته؛ فهو يكشف وجود العيوب ولا يثبت خلوّ البرنامج منها. وتتلخص أهدافه في ما يلي:",
        en: "Testing is the execution of a program with the intent of finding defects and giving objective evidence of its quality; it shows the presence of defects, never their absence. Its objectives are:",
      }),
      k.list([
        { ar: "اكتشاف العيوب قبل وصولها إلى المستخدم.", en: "Find defects before they reach the user." },
        { ar: "التحقق من أن النظام يطابق المتطلبات والمواصفات.", en: "Verify that the system meets its requirements and specification." },
        { ar: "بناء الثقة في مستوى الجودة قبل الإطلاق.", en: "Build confidence in the level of quality before release." },
        { ar: "تقديم معلومات لاتخاذ قرار الإطلاق.", en: "Provide information for the release decision." },
        { ar: "منع العيوب عبر مراجعة المتطلبات والتصميم مبكرًا.", en: "Prevent defects by reviewing requirements and design early." },
        { ar: "خفض مخاطر الإخفاق في التشغيل وتكلفته.", en: "Reduce the risk and cost of failure in operation." },
      ], { ordered: true }),
      k.table({
        caption: { ar: "المبادئ السبعة للاختبار", en: "The seven testing principles" }, id: "c12-principles", cls: "small", widths: ["30%", "70%"],
        head: [{ ar: "المبدأ", en: "Principle" }, { ar: "معناه في هذا المشروع", en: "What it means for this project" }],
        rows: [
          [{ ar: "الاختبار يُظهر وجود العيوب", en: "Testing shows the presence of defects" }, { ar: "نجاح الحالات لا يعني خلو النظام من العيوب؛ لذلك تُتابع العيوب بعد الإطلاق أيضًا.", en: "Passing cases do not prove the system is defect-free; defects are tracked after release too." }],
          [{ ar: "الاختبار الشامل مستحيل", en: "Exhaustive testing is impossible" }, { ar: "تُختار الحالات بتقنيات التصميم (التكافؤ، القيم الحدية، جداول القرار) وبحسب المخاطر.", en: "Cases are chosen with design techniques (partitions, boundaries, decision tables) and by risk." }],
          [{ ar: "الاختبار المبكر", en: "Early testing" }, { ar: "تُراجع المتطلبات والتصميم قبل البرمجة ضمن نموذج V.", en: "Requirements and design are reviewed before coding, following the V-model." }],
          [{ ar: "تجمّع العيوب", en: "Defect clustering" }, { ar: `يُركَّز الجهد على الوحدات ذات المخاطر الأعلى والمنطق الأعقد مثل ${CS?.name ? `الدالة ${L(`${CS.name}()`)}` : "منطق الأعمال"}.`, en: `Effort concentrates on the riskiest modules and the most complex logic, such as ${CS?.name ? `${CS.name}()` : "the business rules"}.` }],
          [{ ar: "مفارقة المبيد", en: "Pesticide paradox" }, { ar: "تُراجع حالات الاختبار وتُحدَّث مع كل إصدار حتى تظل قادرة على كشف عيوب جديدة.", en: "Test cases are reviewed and refreshed each release so they keep finding new defects." }],
          [{ ar: "الاختبار يعتمد على السياق", en: "Testing is context dependent" }, { ar: `يتبع عمق الاختبار طبيعة النظام: ${t(P.kind)}.`, en: `The depth of testing follows the nature of the system: a ${t(P.kind)}.` }],
          [{ ar: "مغالطة غياب الأخطاء", en: "Absence-of-errors fallacy" }, { ar: "نظام خالٍ من العيوب لا قيمة له إن لم يلبِّ احتياج المستخدم؛ لذلك يوجد اختبار القبول.", en: "A defect-free system is worthless if it does not meet the user's need; hence acceptance testing." }],
        ],
      }),
      k.table({
        caption: { ar: "التحقق مقابل المصادقة", en: "Verification versus validation" }, id: "c12-vv", cls: "small", widths: ["22%", "39%", "39%"],
        head: [{ ar: "الجانب", en: "Aspect" }, { ar: "التحقق (Verification)", en: "Verification" }, { ar: "المصادقة (Validation)", en: "Validation" }],
        rows: [
          [{ ar: "السؤال", en: "Question" }, { ar: "هل نبني المنتج بطريقة صحيحة؟", en: "Are we building the product right?" }, { ar: "هل نبني المنتج الصحيح؟", en: "Are we building the right product?" }],
          [{ ar: "الأسلوب", en: "Method" }, { ar: "مراجعات وفحص وتحليل ثابت", en: "Reviews, inspections, static analysis" }, { ar: "تشغيل النظام واختبار القبول", en: "Executing the system, acceptance testing" }],
          [{ ar: "المرجع", en: "Reference" }, { ar: "المواصفات والتصميم", en: "Specification and design" }, { ar: "احتياج المستخدم وأهداف المشروع", en: "User need and project objectives" }],
          [{ ar: "في هذا المشروع", en: "In this project" }, vvCell(["inspection", "unit", "integration"]), vvCell(["system", "acceptance"])],
        ],
      }),

      // ======================================================= strategy
      k.section({ ar: "استراتيجية الاختبار ونموذج V", en: "Test strategy and the V-model" }),
      k.p({
        ar: "يربط نموذج V كل مرحلة تطوير على الجانب الأيسر بمستوى اختبار على الجانب الأيمن، فتُكتب خطة كل مستوى عند إنتاج المخرج الذي يتحقق منه، لا بعد البرمجة. ويبيّن الشكل عدد حالات الاختبار المخططة لكل مستوى في هذا المشروع.",
        en: "The V-model pairs each development stage on the left with a test level on the right, so that each level's plan is written when the work product it verifies is produced, not after coding. The figure shows how many test cases are planned for each level in this project.",
      }),
      D.fig("c12-vmodel", D.graph({ w: 800, h: 8 + 4 * 58 + 52, nodes: vNodes, edges: vEdges, mirror: true }), { caption: { ar: "نموذج V وعدد حالات الاختبار لكل مستوى", en: "The V-model with the number of test cases per level" } }),

      k.sub({ ar: "مستويات الاختبار", en: "Test levels" }),
      k.table({
        caption: { ar: "مستويات الاختبار في المشروع", en: "Test levels in this project" }, id: "c12-levels", cls: "small", widths: ["14%", "36%", "26%", "8%", "16%"],
        head: [{ ar: "المستوى", en: "Level" }, { ar: "الغرض", en: "Purpose" }, { ar: "التقنيات المستخدمة", en: "Techniques used" }, { ar: "العدد", en: "Count" }, { ar: "الحالات", en: "Cases" }],
        rows: levels.map((l) => [t(LEVEL[l]), t(LEVEL_PURPOSE[l]), [...new Set(byLevel(l).map((x) => x.technique))].map((x) => t(TECH[x] ?? { ar: x, en: x })).join(ar ? "، " : ", "), String(byLevel(l).length), ids(k, byLevel(l).map((x) => x.id))]),
      }),
      k.sub({ ar: "استراتيجية التكامل", en: "Integration strategy" }),
      k.table({
        caption: { ar: "استراتيجيات اختبار التكامل", en: "Integration test strategies" }, id: "c12-integration", cls: "small", widths: ["20%", "42%", "38%"],
        head: [{ ar: "الاستراتيجية", en: "Strategy" }, { ar: "الوصف", en: "Description" }, { ar: "متى تناسب", en: "When it fits" }],
        rows: [
          [{ ar: "الانفجار الكبير (Big bang)", en: "Big bang" }, { ar: "تُجمع كل الوحدات مرة واحدة ثم تُختبر.", en: "All units are combined at once and then tested." }, { ar: "أنظمة صغيرة جدًا؛ ويصعب فيها تحديد موضع العيب.", en: "Very small systems; faults are hard to locate." }],
          [{ ar: "من أعلى إلى أسفل", en: "Top-down" }, { ar: "تبدأ من الطبقة العليا (الواجهة أو نقاط الواجهة البرمجية) وتُستبدل الوحدات الدنيا ببدائل مؤقتة (stubs).", en: "Starts from the top layer (the user interface or the API endpoints); lower units are replaced by stubs." }, { ar: "عندما يلزم عرض التدفق مبكرًا على المستخدم.", en: "When the flow must be shown to users early." }],
          [{ ar: "من أسفل إلى أعلى", en: "Bottom-up" }, { ar: "تبدأ من طبقة البيانات والخدمات باستخدام برامج تشغيل (drivers).", en: "Starts from the data and service layers using drivers." }, hasUI ? { ar: "عندما يكون منطق الأعمال والبيانات هو الأخطر.", en: "When business logic and data are the riskiest part." }
            : { ar: `المعتمدة لهذا النظام (معمارية ${t(archName)} بلا واجهة مستخدم): تُدمج طبقة البيانات أولًا ثم تُختبر نقاط الواجهة البرمجية فوقها.`, en: `Chosen for this ${t(archName)} system, which has no user interface: the data layer is integrated first, then the API endpoints are tested on top of it.` }],
          [{ ar: "الهجينة (Sandwich)", en: "Sandwich (hybrid)" }, { ar: "تجمع بين الاتجاهين وتلتقي عند طبقة وسطى.", en: "Combines both directions, meeting at a middle layer." }, !hasUI ? { ar: "أنظمة لها واجهة مستخدم فوق واجهة برمجية.", en: "Systems with a user interface on top of an API." } : { ar: `المعتمدة لهذا النظام (معمارية ${t(archName)}): تُدمج طبقة البيانات والواجهة البرمجية من أسفل، وتُختبر الواجهة من أعلى مقابل واجهة برمجية وهمية.`, en: `Chosen for this ${t(archName)} system: the data layer and API are integrated bottom-up, the client top-down against a mocked API.` }],
        ],
      }),
      k.sub({ ar: "اختبارات الانحدار والدخان والسلامة", en: "Regression, smoke and sanity testing" }),
      k.table({
        caption: { ar: "أنواع اختبارات التحقق المتكررة", en: "Recurring check types" }, id: "c12-regression", cls: "small", widths: ["20%", "45%", "35%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "الغرض", en: "Purpose" }, { ar: "متى يُنفَّذ", en: "When it runs" }],
        rows: [
          [{ ar: "اختبار الدخان (Smoke)", en: "Smoke" }, hasUI ? { ar: "يتأكد أن النسخة تعمل أساسًا: التشغيل، الدخول، الشاشات الرئيسية.", en: "Confirms the build basically works: start-up, sign-in, main screens." } : { ar: "يتأكد أن النسخة تعمل أساسًا: التشغيل، الدخول، النقاط الرئيسية للواجهة البرمجية.", en: "Confirms the build basically works: start-up, sign-in, the main API endpoints." }, { ar: "بعد كل نشر على أي بيئة.", en: "After every deployment to any environment." }],
          [{ ar: "اختبار السلامة (Sanity)", en: "Sanity" }, { ar: "يتأكد سريعًا من صحة الجزء الذي تغيّر أو أُصلح.", en: "Quickly checks the part that changed or was fixed." }, { ar: "بعد إصلاح عيب محدد.", en: "After a specific defect fix." }],
          [{ ar: "اختبار الانحدار (Regression)", en: "Regression" }, { ar: `يعيد تشغيل ${has("autoTests") ? "الحالات الآلية" : "الحالات"} للتأكد من أن التغيير لم يكسر ما كان يعمل، ويضم حالات المتطلبات الإلزامية (${arN(frM, "متطلب", "متطلبات", "متطلبًا")}).`, en: `Re-runs the ${has("autoTests") ? "automated " : ""}cases to make sure a change has not broken what worked; it includes the cases for the ${frM} Must requirements.` },
            has("ci") ? asBuilt("ci", { ar: `في خط التكامل المستمر${evIn("ci").ar} قبل كل دمج وقبل كل إصدار.`, en: `In the CI pipeline${evIn("ci").en} before every merge and every release.` })
              : has("autoTests") ? { ar: `قبل كل إصدار بأمر واحد${evIn("autoTests").ar}. ${t(ciAdvice)}`, en: `Before every release, with one command${evIn("autoTests").en}. ${t(ciAdvice)}` }
              : { ar: `يدويًا قبل كل إصدار. ${t(autoAdvice)}`, en: `By hand before every release. ${t(autoAdvice)}` }],
        ],
      }),
      k.sub({ ar: "بيئة الاختبار وأدواته", en: "Test environment and tools" }),
      k.p({
        ar: stg
          ? `${t(stgFact)}، ببيانات اختبار غير حقيقية لا تحتوي بيانات شخصية لمستخدمين فعليين.`
          : `تحتاج اختبارات النظام والقبول إلى بيئة مطابقة للإنتاج ببيانات اختبار غير حقيقية لا تحتوي بيانات شخصية لمستخدمين فعليين. ولا توجد هذه البيئة بعد${dev ? (anyRun ? `، فتُنفَّذ الاختبارات حاليًا على بيئة «${t(dev)}»` : `، فستُنفَّذ الاختبارات المخططة على بيئة «${t(dev)}»`) : ""}؛ ${t(stagingAdvice)}.`,
        en: stg
          ? `${t(stgFact)}, with test data that is not real and holds no personal data of actual users.`
          : `System and acceptance tests need a production-like environment with test data that is not real and holds no personal data of actual users. None exists yet${dev ? (anyRun ? `, so tests currently run on the ${t(dev)} environment` : `, so the planned tests would run on the ${t(dev)} environment`) : ""}. ${t(stagingAdvice)}.`,
      }),
      k.table({
        caption: { ar: "أدوات الاختبار", en: "Test tools" }, id: "c12-tools", cls: "small", widths: ["28%", "36%", "18%", "18%"],
        head: [{ ar: "الغرض", en: "Purpose" }, { ar: "الأداة", en: "Tool" }, { ar: "المستوى", en: "Level" }, { ar: "الحالة", en: "Status" }],
        rows: (P.testTools ?? DEFAULT_TOOLS.map((x) => (x.key === "e2e" && !hasUI ? { ...x, purpose: { ar: "اختبار النظام من طرف إلى طرف عبر الواجهة البرمجية", en: "End-to-end tests through the API" } } : x))).map((x) => {
          // a tool listed in PROJECT.testTools is in place unless marked planned or its practice key is absent
          const ok = P.testTools ? !x.planned && (!x.key || has(x.key)) : !!x.key && has(x.key);
          const e = x.key ? evd(x.key) : null;
          const tool = ok ? (x.tool ? (ar ? `أداة ${L(x.tool)}` : x.tool) : e ? (ar ? `أداة ${e.ar}` : e.en) : t({ ar: "قائمة في المشروع", en: "in the project" }))
            : t(plan(x.tool ? { ar: `يُوصى بأداة ${L(x.tool)}`, en: `Recommended: ${x.tool}` } : { ar: "يُوصى بأداة تناسب تقنيات المشروع", en: "Recommended: a tool that fits the project's stack" }));
          return [ok ? t(x.purpose) : t(plan(x.purpose)), tool, t(x.level), status(ok)];
        }),
      }),
      k.p(has("autoTests")
        ? asBuilt("autoTests", { ar: `تُنفَّذ اختبارات الوحدات آليًا بأمر واحد${evIn("autoTests").ar}، وتُنفَّذ بقية الحالات يدويًا ما لم تُذكر لها أداة قائمة في الجدول.`, en: `Unit tests run automatically with one command${evIn("autoTests").en}; the other cases are run by hand unless the table lists a tool in place for them.` })
        : anyRun ? { ar: `تُنفَّذ حالات الاختبار يدويًا حاليًا وتُسجَّل نتائجها في تقرير الاختبار. ${t(autoAdvice2)}`, en: `Test cases are currently run by hand and their results recorded in the test report. ${t(autoAdvice2)}` }
          : { ar: `تُنفَّذ حالات الاختبار المخططة يدويًا وتُسجَّل نتائجها في تقرير الاختبار. ${t(autoAdvice2)}`, en: `The planned test cases are to be run by hand, with their results recorded in the test report. ${t(autoAdvice2)}` }),

      // ======================================================= black box
      k.section({ ar: "تصميم الاختبار بأسلوب الصندوق الأسود", en: "Black-box test design" }),
      k.p({
        ar: "يُصمَّم اختبار الصندوق الأسود من المواصفات وحدها دون النظر إلى الشيفرة: يُقسَّم مجال المدخلات، وتُختبر الحدود، وتُغطى تركيبات الشروط وانتقالات الحالات.",
        en: "Black-box tests are designed from the specification alone, without looking at the code: the input domain is partitioned, boundaries are tested, and combinations of conditions and state transitions are covered.",
      }),
      ...(TD?.ranges?.length ? [
        k.sub({ ar: "تقسيم التكافؤ", en: "Equivalence partitioning" }),
        k.p({
          ar: "يُقسَّم مجال كل مدخل إلى فئات يُتوقع أن يعامل النظام كل قيمها بالطريقة نفسها، ويكفي اختبار قيمة ممثلة واحدة من كل فئة صالحة وغير صالحة.",
          en: "Each input domain is split into classes whose values the system is expected to treat the same way; one representative value per valid and invalid class is enough.",
        }),
        k.table({
          caption: { ar: "فئات التكافؤ", en: "Equivalence classes" }, id: "c12-ep", cls: "small", widths: ["28%", "12%", "20%", "20%", "20%"],
          head: [{ ar: "المدخل", en: "Input" }, { ar: "المتطلب", en: "Req." }, { ar: "فئة صالحة", en: "Valid class" }, { ar: "فئات غير صالحة", en: "Invalid classes" }, { ar: "قيم ممثلة", en: "Representatives" }],
          rows: TD.ranges.map((r) => { const b = bva(r); return [t(r.var), ids(k, [r.fr]), L(`${r.min} ≤ x ≤ ${r.max}`), L(`x < ${r.min} ; x > ${r.max}`), L(`${b.normal[2]} ; ${b.robust[0]} ; ${b.robust[1]}`)]; }),
        }),
        k.sub({ ar: "تحليل القيم الحدية", en: "Boundary value analysis" }),
        k.p({
          ar: `تتركز العيوب عند حدود الفئات، لذلك تُختبر القيم عند كل حد وبجواره. في التحليل العادي تُختبر لكل متغير القيم ${L("min, min+, nom, max−, max")} مع تثبيت بقية المتغيرات عند القيمة الاسمية، فيكون عدد الحالات ${L("4n + 1")}؛ ويضيف التحليل المتين (Robust) القيمتين ${L("min−, max+")} خارج المجال فيصبح ${L("6n + 1")}. وفي هذا المثال ${L(`n = ${nR}`)}.`,
          en: `Defects cluster at the edges of classes, so values on and next to each boundary are tested. Normal BVA takes min, min+, nom, max−, max for each variable while the others stay nominal: 4n + 1 cases. Robust BVA adds min− and max+ outside the domain: 6n + 1 cases. Here n = ${nR}.`,
        }),
        D.fig("c12-bva-count", D.tiles([
          { value: `4×${nR} + 1 = ${4 * nR + 1}`, label: { ar: "تحليل حدي عادي", en: "normal BVA" } },
          { value: `6×${nR} + 1 = ${6 * nR + 1}`, label: { ar: "تحليل حدي متين", en: "robust BVA" } },
          { value: `5^${nR} = ${5 ** nR}`, label: { ar: "أسوأ حالة عادية", en: "worst-case normal" } },
          { value: `7^${nR} = ${7 ** nR}`, label: { ar: "أسوأ حالة متينة", en: "worst-case robust" } },
        ]), { caption: { ar: "عدد حالات القيم الحدية لمتغيرات المثال", en: "Number of boundary cases for the example variables" } }),
        k.table({
          caption: { ar: "قيم الاختبار الحدية", en: "Boundary test values" }, id: "c12-bva", cls: "small", widths: ["30%", "40%", "30%"],
          head: [{ ar: "المدخل", en: "Input" }, { ar: "القيم العادية (min, min+, nom, max−, max)", en: "Normal values (min, min+, nom, max−, max)" }, { ar: "إضافة المتين (min−, max+)", en: "Robust additions (min−, max+)" }],
          rows: TD.ranges.map((r) => { const b = bva(r); return [t(r.var), L(b.normal.join(" ; ")), L(b.robust.join(" ; "))]; }),
        }),
      ] : []),

      ...(TD?.decision ? [
        k.sub({ ar: "جدول القرار", en: "Decision table" }),
        k.p({
          ar: `يمثل جدول القرار قاعدة عمل تعتمد على عدة شروط: كل عمود قاعدة تجمع قيم الشروط مع الإجراء الناتج، وتصبح كل قاعدة حالة اختبار واحدة على الأقل. الجدول التالي للمتطلب ${L(TD.decision.fr)}${TD.decision.tc ? ` وتنفذه الحالة ${L(TD.decision.tc)}` : ""}، وتعني «—» أن قيمة الشرط لا تؤثر.`,
          en: `A decision table models a business rule that depends on several conditions: each column is a rule combining condition values with the resulting action, and each rule becomes at least one test case. The table below is for ${TD.decision.fr}${TD.decision.tc ? `, executed by ${TD.decision.tc}` : ""}; "—" means the condition does not matter.`,
        }),
        k.table({
          caption: TD.decision.title ?? { ar: "جدول القرار", en: "Decision table" }, id: "c12-dt", cls: "xs",
          widths: ["34%", ...TD.decision.rules.map(() => `${Math.floor(66 / TD.decision.rules.length)}%`)],
          head: [{ ar: "الشرط / الإجراء", en: "Condition / action" }, ...TD.decision.rules.map((_, i) => `R${i + 1}`)],
          rows: [
            ...TD.decision.conditions.map((c, ci) => [t(c), ...TD.decision.rules.map((r) => (r[0][ci] === true ? t({ ar: "نعم", en: "Y" }) : r[0][ci] === false ? t({ ar: "لا", en: "N" }) : "—"))]),
            ...TD.decision.actions.map((a, ai) => [`<b>${t(a)}</b>`, ...TD.decision.rules.map((r) => (r[1] === ai ? "✓" : ""))]),
          ],
        }),
      ] : []),

      ...(TD?.states ? [
        k.sub({ ar: "اختبار انتقال الحالات", en: "State-transition testing" }),
        k.p({
          ar: `يصف مخطط الحالات دورة حياة «${t(TD.states.entity)}»: الحالات والأحداث التي تنقلها من حالة إلى أخرى. يتطلب معيار تغطية الانتقالات تنفيذ كل انتقال صالح مرة واحدة على الأقل (${TD.states.transitions.length} انتقالات)، ويُجرَّب أيضًا حدث غير مسموح في كل حالة للتأكد من رفضه.`,
          en: `The state diagram describes the life cycle of the ${t(TD.states.entity)}: its states and the events that move it between them. Transition (0-switch) coverage requires every valid transition to run at least once (${TD.states.transitions.length} transitions); an event that is not allowed is also tried in each state to confirm it is rejected.`,
        }),
        D.fig("c12-state", stateFig(), { caption: { ar: `مخطط حالات ${t(TD.states.entity)}`, en: `State diagram of the ${t(TD.states.entity)}` } }),
        k.table({
          caption: { ar: "حالات اختبار الانتقالات", en: "Transition test cases" }, id: "c12-st", cls: "small", widths: ["12%", "26%", "34%", "28%"],
          head: [{ ar: "الرقم", en: "No." }, { ar: "الحالة الحالية", en: "From state" }, { ar: "الحدث", en: "Event" }, { ar: "الحالة التالية", en: "To state" }],
          rows: TD.states.transitions.map(([a, ev, b], i) => [L(`T${i + 1}`), stateLabel(a), t(ev), stateLabel(b)]),
        }),
      ] : []),

      k.sub({ ar: "تخمين الأخطاء", en: "Error guessing" }),
      k.p({
        ar: `يكمّل تخمين الأخطاء التقنيات المنهجية بالاعتماد على خبرة الفريق بالأخطاء الشائعة؛ وتُضاف الحالات التالية إلى ${hasUI ? "كل نموذج إدخال وكل نقطة في الواجهة البرمجية" : "كل نقطة في الواجهة البرمجية"}:`,
        en: `Error guessing complements the systematic techniques with the team's experience of common mistakes; the following checks are added to ${hasUI ? "every input form and every API endpoint" : "every API endpoint"}:`,
      }),
      k.list([
        { ar: "حقول فارغة، ومسافات فقط، ونصوص طويلة جدًا، ورموز خاصة.", en: "Empty fields, spaces only, very long text and special characters." },
        { ar: "نص عربي وأرقام عربية وهندية، وأسماء بها همزات مختلفة.", en: "Arabic text, Arabic-Indic digits and names with different hamza forms." },
        hasUI ? { ar: "الضغط المزدوج على زر الإرسال وتكرار الطلب نفسه.", en: "Double-clicking a submit button and repeating the same request." } : { ar: "إرسال الطلب نفسه مرتين متتاليتين.", en: "Sending the same request twice in a row." },
        { ar: "طلبان متزامنان على المورد نفسه.", en: "Two simultaneous requests on the same resource." },
        { ar: "تغيير معرّف في الرابط للوصول إلى بيانات مستخدم آخر.", en: "Changing an id in the URL to reach another user's data." },
        { ar: "تواريخ عند حدود اليوم والمنطقة الزمنية ونهاية الشهر.", en: "Dates at day boundaries, time-zone edges and month ends." },
      ]),

      // ======================================================= white box
      ...(CS?.code ? [
        k.section({ ar: "تصميم الاختبار بأسلوب الصندوق الأبيض", en: "White-box test design" }),
        k.p({
          ar: `يُصمَّم اختبار الصندوق الأبيض من بنية الشيفرة نفسها. ويُطبَّق هنا على الدالة ${L(`${CS.name}()`)} من الملف ${L(CS.file ?? "—")}، وهي من أكثر أجزاء منطق الأعمال تفرعًا في النظام.`,
          en: `White-box tests are designed from the structure of the code itself. They are applied here to ${CS.name}() in ${CS.file ?? "—"}, one of the most branched pieces of business logic in the system.`,
        }),
        `<pre class="code" dir="ltr">${k.esc(CS.code).split("\n").map((l, i) => `${String(i + 1).padStart(2, " ")}  ${l}`).join("\n")}</pre>`,
        ...(CS.cfg ? [
          k.p({
            ar: "يمثل مخطط تدفق التحكم كل جملة أو مجموعة جمل متتالية بعقدة، وكل انتقال محتمل للتنفيذ بحافة. العقد التي تخرج منها حافتان عقد قرار، والعقدة الأخيرة هي المخرج.",
            en: "The control-flow graph shows each statement or run of statements as a node and each possible transfer of control as an edge. Nodes with two outgoing edges are decisions; the last node is the exit.",
          }),
          D.fig("c12-cfg", cfgFig(), { caption: { ar: `مخطط تدفق التحكم للدالة ${L(`${CS.name}()`)}`, en: `Control-flow graph of ${CS.name}()` } }),
        ] : []),
        k.sub({ ar: "التعقيد الدوري", en: "Cyclomatic complexity" }),
        k.p({
          ar: "يقيس التعقيد الدوري لماكيب V(G) عدد المسارات المستقلة خطيًا في الدالة، وهو الحد الأدنى لعدد حالات الاختبار اللازمة لتغطية المسارات الأساسية. ويُحسب بطرق متكافئة:",
          en: "McCabe's cyclomatic complexity V(G) is the number of linearly independent paths through the function, and so the minimum number of test cases needed to cover its basis paths. It is computed in equivalent ways:",
        }),
        D.fig("c12-vg", D.tiles([
          ...(V?.VG !== undefined ? [{ value: `${V.E} − ${V.N} + 2 = ${V.VG}`, label: { ar: "الحواف − العقد + 2", en: "edges − nodes + 2" } }] : []),
          { value: `${V?.decisions} + 1 = ${V?.VGd}`, label: { ar: "عقد القرار + 1", en: "decision nodes + 1" } },
          ...(V?.VG !== undefined ? [{ value: `${V.VG}`, label: { ar: "عدد مناطق المخطط المستوي", en: "regions of the planar graph" } }] : []),
          { value: `${V?.P} + 1 = ${V?.VGp}`, label: { ar: "على مستوى الشروط البسيطة", en: "at simple-condition level" } },
        ]), { caption: { ar: "حساب التعقيد الدوري", en: "Cyclomatic complexity computed" } }),
        V?.compound ? k.important({
          ar: `تحتوي الدالة ${V.compound} من الروابط المنطقية (${L("&& / ||")})، فيختلف العد على مستوى القرارات ${L(`(V = ${V.VGd})`)} عن العد على مستوى الشروط البسيطة ${L(`(V = ${V.VGp})`)}. تعتمد الوثيقة مستوى القرارات للمسارات الأساسية، ومستوى الشروط لمعايير تغطية الشروط.`,
          en: `The function has ${V.compound} logical operator(s) (&& / ||), so the decision-level count (V = ${V.VGd}) differs from the simple-condition count (V = ${V.VGp}). This document uses the decision level for basis paths and the condition level for condition-coverage criteria.`,
        }) : k.note({
          ar: `لا تحتوي الدالة شروطًا مركبة، لذلك يتساوى العد على مستوى القرارات والشروط ${L(`(V = ${V?.VGd})`)}، وتقع القيمة ضمن الحد المقبول (10 فأقل).`,
          en: `The function has no compound conditions, so the decision-level and condition-level counts are equal (V = ${V?.VGd}); the value is within the accepted limit of 10.`,
        }),
        ...(CS.cfg ? [
          k.table({
            caption: { ar: "المسارات الأساسية المستقلة", en: "Independent basis paths" }, id: "c12-paths", cls: "small", widths: ["10%", "58%", "32%"],
            head: [{ ar: "المسار", en: "Path" }, { ar: "تسلسل العقد", en: "Node sequence" }, { ar: "الحواف الجديدة", en: "New edges" }],
            rows: basisPaths().map(({ p, fresh }, i) => [L(`P${i + 1}`), L(p.join(" → ")), L(fresh.map((e) => e.replace(">", "→")).join(", ") || "—")]),
          }),
          k.p({
            ar: "يحتاج كل مسار حالة اختبار ببيانات تجبر التنفيذ على سلوكه؛ وتشكل هذه الحالات مجموعة اختبار الصندوق الأبيض للدالة، وتُسجَّل في كتالوج الاختبار بأسلوب «الصندوق الأبيض».",
            en: "Each path needs one test case whose data forces execution along it; together they form the white-box test set for the function and are recorded in the test catalogue under the white-box technique.",
          }),
        ] : []),
        k.sub({ ar: "معايير التغطية", en: "Coverage criteria" }),
        k.table({
          caption: { ar: "معايير التغطية مطبقة على الدالة", en: "Coverage criteria applied to the function" }, id: "c12-cov", cls: "small", widths: ["26%", "46%", "28%"],
          head: [{ ar: "المعيار", en: "Criterion" }, { ar: "المطلوب", en: "What it requires" }, { ar: "الحد الأدنى للحالات", en: "Minimum cases" }],
          rows: [
            [{ ar: "تغطية الجمل", en: "Statement coverage" }, { ar: "تنفيذ كل جملة مرة على الأقل.", en: "Every statement executed at least once." }, { ar: `حتى ${V?.VGd} حالات`, en: `up to ${V?.VGd} cases` }],
            [{ ar: "تغطية الفروع", en: "Branch coverage" }, { ar: `كل قرار بنتيجتيه: ${decisionBranches} فروع.`, en: `Every decision both ways: ${decisionBranches} branches.` }, { ar: `${V?.VGd} حالات (المسارات الأساسية)`, en: `${V?.VGd} cases (basis paths)` }],
            [{ ar: "تغطية الشروط", en: "Condition coverage" }, { ar: "كل شرط بسيط بقيمتيه صح وخطأ.", en: "Every simple condition both true and false." }, { ar: `${V?.VGp} حالات على الأقل`, en: `at least ${V?.VGp} cases` }],
            [{ ar: "تغطية القرار والشرط", en: "Decision/condition coverage" }, { ar: "تحقيق المعيارين السابقين معًا.", en: "Both of the above together." }, { ar: `${Math.max(V?.VGd ?? 0, V?.VGp ?? 0)} حالات`, en: `${Math.max(V?.VGd ?? 0, V?.VGp ?? 0)} cases` }],
            [{ ar: "تغطية المسارات الأساسية", en: "Basis-path coverage" }, { ar: "كل مسار مستقل مرة واحدة.", en: "Every independent path once." }, { ar: `${V?.VG ?? V?.VGd} حالات`, en: `${V?.VG ?? V?.VGd} cases` }],
          ],
        }),
        k.p({
          ar: "ومعادلات النسب: تغطية الجمل = الجمل المنفذة ÷ كل الجمل × 100%، وتغطية الفروع = الفروع المنفذة ÷ كل الفروع × 100%، وتغطية الشروط = نتائج الشروط المنفذة ÷ (2 × عدد الشروط) × 100%.",
          en: "Ratios: statement coverage = executed statements ÷ all statements × 100%; branch coverage = executed branches ÷ all branches × 100%; condition coverage = condition outcomes exercised ÷ (2 × conditions) × 100%.",
        }),
        ...(H ? [
          k.sub({ ar: "مقاييس هالستيد للدالة", en: "Halstead measures of the function" }),
          k.p({
            ar: `تعدّ مقاييس هالستيد العوامل (Operators) والمعاملات (Operands) في الشيفرة وتشتق منها الحجم والصعوبة والجهد. وللدالة: ${L(`n1 = ${H.n1}, n2 = ${H.n2}, N1 = ${H.N1}, N2 = ${H.N2}`)}. وتُعد الاستدعاءات والكلمات المحجوزة والرموز عوامل، والمتغيرات والثوابت معاملات، ويُعد زوج الأقواس مرة واحدة.`,
            en: `Halstead's measures count the operators and operands in the code and derive size, difficulty and effort from them. For ${CS.name}(): n1 = ${H.n1}, n2 = ${H.n2}, N1 = ${H.N1}, N2 = ${H.N2}. Calls, keywords and symbols count as operators, variables and constants as operands, and a bracket pair counts once.`,
          }),
          k.table({
            caption: { ar: "مقاييس هالستيد", en: "Halstead measures" }, id: "c12-halstead", cls: "small", widths: ["32%", "40%", "28%"],
            head: [{ ar: "المقياس", en: "Measure" }, { ar: "المعادلة", en: "Formula" }, { ar: "القيمة", en: "Value" }],
            rows: [
              [{ ar: "المفردات n", en: "Vocabulary n" }, L("n = n1 + n2"), L(`${H.n}`)],
              [{ ar: "الطول N", en: "Length N" }, L("N = N1 + N2"), L(`${H.N}`)],
              [{ ar: "الطول المقدَّر", en: "Estimated length" }, L("N^ = n1 log2 n1 + n2 log2 n2"), L(fmt(H.Nhat, 1))],
              [{ ar: "الحجم V", en: "Volume V" }, L("V = N × log2 n"), L(fmt(H.V, 1))],
              [{ ar: "الصعوبة D", en: "Difficulty D" }, L("D = (n1 / 2) × (N2 / n2)"), L(fmt(H.D, 2))],
              [{ ar: "الجهد E", en: "Effort E" }, L("E = D × V"), L(fmt(H.E))],
              [{ ar: "الزمن T بالثواني", en: "Time T (seconds)" }, L("T = E / 18"), L(fmt(H.T))],
              [{ ar: "العيوب المتوقعة B", en: "Delivered bugs B" }, L("B = V / 3000"), L(fmt(H.B, 2))],
            ],
          }),
        ] : []),
      ] : []),

      // ======================================================= catalogue
      k.section({ ar: "كتالوج حالات الاختبار", en: "Test-case catalogue" }),
      k.p({
        ar: `يسرد الجدول كل حالات الاختبار مع المستوى والتقنية والمتطلبات التي تتحقق منها${anyRun ? " وحالة تنفيذها" : "، وكلها مخططة لم يُنفَّذ أي منها بعد"}. ${N?.trace?.untested?.length ? `المتطلبات التي ليست لها حالة بعد: ${ids(k, N.trace.untested)}.` : "لكل متطلب في الوثيقة حالة اختبار واحدة على الأقل."}`,
        en: `The table lists every test case with its level, technique and the requirements it verifies${anyRun ? ", and whether it has been run" : "; all of them are planned and none has been run yet"}. ${N?.trace?.untested?.length ? `Requirements with no test case yet: ${N.trace.untested.join(", ")}.` : "Every requirement in this document has at least one test case."}`,
      }),
      k.table({
        caption: { ar: "كتالوج حالات الاختبار", en: "Test-case catalogue" }, id: "c12-catalogue", cls: "xs", widths: anyRun ? ["9%", "11%", "16%", "14%", "38%", "12%"] : ["9%", "11%", "18%", "15%", "47%"],
        head: [{ ar: "الرقم", en: "ID" }, { ar: "المستوى", en: "Level" }, { ar: "التقنية", en: "Technique" }, { ar: "يتحقق من", en: "Verifies" }, { ar: "الوصف", en: "Description" }, ...(anyRun ? [{ ar: "التنفيذ", en: "Run" }] : [])],
        rows: TESTS.map((x) => [L(x.id), t(LEVEL[x.level] ?? { ar: x.level, en: x.level }), t(TECH[x.technique] ?? { ar: x.technique, en: x.technique }), ids(k, [...(x.fr ?? []), ...(x.nfr ?? [])]), t(T(x)),
          ...(anyRun ? [ran(x) ? (/fail/i.test(String(x.status ?? x.result)) ? `<span class="pill hi">${t({ ar: "فشل", en: "Failed" })}</span>` : `<span class="pill lo">${t({ ar: "نجح", en: "Passed" })}</span>`) : `<span class="pill md">${t({ ar: "مخطط", en: "Planned" })}</span>`] : [])]),
      }),
      D.fig("c12-coverage", D.tiles([
        { value: `${TESTS.length}`, label: anyRun ? { ar: "حالة اختبار", en: "test cases" } : { ar: "حالة اختبار مخططة", en: "planned test cases" } },
        ...(anyRun ? [{ value: `${nRun}`, label: { ar: "حالة منفذة", en: "cases run" } }] : []),
        { value: `${N?.trace?.frTested ?? 0}/${FR.length}`, label: { ar: "متطلبات وظيفية<br>لها حالة اختبار", en: "functional requirements<br>with a test case" } },
        ...(NFR.length ? [{ value: `${N?.trace?.nfrTested ?? 0}/${NFR.length}`, label: { ar: "متطلبات غير وظيفية<br>لها حالة اختبار", en: "non-functional requirements<br>with a test case" } }] : []),
        { value: `${techs.length}`, label: { ar: "تقنية تصميم", en: "design techniques" } },
      ].slice(0, 4)), { caption: { ar: "تغطية كتالوج الاختبار", en: "Coverage of the test catalogue" } }),

      // ======================================================= criteria
      k.section({ ar: "معايير البدء والانتهاء", en: "Entry and exit criteria" }),
      k.table({
        caption: { ar: "معايير البدء والانتهاء لكل مستوى", en: "Entry and exit criteria per level" }, id: "c12-criteria", cls: "small", widths: ["16%", "42%", "42%"],
        head: [{ ar: "المستوى", en: "Level" }, { ar: "معايير البدء", en: "Entry criteria" }, { ar: "معايير الانتهاء", en: "Exit criteria" }],
        rows: [
          ["unit", t(LEVEL.unit), has("lint") ? { ar: "اكتمال الوحدة ونجاح البناء والتحليل الثابت.", en: "Unit complete; build and static analysis pass." } : { ar: "اكتمال الوحدة ونجاح البناء.", en: "Unit complete; build passes." }, { ar: `نجاح كل الاختبارات، وتغطية فروع ${L("≥ 80%")} للوحدات الحرجة (هدف مفترض${has("coverage") ? "" : "، يحتاج قياسه إلى أداة تغطية موصى بها"}).`, en: `All tests pass; branch coverage ≥ 80% for critical units (assumed target${has("coverage") ? "" : "; measuring it needs a coverage tool, which is recommended"}).` }],
          ["integration", t(LEVEL.integration), byLevel("unit").length ? { ar: "اجتياز اختبارات الوحدات وتوفر بيئة الاختبار.", en: "Unit tests passed; test environment available." } : { ar: "اكتمال الوحدات المعنية وتوفر بيئة الاختبار.", en: "The units concerned are complete; test environment available." }, { ar: "نجاح حالات التكامل وعدم وجود عيوب حرجة مفتوحة في الواجهات.", en: "Integration cases pass; no open critical interface defects." }],
          ["system", t(LEVEL.system), envName ? { ar: `نسخة مستقرة على بيئة «${envName.ar}» واجتياز اختبار الدخان.`, en: `A stable build on the ${envName.en} environment; smoke test passed.` }
            : { ar: `نسخة مستقرة واجتياز اختبار الدخان. ${t(stagingAdvice)}.`, en: `A stable build; smoke test passed. ${t(stagingAdvice)}.` }, { ar: `نجاح حالات المتطلبات الإلزامية (${frM})، وعدم وجود عيوب حرجة أو عالية مفتوحة، وتحقق المتطلبات غير الوظيفية المقيسة.`, en: `Cases for all ${frM} Must requirements pass; no open critical or high defects; measured NFR targets met.` }],
          ["acceptance", t(LEVEL.acceptance), { ar: "اجتياز اختبار النظام وتوفر مستخدمين ممثلين.", en: "System test passed; representative users available." }, { ar: "توقيع الجهة المالكة على محضر القبول.", en: "The owner signs the acceptance record." }],
        ].filter(([l]) => !TESTS.length || byLevel(l).length).map(([, ...r]) => r),
      }),
      k.p({
        ar: "معيار الإيقاف المؤقت: يُوقف الاختبار إذا فشل اختبار الدخان أو ظهر عيب حرج يمنع تنفيذ أكثر من ربع الحالات، ويُستأنف بعد إصلاحه ونجاح اختبار الدخان مجددًا.",
        en: "Suspension criterion: testing stops if the smoke test fails or a critical defect blocks more than a quarter of the cases, and resumes once it is fixed and the smoke test passes again.",
      }),

      // ======================================================= defects
      k.section({ ar: "إدارة العيوب", en: "Defect management" }),
      k.p({
        ar: "يُسجَّل كل عيب بخطوات إعادة إنتاجه والنتيجة المتوقعة والفعلية والبيئة والإصدار، ويمر بدورة حياة محددة حتى إغلاقه بعد إعادة الاختبار.",
        en: "Every defect is logged with the steps to reproduce it, expected and actual results, environment and version, and moves through a defined life cycle until it is closed after retest.",
      }),
      D.fig("c12-defect", D.graph({
        w: 800, h: 190, mirror: true,
        nodes: [
          { id: "new", x: 10, y: 20, w: 110, h: 44, title: { ar: "جديد", en: "New" }, color: "sky" },
          { id: "as", x: 165, y: 20, w: 110, h: 44, title: { ar: "مُسنَد", en: "Assigned" }, color: "brand" },
          { id: "op", x: 320, y: 20, w: 110, h: 44, title: { ar: "قيد الإصلاح", en: "Open" }, color: "brand" },
          { id: "fx", x: 475, y: 20, w: 110, h: 44, title: { ar: "تم الإصلاح", en: "Fixed" }, color: "mint" },
          { id: "rt", x: 630, y: 20, w: 150, h: 44, title: { ar: "إعادة الاختبار", en: "Retest" }, color: "sand" },
          { id: "cl", x: 630, y: 130, w: 150, h: 44, title: { ar: "مغلق", en: "Closed" }, color: "grey" },
          { id: "ro", x: 400, y: 130, w: 150, h: 44, title: { ar: "أُعيد فتحه", en: "Reopened" }, color: "rose" },
          { id: "rj", x: 10, y: 130, w: 200, h: 44, title: { ar: "مرفوض / مؤجل / مكرر", en: "Rejected / deferred / duplicate" }, color: "grey" },
        ],
        edges: [{ from: "new", to: "as" }, { from: "as", to: "op" }, { from: "op", to: "fx" }, { from: "fx", to: "rt" },
          { from: "rt", to: "cl", label: { ar: "نجح", en: "pass" } }, { from: "rt", to: "ro", label: { ar: "فشل", en: "fail" } }, { from: "ro", to: "op" }, { from: "new", to: "rj" }],
      }), { caption: { ar: "دورة حياة العيب", en: "Defect life cycle" } }),
      k.table({
        caption: { ar: "درجات خطورة العيوب", en: "Defect severity levels" }, id: "c12-severity", cls: "small", widths: ["16%", "54%", "30%"],
        head: [{ ar: "الدرجة", en: "Severity" }, { ar: "التعريف", en: "Definition" }, { ar: "الإجراء", en: "Handling" }],
        rows: [
          [{ ar: "حرجة", en: "Critical" }, { ar: "تعطل النظام أو فقدان بيانات أو ثغرة أمنية أو توقف وظيفة إلزامية دون بديل.", en: "System down, data loss, a security hole or a Must function blocked with no workaround." }, { ar: "إصلاح فوري، ويمنع الإطلاق.", en: "Fix immediately; blocks release." }],
          [{ ar: "عالية", en: "High" }, { ar: "وظيفة رئيسية تعمل بشكل خاطئ ويوجد بديل صعب.", en: "A main function works wrongly; a difficult workaround exists." }, { ar: "إصلاح قبل الإطلاق.", en: "Fix before release." }],
          [{ ar: "متوسطة", en: "Medium" }, { ar: "خلل في وظيفة ثانوية أو في عرض البيانات.", en: "A fault in a secondary function or in how data is shown." }, { ar: "إصلاح في الإصدار نفسه أو التالي.", en: "Fix in this or the next release." }],
          [{ ar: "منخفضة", en: "Low" }, { ar: "مشكلة شكلية لا تؤثر على الاستخدام.", en: "Cosmetic issue with no effect on use." }, { ar: "تُجدول حسب الأولوية.", en: "Scheduled by priority." }],
        ],
      }),
      k.p({
        ar: `تُميَّز الخطورة (أثر العيب على النظام) عن الأولوية (مدى إلحاح إصلاحه للعمل)؛ فقد يكون عيب منخفض الخطورة عالي الأولوية إذا ظهر ${hasUI ? "في الشاشة الأولى" : "في أول نقطة يستدعيها كل عميل"}.${metricsAt ? ` وتُتابع مقاييس العيوب (كثافتها وكفاءة إزالتها) في ${metricsAt}.` : ""}`,
        en: `Severity (the defect's effect on the system) is kept apart from priority (how urgently the business needs it fixed): a low-severity defect can be high priority if it shows ${hasUI ? "on the first screen" : "in the first endpoint every client calls"}.${metricsAt ? ` Defect metrics (density and removal efficiency) are tracked in ${metricsAt}.` : ""}`,
      }),

      // ======================================================= schedule
      ...(testActs.length ? [
        k.section({ ar: "الجدول الزمني للاختبار", en: "Test schedule" }),
        k.table({
          caption: { ar: "أنشطة الاختبار في الخطة", en: "Test activities in the plan" }, id: "c12-schedule", cls: "small", widths: ["10%", "38%", "20%", "16%", "16%"],
          head: [{ ar: "النشاط", en: "Activity" }, { ar: "الوصف", en: "Description" }, { ar: "المسؤول", en: "Owner" }, { ar: "البداية", en: "Start" }, { ar: "النهاية", en: "End" }],
          rows: testActs.map((r) => { const a = ACTIVITIES.find((x) => x.id === r.id); return [L(r.id), t(T(a)), t(OWNERS[a.owner] ?? { ar: a.owner, en: a.owner }), L(r.start), L(r.end)]; }),
        }),
        k.p({
          ar: `يبدأ تصميم الحالات مع المتطلبات وفق نموذج V، أما التنفيذ فيقع في النشاط المذكور أعلاه، وهو ${testActs.some((r) => r.critical) ? "على" : "خارج"} المسار الحرج للمشروع${chap(k, "09-planning-scheduling") ? ` (${chap(k, "09-planning-scheduling")})` : ""}.`,
          en: `Case design starts with the requirements, as the V-model requires; execution falls in the activity above, which is ${testActs.some((r) => r.critical) ? "on" : "off"} the project's critical path${chap(k, "09-planning-scheduling") ? ` (${chap(k, "09-planning-scheduling")})` : ""}.`,
        }),
      ] : []),
    ];
  },
};
