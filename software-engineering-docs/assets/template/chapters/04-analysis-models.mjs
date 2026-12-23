// Chapter 4 — Analysis models: context diagram, level-1 data-flow diagrams, use-case model (diagrams, catalogue and
// fully dressed descriptions), activity diagram, state machine, conceptual ER model and CRC cards.
// Built from ACTORS, MODULES, FR, UC (optional pre, post, flow, alt), API, TABLES, TESTS and the optional STATES.
// Everything is laid out automatically; diagrams split into several figures when a project is large.
// For a real project: give the key use cases pre / post / flow / alt (UC registry) and describe the life cycle of the
// main stateful entity in STATES — without STATES the state-machine section is a [[TBD]].
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { arN, authOf, chap, ids, keyOf, lcFirst, T, tablesOf } from "./_lib.mjs";

// Grid placement of linked boxes (entities, classes): tries the orders of the boxes in the grid and keeps the one where
// no link passes through a third box or has its label under a box, with the fewest crossings and the shortest links.
// Ties keep the model order. Full search up to 7 boxes, pairwise swaps above. (Same helper in chapters 04, 05 and 06.)
const gridPlace = (ids, { colX, w, h, top = 8, gap, links }) => {
  const n = ids.length, nc = colX.length;
  const lay = (ord) => { const P = {}; let y = top; for (let r = 0; r < n; r += nc) { const row = ord.slice(r, r + nc); const rh = Math.max(...row.map(h)); row.forEach((id, j) => (P[id] = { x: colX[j], y, w, h: h(id) })); y += rh + gap; } return { P, bottom: y - gap }; };
  const ctr = (b) => [b.x + b.w / 2, b.y + b.h / 2];
  const hit = (p, q, b, m) => {
    let t0 = 0, t1 = 1; const dx = q[0] - p[0], dy = q[1] - p[1];
    for (const [pp, qq] of [[-dx, p[0] - (b.x - m)], [dx, b.x + b.w + m - p[0]], [-dy, p[1] - (b.y - m)], [dy, b.y + b.h + m - p[1]]]) {
      if (pp === 0) { if (qq < 0) return false; } else { const r = qq / pp; if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
    }
    return true;
  };
  const inside = (pt, b, m) => pt[0] > b.x - m && pt[0] < b.x + b.w + m && pt[1] > b.y - m && pt[1] < b.y + b.h + m;
  const ori = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const cross = (a, b, c, d) => ori(a, b, c) * ori(a, b, d) < 0 && ori(c, d, a) * ori(c, d, b) < 0;
  const cost = (ord) => {
    const { P } = lay(ord); let c = 0;
    const segs = links.filter(([a, b]) => P[a] && P[b] && a !== b).map(([a, b]) => [a, b, ctr(P[a]), ctr(P[b])]);
    for (const [a, b, p, q] of segs) {
      c += Math.hypot(q[0] - p[0], q[1] - p[1]); const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      for (const id of ord) { if (id !== a && id !== b && hit(p, q, P[id], 6)) c += 1000; if (inside(mid, P[id], 8)) c += 400; }
    }
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const [a, b, p, q] = segs[i], [c2, d, r, s] = segs[j];
      if (a !== c2 && a !== d && b !== c2 && b !== d && cross(p, q, r, s)) c += 200;
    }
    return c;
  };
  let best = ids.slice(), bc = cost(best);
  if (n <= 7) {
    const perm = (arr, l) => { if (l === arr.length) { const c = cost(arr); if (c < bc - 1e-6) { bc = c; best = arr.slice(); } return; } for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; } };
    perm(ids.slice(), 0);
  } else {
    for (let more = true; more;) { more = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const o = best.slice(); [o[i], o[j]] = [o[j], o[i]]; const c = cost(o); if (c < bc - 1e-6) { bc = c; best = o; more = true; } } }
  }
  return lay(best);
};
// a link label beside a steep link and above a flat one, so the line never runs through it
const labelOff = (A, B, text) => { const dx = B.x + B.w / 2 - (A.x + A.w / 2), dy = B.y + B.h / 2 - (A.y + A.h / 2); const hw = String(text).length * 3; return Math.abs(dy) > Math.abs(dx) ? { dx: hw + 8 + (Math.abs(dx) / Math.abs(dy)) * 8 } : { dy: -(7 + (Math.abs(dy) / Math.max(1, Math.abs(dx))) * hw) }; };

const { ACTORS = [], MODULES = [], FR = [], UC = [], API = [], TABLES = {}, TESTS = [] } = M;
const STATES = M.STATES ?? [];
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const singular = (s) => (/ies$/.test(s) ? s.slice(0, -3) + "y" : /(ss|us)$/.test(s) ? s : s.replace(/s$/, ""));
const pascal = (s) => singular(s).split(/[_\-\s]+/).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const AUTH = { public: { ar: "زائر", en: "visitor" } };
/** A test is planned unless it records evidence of a run (status "planned" or planned: true always counts as planned). */
const isPlanned = (x) => !!(x.planned || x.status === "planned" || !x.evidence);
// Nullability is known only when the model writes NN on its columns; then an FK without NN (and not a PK) is optional.
const NULLS_KNOWN = Object.values(TABLES).some((tb) => (tb.cols ?? []).some((c) => keyOf(c).nn));

export default {
  title: { ar: "نماذج التحليل", en: "Analysis Models" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const tkeys = Object.keys(TABLES);
    const frOf = (m) => FR.filter((f) => f.module === m.id);
    // a requirement touches the tables of its API endpoints: API[].tables when given, else matched from the path
    // (_lib tablesOf: case-insensitive, singular/plural-blind). FR.api holds "METHOD /path" strings.
    const apiOf = (s) => API.find((a) => `${a.method} ${a.path}` === s) ?? { path: s.replace(/^\w+\s+/, "") };
    const tablesOfFr = (f) => [...new Set((f.api ?? []).flatMap((s) => tablesOf(apiOf(s))))];
    const tablesOfMod = (m) => [...new Set(frOf(m).flatMap(tablesOfFr))];
    const ucOfFr = (f) => UC.filter((u) => (u.fr ?? []).includes(f.id) || (f.uc ?? []).includes(u.id));
    const actorsOfMod = (m) => [...new Set(frOf(m).flatMap((f) => ucOfFr(f).flatMap((u) => u.actors ?? [])))].map((id) => ACTORS.find((a) => a.id === id)).filter(Boolean);
    const store = Object.fromEntries(tkeys.map((key, i) => [key, `D${i + 1}`]));
    const out = [];

    out.push(
      k.p({
        ar: "تصف نماذج التحليل النظام من زوايا متكاملة قبل الانتقال إلى التصميم: النمذجة الهيكلية (مخطط السياق ومخططات تدفق البيانات ونموذج الكيانات والعلاقات) تجيب عن «ما البيانات وكيف تتدفق»، والنمذجة الكائنية (حالات الاستخدام والنشاط والحالة وبطاقات CRC) تجيب عن «من يفعل ماذا ومتى». ويربط كل نموذج عناصره برموز المتطلبات حتى تبقى قابلة للتتبع.",
        en: "Analysis models describe the system from complementary angles before design begins: structured modelling (context diagram, data-flow diagrams, entity–relationship model) answers \"what data exists and how it flows\", and object-oriented modelling (use cases, activity, state machines, CRC cards) answers \"who does what, and when\". Every model refers to requirement IDs so that it stays traceable.",
      }),
      k.table({
        caption: { ar: "نماذج التحليل والأسئلة التي تجيب عنها", en: "Analysis models and the questions they answer" }, id: "c4-models", cls: "small", widths: ["30%", "20%", "50%"],
        head: [{ ar: "النموذج", en: "Model" }, { ar: "المنهج", en: "Approach" }, { ar: "السؤال الذي يجيب عنه", en: "Question it answers" }],
        rows: [
          [{ ar: "مخطط السياق", en: "Context diagram" }, { ar: "هيكلي", en: "Structured" }, { ar: "ما حدود النظام ومن يتعامل معه؟", en: "Where is the system boundary and who interacts with it?" }],
          [{ ar: "مخطط تدفق البيانات", en: "Data-flow diagram" }, { ar: "هيكلي", en: "Structured" }, { ar: "كيف تنتقل البيانات بين العمليات ومخازن البيانات؟", en: "How does data move between processes and stores?" }],
          [{ ar: "حالات الاستخدام", en: "Use cases" }, { ar: "كائني", en: "Object-oriented" }, { ar: "ما الأهداف التي يحققها كل فاعل؟", en: "Which goals does each actor achieve?" }],
          [{ ar: "مخطط النشاط", en: "Activity diagram" }, { ar: "كائني", en: "Object-oriented" }, { ar: "ما تسلسل الخطوات داخل حالة استخدام؟", en: "What is the sequence of steps inside a use case?" }],
          [{ ar: "مخطط الحالة", en: "State machine" }, { ar: "كائني", en: "Object-oriented" }, { ar: "كيف تتغير حالة كيان عبر الأحداث؟", en: "How does an entity's state change with events?" }],
          [{ ar: "نموذج الكيانات والعلاقات", en: "Entity–relationship model" }, { ar: "هيكلي", en: "Structured" }, { ar: "ما الكيانات والعلاقات بينها؟", en: "Which entities exist and how are they related?" }],
          [{ ar: "بطاقات CRC", en: "CRC cards" }, { ar: "كائني", en: "Object-oriented" }, { ar: "ما مسؤوليات كل صنف ومن يتعاون معه؟", en: "What is each class responsible for, and who does it work with?" }],
        ].map((r) => r.map((x) => t(x))),
      }),
    );

    // ------------------------------------------------------------ context diagram
    const humans = ACTORS.filter((a) => a.kind !== "system"), systems = ACTORS.filter((a) => a.kind === "system");
    const ucIdsOf = (a) => UC.filter((u) => (u.actors ?? []).includes(a.id)).map((u) => u.id);
    const rowsN = Math.max(humans.length, systems.length, 1);
    const cH = Math.max(150, rowsN * 76 + 10);
    const place = (arr, i) => (cH - arr.length * 76) / 2 + i * 76 + 8;
    const ctxLabel = (a) => { const u = ucIdsOf(a); return u.length > 3 ? `${u.slice(0, 2).join(", ")} …` : u.join(", "); };
    out.push(
      k.section({ ar: "النمذجة العملياتية: مخطط السياق", en: "Process modelling: context diagram" }),
      k.p({
        ar: `مخطط السياق (المستوى صفر من مخطط تدفق البيانات) يمثل النظام كله عملية واحدة، ويبيّن الكيانات الخارجية التي تتبادل معه البيانات: ${arN(humans.length, "فئة", "فئات", "فئةً")} من المستخدمين على اليمين${systems.length ? ` و${arN(systems.length, "نظام خارجي", "أنظمة خارجية", "نظامًا خارجيًا")} على اليسار` : ""}. وتحمل الأسهم رموز حالات الاستخدام التي يجري عبرها التبادل.`,
        en: `The context diagram (level 0 of the data-flow diagram) shows the whole system as a single process and the external entities that exchange data with it: ${humans.length} user ${humans.length === 1 ? "group" : "groups"} on the left${systems.length ? ` and ${systems.length} external ${systems.length === 1 ? "system" : "systems"} on the right` : ""}. Arrows carry the IDs of the use cases through which the exchange happens.`,
      }),
      D.fig("c4-context", D.graph({
        w: 800, h: cH, mirror: true,
        nodes: [
          { id: "sys", x: 300, y: cH / 2 - 50, w: 200, h: 100, shape: "circle", title: { ar: "0", en: "0" }, text: M.PROJECT?.name ?? { ar: "النظام", en: "The system" }, color: "brand", fs: 13 },
          ...humans.map((a, i) => ({ id: a.id, x: 10, y: place(humans, i), w: 170, h: 58, title: T(a), icon: a.icon ?? "user", color: "sky" })),
          ...systems.map((a, i) => ({ id: a.id, x: 620, y: place(systems, i), w: 170, h: 58, title: T(a), icon: a.icon ?? "server", color: "sand" })),
        ],
        edges: ACTORS.map((a) => ({ from: a.id, to: "sys", head: "a", tail: "a", label: ctxLabel(a), dy: -6 })),
      }), { caption: { ar: "مخطط السياق (المستوى صفر)", en: "Context diagram (level 0)" } }),
    );

    // ------------------------------------------------------------ DFD level 1, one figure per group of modules
    const groups = chunk(MODULES, 5);
    out.push(
      k.section({ ar: "مخطط تدفق البيانات — المستوى الأول", en: "Data-flow diagram — level 1" }),
      k.p({
        ar: `يفكك المستوى الأول العملية الواحدة إلى عمليات تقابل وحدات النظام (${arN(MODULES.length, "عملية", "عمليات")})، ويبيّن مخازن البيانات التي تقرأ منها كل عملية أو تكتب فيها. ويحافظ التفكيك على التوازن (Balancing): الكيانات الخارجية نفسها التي ظهرت في مخطط السياق، ولا تدفق جديد من خارج النظام. وتُستنتج مخازن البيانات من مسارات الواجهة البرمجية لكل متطلب.`,
        en: `Level 1 decomposes the single process into processes that match the system's modules (${MODULES.length} processes) and shows the data stores each one reads or writes. The decomposition is balanced: the same external entities as in the context diagram, and no new flow from outside the system. Data stores are inferred from the API paths of each requirement.`,
      }),
    );
    groups.forEach((g, gi) => {
      const acts = [...new Map(g.flatMap(actorsOfMod).map((a) => [a.id, a])).values()];
      const sts = [...new Set(g.flatMap(tablesOfMod))];
      const h = Math.max(g.length * 92, acts.length * 70, sts.length * 50, 120) + 16;
      const y = (n, i, step) => (h - n * step) / 2 + i * step + 6;
      const nodes = [
        ...g.map((m, i) => ({ id: m.id, x: 300, y: y(g.length, i, 92), w: 200, h: 80, shape: "ellipse", title: `${MODULES.indexOf(m) + 1}.0`, text: T(m), color: "brand", fs: 12 })),
        ...acts.map((a, i) => ({ id: a.id, x: 10, y: y(acts.length, i, 70), w: 160, h: 52, title: T(a), icon: a.icon ?? "user", color: a.kind === "system" ? "sand" : "sky", fs: 12 })),
        ...sts.map((s, i) => ({ id: `t-${s}`, x: 600, y: y(sts.length, i, 50), w: 190, h: 34, shape: "store", tag: store[s], title: T(TABLES[s]), color: "teal", fs: 12 })),
      ];
      const edges = [
        ...g.flatMap((m) => actorsOfMod(m).map((a) => ({ from: a.id, to: m.id, head: "a", tail: "a", wd: 1.2 }))),
        ...g.flatMap((m) => tablesOfMod(m).map((s) => ({ from: m.id, to: `t-${s}`, head: "a", tail: "a", wd: 1.2, color: "#6b7280" }))),
      ];
      out.push(D.fig(`c4-dfd-${gi + 1}`, D.graph({ w: 800, h, nodes, edges, mirror: false }), {
        caption: groups.length > 1 ? { ar: `مخطط تدفق البيانات، المستوى الأول (${gi + 1} من ${groups.length})`, en: `Data-flow diagram, level 1 (${gi + 1} of ${groups.length})` } : { ar: "مخطط تدفق البيانات، المستوى الأول", en: "Data-flow diagram, level 1" },
      }));
    });
    out.push(k.table({
      caption: { ar: "مخازن البيانات والعمليات التي تستخدمها", en: "Data stores and the processes that use them" }, id: "c4-stores", cls: tkeys.length > 14 ? "xs" : "small", widths: ["10%", "30%", "28%", "32%"],
      head: [{ ar: "المخزن", en: "Store" }, { ar: "الاسم", en: "Name" }, { ar: "الجدول", en: "Table" }, { ar: "العمليات", en: "Processes" }],
      rows: tkeys.map((s) => [L(store[s]), t(T(TABLES[s])), `<span class="ltrcell">${L(s)}</span>`, MODULES.filter((m) => tablesOfMod(m).includes(s)).map((m) => L(`${MODULES.indexOf(m) + 1}.0`)).join(ar ? "، " : ", ") || "—"]),
    }));
    const unstored = tkeys.filter((s) => !MODULES.some((m) => tablesOfMod(m).includes(s)));
    if (unstored.length) out.push(k.note({ ar: `${unstored.length === 1 ? "جدول لا تصل إليه" : "جداول لا تصل إليها"} أي نقطة في الواجهة البرمجية المسجلة، فلا تستخدمه أي عملية في المخطط: ${unstored.map(L).join("، ")}.`, en: `Not reached by any endpoint in the API catalogue, so no process in the diagram uses ${unstored.length === 1 ? "it" : "them"}: ${unstored.join(", ")}.` }));

    // ------------------------------------------------------------ use-case model
    const ucGroups = chunk([...UC].sort((a, b) => ACTORS.findIndex((x) => x.id === a.actors?.[0]) - ACTORS.findIndex((x) => x.id === b.actors?.[0])), 8);
    out.push(
      k.section({ ar: "نموذج حالات الاستخدام", en: "Use-case model" }),
      k.p({
        ar: `يلتقط نموذج حالات الاستخدام المتطلبات الوظيفية من منظور المستخدم: الفاعلون (Actors) كيانات خارجية تتفاعل مع النظام، وحالة الاستخدام هدف يحققه الفاعل. وتعني علاقة ${L("«include»")} أن حالة استخدام تستدعي أخرى دائمًا، وتعني ${L("«extend»")} أن حالة تضيف سلوكًا اختياريًا إلى أخرى عند شرط. ويضم النموذج ${arN(UC.length, "حالة استخدام", "حالات استخدام")}.`,
        en: `The use-case model captures the functional requirements from the user's point of view: actors are external entities that interact with the system, and a use case is a goal an actor achieves. «include» means a use case always invokes another; «extend» means a use case adds optional behaviour to another under a condition. The model holds ${UC.length} use cases.`,
      }),
    );
    ucGroups.forEach((g, gi) => {
      const ids_ = new Set(g.map((u) => u.id));
      const acts = ACTORS.filter((a) => g.some((u) => (u.actors ?? []).includes(a.id)));
      const left = acts.filter((a) => a.kind !== "system"), right = acts.filter((a) => a.kind === "system");
      const cols = g.length > 4 ? 2 : 1, rows = Math.ceil(g.length / cols);
      const fx = 140, fw = 520, uw = cols === 2 ? 230 : 300;
      const h = Math.max(rows * 76 + 50, Math.max(left.length, right.length) * 112 + 20);
      const ay = (arr, i) => (h - arr.length * 112) / 2 + i * 112 + 14;
      const nodes = [
        ...g.map((u, i) => { const c = cols === 2 ? i % 2 : 0, r = cols === 2 ? Math.floor(i / 2) : i; return { id: u.id, x: cols === 2 ? fx + 20 + c * (uw + 20) : fx + (fw - uw) / 2, y: 40 + r * 76 + (h - 50 - rows * 76) / 2, w: uw, h: 52, shape: "ellipse", title: u.id, text: T(u), color: "brand", fs: 11 }; }),
        ...left.map((a, i) => ({ id: a.id, x: 36, y: ay(left, i), w: 64, h: 92, shape: "actor", title: T(a), color: "sky", fs: 11.5 })),
        ...right.map((a, i) => ({ id: a.id, x: 700, y: ay(right, i), w: 64, h: 92, shape: "actor", title: T(a), color: "sand", fs: 11.5 })),
      ];
      const edges = [
        ...g.flatMap((u) => (u.actors ?? []).filter((a) => acts.some((x) => x.id === a)).map((a) => ({ from: a, to: u.id, head: "", wd: 1.2 }))),
        ...g.flatMap((u) => (u.includes ?? []).filter((x) => ids_.has(x)).map((x) => ({ from: u.id, to: x, dash: true, head: "open", label: "«include»", wd: 1.2, dx: 46 }))),
        ...g.flatMap((u) => (u.extends ?? []).filter((x) => ids_.has(x)).map((x) => ({ from: u.id, to: x, dash: true, head: "open", label: "«extend»", wd: 1.2, dx: 46 }))),
      ];
      out.push(D.fig(`c4-uc-${gi + 1}`, D.graph({
        w: 800, h, nodes, edges, mirror: false,
        frames: [{ x: fx, y: 6, w: fw, h: h - 12, color: "brand", title: M.PROJECT?.name ?? { ar: "النظام", en: "System" }, opacity: 0.12 }],
      }), { caption: ucGroups.length > 1 ? { ar: `مخطط حالات الاستخدام (${gi + 1} من ${ucGroups.length})`, en: `Use-case diagram (${gi + 1} of ${ucGroups.length})` } : { ar: "مخطط حالات الاستخدام", en: "Use-case diagram" } }));
    });
    const rel = (u) => [...(u.includes ?? []).map((x) => `«include» ${x}`), ...(u.extends ?? []).map((x) => `«extend» ${x}`)];
    out.push(k.table({
      caption: { ar: "فهرس حالات الاستخدام", en: "Use-case catalogue" }, id: "c4-uc-cat", cls: UC.length > 12 ? "xs" : "small", widths: ["10%", "30%", "22%", "20%", "18%"],
      head: [{ ar: "الرمز", en: "ID" }, { ar: "حالة الاستخدام", en: "Use case" }, { ar: "الفاعلون", en: "Actors" }, { ar: "المتطلبات", en: "Requirements" }, { ar: "العلاقات", en: "Relationships" }],
      rows: UC.map((u) => [`<span class="nw">${L(u.id)}</span>`, t(T(u)), (u.actors ?? []).map((a) => t(T(ACTORS.find((x) => x.id === a) ?? { ar: a, en: a }))).join(ar ? "، " : ", "), ids(k, u.fr), rel(u).map((r) => `<span class="nw">${L(r)}</span>`).join("<br>") || "—"]),
    }));

    // ------------------------------------------------------------ fully dressed descriptions
    const key = (UC.some((u) => u.flow) ? UC.filter((u) => u.flow) : [...UC].sort((a, b) => (b.fr?.length ?? 0) - (a.fr?.length ?? 0))).slice(0, 3);
    const frsOf = (u) => (u.fr ?? []).map((f) => FR.find((x) => x.id === f)).filter(Boolean);
    const stepsOf = (u) => u.flow ?? frsOf(u).map((f) => T(f));
    const preOf = (u) => {
      if (u.pre) return u.pre;
      const mapped = frsOf(u).flatMap((f) => (f.api ?? []).map((p) => API.find((a) => `${a.method} ${a.path}` === p)).filter(Boolean));
      const auth = [...new Set(mapped.flatMap(authOf).filter((x) => x && x !== "public"))];
      if (!auth.length && !(mapped.length && mapped.every((a) => authOf(a).includes("public")))) return null;
      const roleName = (r) => { const a = ACTORS.find((x) => x.id === r || String(x.en).toLowerCase() === String(r).toLowerCase()); return a ? T(a) : { ar: L(r), en: r }; };
      const names = auth.map(roleName);
      return auth.length ? { ar: `الفاعل مسجّل الدخول بصلاحية ${names.map((n) => n.ar).join(" أو ")}.`, en: `The actor is signed in with the ${names.map((n) => n.en).join(" or ")} role.` } : { ar: "لا يشترط تسجيل الدخول.", en: "No sign-in is required." };
    };
    const altOf = (u) => u.alt ?? TESTS.filter((x) => (x.fr ?? []).some((f) => (u.fr ?? []).includes(f)) && ["EP", "BVA", "DT", "ST"].includes(x.technique))
      .map((x) => ({ ar: `مدخلات غير صالحة أو مرفوضة: تُعالج كما تحدد ${L(x.id)} (${x.ar})`, en: `Invalid or rejected input: handled as specified by ${x.id} (${x.en})` }));
    const ol = (arr) => `<ol class="list">${arr.map((x) => `<li>${t(x)}</li>`).join("")}</ol>`;
    // test cases of a use case: run ones as they are, planned ones marked "planned" (no evidence of a run yet)
    const testCell = (u) => {
      const xs = TESTS.filter((x) => (x.fr ?? []).some((f) => (u.fr ?? []).includes(f))); if (!xs.length) return "—";
      const r = xs.filter((x) => !isPlanned(x)), p = xs.filter(isPlanned);
      return [r.length && ids(k, r.map((x) => x.id)), p.length && `${ids(k, p.map((x) => x.id))} <span class="src">(${t({ ar: "مخططة", en: "planned" })})</span>`].filter(Boolean).join("; ");
    };
    if (key.length) out.push(
      k.section({ ar: "الوصف التفصيلي لحالات الاستخدام الرئيسية", en: "Fully dressed descriptions of key use cases" }),
      k.p({ ar: "يوثّق الوصف التفصيلي (Fully Dressed) لحالة الاستخدام الفاعلين والشروط المسبقة واللاحقة والتدفق الرئيسي والتدفقات البديلة، فيصبح أساسًا مباشرًا لاشتقاق حالات الاختبار.", en: "A fully dressed use-case description records the actors, pre- and post-conditions, the main flow and the alternative flows, so it becomes a direct basis for deriving test cases." }),
      ...key.map((u, i) => k.table({
        caption: { ar: `الوصف التفصيلي لحالة الاستخدام ${u.id}: ${u.ar}`, en: `Use case ${u.id}: ${u.en}` }, id: `c4-ucd-${i + 1}`, cls: "small", widths: ["24%", "76%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "الوصف", en: "Description" }],
        rows: [
          [{ ar: "الفاعل الأساسي", en: "Primary actor" }, t(T(ACTORS.find((a) => a.id === u.actors?.[0]) ?? { ar: "—", en: "—" }))],
          [{ ar: "فاعلون آخرون", en: "Other actors" }, (u.actors ?? []).slice(1).map((a) => t(T(ACTORS.find((x) => x.id === a) ?? { ar: a, en: a }))).join(ar ? "، " : ", ") || "—"],
          ...(preOf(u) ? [[{ ar: "الشرط المسبق", en: "Precondition" }, t(preOf(u))]] : []),
          [{ ar: "التدفق الرئيسي", en: "Main flow" }, ol(stepsOf(u))],
          [{ ar: "التدفقات البديلة", en: "Alternative flows" }, altOf(u).length ? ol(altOf(u)) : "—"],
          ...(u.post ? [[{ ar: "الشرط اللاحق", en: "Postcondition" }, t(u.post)]] : []),
          [{ ar: "المتطلبات", en: "Requirements" }, ids(k, u.fr)],
          [{ ar: "حالات الاختبار", en: "Test cases" }, testCell(u)],
        ].map((r) => [t(r[0]), r[1]]),
      })),
    );

    // ------------------------------------------------------------ activity diagram (swimlanes actor | system)
    if (key.length) {
      const sysStep = (s) => /^(the )?system/i.test(s.en ?? "") || s.by === "system";
      const u = [...key, ...UC].find((x) => { const st = stepsOf(x); return st.some(sysStep) && st.some((s) => !sysStep(s)); }) ?? key[0];
      const actor = ACTORS.find((a) => a.id === u.actors?.[0]);
      const steps = stepsOf(u).map((s) => ({ s, sys: sysStep(s) }));
      const two = steps.some((x) => x.sys) && steps.some((x) => !x.sys);
      const alt = (u.alt ?? []).find((a) => a.at !== undefined);
      const laneW = 380, gx = (sys) => (!two ? 270 : sys ? 400 + (laneW - 260) / 2 : 10 + (laneW - 260) / 2);
      let y = 40; const nodes = [], edges = [];
      nodes.push({ id: "s0", x: gx(steps[0]?.sys) + 118, y, w: 24, h: 24, shape: "start" }); y += 46;
      let prev = "s0";
      steps.forEach((st, i) => {
        const id = `a${i}`; nodes.push({ id, x: gx(st.sys), y, w: 260, h: 48, title: st.s.title ?? st.s, color: st.sys ? "brand" : "sky", fs: 11.5 });
        edges.push({ from: prev, to: id }); prev = id; y += 66;
        if (alt && alt.at === i + 1) {
          const did = "dec"; nodes.push({ id: did, x: gx(st.sys) + 100, y, w: 60, h: 44, shape: "diamond", color: "sand" });
          edges.push({ from: prev, to: did });
          nodes.push({ id: "alt", x: !two ? 530 : st.sys ? 10 + (laneW - 260) / 2 : 400 + (laneW - 260) / 2, y: y - 2, w: 260, h: 48, title: T(alt), color: "rose", fs: 11 });
          edges.push({ from: did, to: "alt", label: alt.cond ?? { ar: "لا", en: "no" } });
          prev = did; y += 66;
        }
      });
      nodes.push({ id: "e0", x: gx(steps.at(-1)?.sys) + 116, y, w: 28, h: 28, shape: "end" });
      edges.push({ from: prev, to: "e0", label: alt ? { ar: "نعم", en: "yes" } : "" });
      if (alt) edges.push({ from: "alt", to: "e0", dash: true });
      const H = y + 40;
      out.push(
        k.section({ ar: "مخطط النشاط", en: "Activity diagram" }),
        two ? k.p({ ar: `يبيّن مخطط النشاط تسلسل خطوات حالة الاستخدام ${L(u.id)} (${u.ar}) موزعة على مسارين: ما يقوم به ${actor ? actor.ar : "الفاعل"} وما يقوم به النظام.`, en: `The activity diagram shows the sequence of steps of use case ${u.id} (${u.en}) in two swimlanes: what ${actor ? `the ${lcFirst(actor.en)}` : "the actor"} does and what the system does.` })
          : k.p({ ar: `يبيّن مخطط النشاط تسلسل خطوات حالة الاستخدام ${L(u.id)} (${u.ar}) من البداية إلى النهاية.`, en: `The activity diagram shows the sequence of steps of use case ${u.id} (${u.en}) from start to end.` }),
        D.fig("c4-activity", D.graph({
          w: 800, h: H, nodes, edges, mirror: false, maxH: 225,
          frames: two ? [{ x: 4, y: 4, w: laneW, h: H - 8, color: "sky", title: actor ? T(actor) : { ar: "الفاعل", en: "Actor" }, opacity: 0.14 }, { x: 394, y: 4, w: laneW + 2, h: H - 8, color: "brand", title: { ar: "النظام", en: "System" }, opacity: 0.1 }] : [],
        }), { caption: { ar: `مخطط النشاط لحالة الاستخدام ${u.id}`, en: `Activity diagram of use case ${u.id}` } }),
      );
    }

    // ------------------------------------------------------------ state machines
    out.push(
      k.section({ ar: "مخططات الحالة", en: "State-machine diagrams" }),
      k.p({ ar: "يصف مخطط الحالة دورة حياة كيان يمر بحالات متتابعة: الحالات، والأحداث التي تنقله من حالة إلى أخرى، والحالة الابتدائية والنهائية. ويُشتق منه مباشرة اختبار انتقال الحالات.", en: "A state-machine diagram describes the life cycle of an entity that passes through successive states: the states, the events that move it from one to another, and the initial and final states. State-transition tests are derived from it directly." }),
    );
    if (!STATES.length) out.push(k.p(k.tbd({ ar: "صف دورة حياة الكيان الرئيسي ذي الحالة (مثل الطلب أو الحجز أو الإعارة): الحالات والأحداث بينها (STATES في نموذج المشروع).", en: "Describe the life cycle of the main stateful entity (an order, booking, loan …): its states and the events between them (STATES in the project model)." })));
    STATES.forEach((sm, si) => {
      // at most 4 states per row; rows run as a snake (every second row right to left), so the next state in order is
      // beside or below the last one. STATES[].perRow is a hint: the layout used is the one where no two straight edges
      // share a side of a box (an arc entering where a vertical leaves reads as one double arrow), no vertical edge
      // jumps over a row, and the event labels fit between the boxes; ties go to the hint, then to fewer rows
      const S = sm.states;
      const lw = (ev) => (ev ? t(ev).length * 5.6 : 0);
      const geo = (per) => {
        const bw = per === 4 ? 104 : 120, gap = (760 - 40 - per * bw) / Math.max(1, per - 1), step = bw + gap;
        const pos = Object.fromEntries(S.map((s, i) => { const r = Math.floor(i / per), c = i % per; return [s.id, { x: 50 + (r % 2 ? per - 1 - c : c) * step, y: 60 + r * 130 }]; }));
        const kind = ([a, b]) => { const A = pos[a], B = pos[b]; if (!A || !B) return null;
          if (A.y === B.y) return Math.abs(A.x - B.x) < step + 1 ? "beside" : B.x > A.x ? "up" : "down";
          if (A.x === B.x) return Math.abs(A.y - B.y) > 131 ? "long" : "vert"; return "diag"; };
        const used = {}; let conflicts = 0, longs = 0, misfit = 0, bends = 0;
        const use = (id, side) => { const k_ = id + side; used[k_] = (used[k_] ?? 0) + 1; if (used[k_] === 2) conflicts++; };
        sm.transitions.forEach((tr) => { const kd = kind(tr), [a, b, ev] = tr, A = pos[a], B = pos[b];
          if (kd === "up") { use(a, "t"); use(b, "t"); bends++; } else if (kd === "down") { use(a, "b"); use(b, "b"); bends++; }
          else if (kd === "vert" || kd === "long") { use(a, B.y > A.y ? "b" : "t"); use(b, B.y > A.y ? "t" : "b"); if (kd === "long") longs++; }
          else if (kd === "beside") { if (lw(ev) > gap - 6) misfit++; } else if (kd === "diag") bends++; });
        return { per, bw, gap, step, pos, kind, score: [conflicts, longs, misfit, bends] };
      };
      const hint = Math.max(1, Math.min(sm.perRow ?? 4, 4, S.length));
      const cands = [4, 3, 2, 1].filter((p) => p <= Math.max(1, S.length) && (p > 1 || S.length === 1)).map(geo);
      const better = (x, y) => { for (let i = 0; i < 4; i++) if (x.score[i] !== y.score[i]) return x.score[i] < y.score[i];
        const dx = Math.abs(x.per - hint), dy = Math.abs(y.per - hint); return dx !== dy ? dx < dy : x.per > y.per; };
      const G = cands.reduce((m, c) => (!m || better(c, m) ? c : m), null);
      const { per, bw, step, pos } = G, rowsS = Math.ceil(S.length / per);
      const H = 60 + (rowsS - 1) * 130 + 46 + 40;
      const idx = Object.fromEntries(S.map((s, i) => [s.id, i]));
      // the longest state name decides the font size, so it stays inside its box
      const longest = Math.max(...S.map((s) => Math.max(s.en?.length ?? 0, (s.ar?.length ?? 0) * 0.8)));
      const sfs = Math.min(11.5, Math.max(9, (11.5 * (bw - 12)) / Math.max(1, longest * 7)));
      const nodes = [
        { id: "init", x: 8, y: pos[sm.initial ?? S[0].id].y + 12, w: 22, h: 22, shape: "start" },
        ...S.map((s) => ({ id: s.id, ...pos[s.id], w: bw, h: 46, title: T(s), color: (sm.final ?? []).includes(s.id) ? "grey" : "brand", r: 18, fs: +sfs.toFixed(1) })),
      ];
      const edges = [{ from: "init", to: sm.initial ?? S[0].id }];
      // beside → straight; same row further away → arc above (left to right) or below (right to left); same column →
      // straight down with the label beside it; otherwise a diagonal
      sm.transitions.forEach(([a, b, ev]) => {
        const A = pos[a], B = pos[b], kd = G.kind([a, b]); if (!kd) return;
        if (kd === "beside") edges.push({ from: a, to: b, label: ev ?? "", dy: -8 });
        else if (kd === "up" || kd === "down") { const up = kd === "up"; const yy = up ? A.y - 22 : A.y + 68; edges.push({ from: a, to: b, fs: up ? "t" : "b", ts: up ? "t" : "b", via: [[A.x + bw / 2, yy], [B.x + bw / 2, yy]], label: ev ?? "", dy: up ? -4 : 12 }); }
        else if (kd === "vert" || kd === "long") edges.push({ from: a, to: b, label: ev ?? "", dx: (A.x > 400 ? -1 : 1) * (lw(ev) / 2 + 8) });
        else { const sl = Math.abs(B.y - A.y) / Math.max(1, Math.abs(B.x - A.x)); edges.push({ from: a, to: b, label: ev ?? "", dy: -(8 + sl * lw(ev) / 2) }); }
      });
      out.push(
        D.fig(`c4-sm-${si + 1}`, D.graph({ w: 800, h: H, nodes, edges, mirror: false }), { caption: { ar: `مخطط الحالة: دورة حياة ${sm.ar}`, en: `State machine: ${sm.en} life cycle` } }),
        k.table({
          caption: { ar: `جدول انتقالات حالة ${sm.ar}`, en: `${sm.en} state-transition table` }, id: `c4-sm-${si + 1}-tab`, cls: "small", widths: ["30%", "40%", "30%"],
          head: [{ ar: "من الحالة", en: "From" }, { ar: "الحدث", en: "Event" }, { ar: "إلى الحالة", en: "To" }],
          rows: sm.transitions.map(([a, b, ev]) => [t(T(S[idx[a]] ?? { ar: a, en: a })), ev ? t(ev) : "—", t(T(S[idx[b]] ?? { ar: b, en: b }))]),
        }),
      );
    });

    // ------------------------------------------------------------ conceptual ER model
    const fks = tkeys.flatMap((a) => TABLES[a].cols.filter((c) => keyOf(c).fk).map((c) => ({ a, b: keyOf(c).fk.table, col: c[0], one: keyOf(c).uq, opt: NULLS_KNOWN && !keyOf(c).nn && !keyOf(c).pk }))).filter((r) => TABLES[r.b]);
    const card = (r) => `${r.one ? "1" : "N"} : ${r.opt ? "0..1" : "1"}`;
    const anyOpt = fks.some((r) => r.opt);
    const keyTag = (c) => { const x = keyOf(c); return [x.pk && "PK", x.fk && "FK", x.uq && "UQ"].filter(Boolean).join(", "); };
    const big = tkeys.length > 12;
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(tkeys.length))));
    const ew = big ? 150 : 170;
    const rowsOf = (key) => (big ? TABLES[key].cols.filter((c) => keyOf(c).pk).map((c) => `${c[0]} (PK)`) : TABLES[key].cols.filter((c) => keyTag(c)).map((c) => `${c[0]} (${keyTag(c)})`).concat(TABLES[key].cols.filter((c) => !keyTag(c)).slice(0, 2).map((c) => c[0])));
    const eh = (key) => 24 + 10 + rowsOf(key).length * 15;
    const rowH = Math.max(...tkeys.map(eh)) + 46;
    const cw = (800 - 20) / cols;
    // positions written in the model (TABLES[x].x / .y) win; otherwise the grid order with the clearest links
    const manual = tkeys.some((key) => TABLES[key].x != null || TABLES[key].y != null);
    const auto = manual ? null : gridPlace(tkeys, { colX: Array.from({ length: cols }, (_, i) => 10 + i * cw + (cw - ew) / 2), w: ew, h: eh, top: 8, gap: rowH - Math.max(...tkeys.map(eh)), links: fks.map((r) => [r.a, r.b]) }).P;
    const enodes = tkeys.map((key, i) => ({ id: key, x: auto ? auto[key].x : TABLES[key].x ?? 10 + (i % cols) * cw + (cw - ew) / 2, y: auto ? auto[key].y : TABLES[key].y ?? 8 + Math.floor(i / cols) * rowH, w: ew, h: eh(key), shape: "entity", title: pascal(key), rows: rowsOf(key), color: "brand" }));
    const enode = Object.fromEntries(enodes.map((n) => [n.id, n]));
    const EH = Math.max(...enodes.map((n) => n.y + n.h)) + 10;
    out.push(
      k.section({ ar: "النموذج المفاهيمي للكيانات والعلاقات", en: "Conceptual entity–relationship model" }),
      k.p({
        ar: `يمثل النموذج المفاهيمي ${arN(tkeys.length, "كيان", "كيانات", "كيانًا")} و${arN(fks.length, "علاقة", "علاقات")} مستنتجة من المفاتيح الأجنبية. وتُقرأ العلاقة ${L("N : 1")} بأن سجلات كثيرة في الكيان الأول ترتبط بسجل واحد في الثاني${anyOpt ? `، والعلاقة ${L("N : 0..1")} بأن الإشارة اختيارية: قد يبقى الحقل فارغًا` : ""}.${big ? ` ولكثرة الكيانات يظهر في كل كيان مفتاحه الأساسي فقط${chap(k, "06-data-design") ? `، والتفاصيل في ${chap(k, "06-data-design")}` : ""}.` : ""}`,
        en: `The conceptual model holds ${tkeys.length} ${tkeys.length === 1 ? "entity" : "entities"} and ${fks.length} ${fks.length === 1 ? "relationship" : "relationships"} inferred from the foreign keys. A relationship N : 1 reads: many records of the first entity relate to one record of the second${anyOpt ? "; N : 0..1 means the reference is optional: the column may be empty" : ""}.${big ? ` Because the model is large, each entity shows its primary key only${chap(k, "06-data-design") ? `; details are in ${chap(k, "06-data-design")}` : ""}.` : ""}`,
      }),
      D.fig("c4-erd", D.graph({ w: 800, h: EH, nodes: enodes, edges: fks.map((r) => ({ from: r.a, to: r.b, head: "", label: card(r), wd: 1.3, color: "#6b7280", ...labelOff(enode[r.a], enode[r.b], card(r)) })), mirror: false, maxH: 230 }),
        { caption: { ar: "النموذج المفاهيمي للكيانات والعلاقات", en: "Conceptual entity–relationship model" } }),
    );
    if (fks.length) out.push(k.table({
      caption: { ar: "قواعد العمل المستنتجة من العلاقات", en: "Business rules derived from the relationships" }, id: "c4-erd-rules", cls: fks.length > 12 ? "xs" : "small", widths: ["30%", "70%"],
      head: [{ ar: "العلاقة", en: "Relationship" }, { ar: "القاعدة", en: "Rule" }],
      rows: fks.map((r) => {
        // the referencing side: exactly one parent (NOT NULL), or at most one (nullable FK, when the model records NN)
        const head = r.opt ? {
          ar: `يرتبط كل سجل في ${TABLES[r.a].ar} بسجل واحد على الأكثر في ${TABLES[r.b].ar} عبر الحقل ${L(r.col)}، والحقل اختياري قد يبقى فارغًا`,
          en: `Each record in ${TABLES[r.a].en} refers to at most one record in ${TABLES[r.b].en} through ${r.col}; the column is optional and may be empty`,
        } : {
          ar: `يرتبط كل سجل في ${TABLES[r.a].ar} بسجل واحد في ${TABLES[r.b].ar} عبر الحقل ${L(r.col)}`,
          en: `Each record in ${TABLES[r.a].en} refers to one record in ${TABLES[r.b].en} through ${r.col}`,
        };
        const tail = r.one ? {
          ar: `، ولا يرتبط بالسجل الواحد في ${TABLES[r.b].ar} إلا سجل واحد من ${TABLES[r.a].ar} لأن الحقل فريد.`,
          en: `; because the column is unique, one ${TABLES[r.b].en} record has at most one ${TABLES[r.a].en} record.`,
        } : {
          ar: `، ويمكن أن يرتبط بالسجل الواحد في ${TABLES[r.b].ar} عدد من سجلات ${TABLES[r.a].ar}.`,
          en: `; one ${TABLES[r.b].en} record may have many ${TABLES[r.a].en} records.`,
        };
        return [`<span class="ltrcell">${L(`${pascal(r.a)} ${card(r)} ${pascal(r.b)}`)}</span>`, t({ ar: head.ar + tail.ar, en: head.en + tail.en })];
      }),
    }));

    // ------------------------------------------------------------ CRC cards
    const classes = tkeys.filter((key) => !TABLES[key].assoc).slice(0, 12);
    out.push(
      k.section({ ar: "بطاقات الأصناف والمسؤوليات والمتعاونين (CRC)", en: "Class–responsibility–collaborator (CRC) cards" }),
      k.p({ ar: "بطاقة CRC أداة تحليل كائني خفيفة: لكل صنف مرشح ما يعرفه وما يفعله (المسؤوليات) والأصناف التي يحتاجها لأداء ذلك (المتعاونون). وتُستمد المسؤوليات هنا من حقول الكيان ومن المتطلبات التي تعمل عليه، والمتعاونون من علاقاته.", en: "A CRC card is a lightweight object-oriented analysis tool: for each candidate class, what it knows and does (responsibilities) and which classes it needs to do so (collaborators). Here responsibilities come from the entity's fields and the requirements that act on it, and collaborators from its relationships." }),
      k.table({
        caption: { ar: "بطاقات CRC للأصناف المرشحة", en: "CRC cards for the candidate classes" }, id: "c4-crc", cls: "xs", widths: ["16%", "56%", "28%"],
        head: [{ ar: "الصنف", en: "Class" }, { ar: "المسؤوليات", en: "Responsibilities" }, { ar: "المتعاونون", en: "Collaborators" }],
        rows: classes.map((key) => {
          const knows = TABLES[key].cols.filter((c) => !keyOf(c).pk && !keyOf(c).fk).slice(0, 4).map((c) => c[0]);
          const does = FR.filter((f) => tablesOfFr(f).includes(key)).slice(0, 3);
          const collab = [...new Set([...fks.filter((r) => r.a === key).map((r) => r.b), ...fks.filter((r) => r.b === key).map((r) => r.a)])].map(pascal);
          return [`<b>${L(pascal(key))}</b>`, `${knows.length ? `${ar ? "يعرف" : "Knows"}: ${knows.map((x) => L(x)).join(ar ? "، " : ", ")}` : ""}${does.length ? `<br>${ar ? "يدعم" : "Supports"}: ${does.map((f) => `${L(f.id)} ${t(T(f))}`).join(" ")}` : ""}`, collab.map(L).join(ar ? "، " : ", ") || "—"];
        }),
      }),
    );
    if (tkeys.filter((key) => !TABLES[key].assoc).length > classes.length) out.push(k.note(chap(k, "06-data-design")
      ? { ar: `تعرض البطاقات أهم الأصناف فقط؛ والقائمة الكاملة للكيانات في ${chap(k, "06-data-design")}.`, en: `The cards show the main classes only; the full list of entities is in ${chap(k, "06-data-design")}.` }
      : { ar: `تعرض البطاقات أول ${arN(classes.length, "صنف", "أصناف", "صنفًا")} فقط من أصناف النموذج.`, en: `The cards show the first ${classes.length} classes of the model only.` }));
    return out;
  },
};
