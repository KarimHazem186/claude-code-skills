// Chapter 5 — Architecture and design. Built from PROJECT.architecture (style, components, links), PROJECT.stack,
// PROJECT.environments, MODULES, FR, UC, API and TABLES (entity classes). Nothing here is typed per project except the
// optional PROJECT.architecture.why (reason for the chosen style).
// For a real project: check the components and links against the code (folders, services, docker-compose), keep only the
// design patterns the code really uses (PROJECT.architecture.patterns; empty = recommended patterns, marked as plan), and confirm the sequence diagrams follow the real request path.
import { makeDiag, PAL } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { ACTORS, API, FR, MODULES, PROJECT as P, TABLES, UC } from "../data/model.mjs";
import { arN, authOf, chap, has, ids, join, keyOf, plan, T, theory } from "./_lib.mjs";

const SCREENS = M.SCREENS ?? [], STATES = M.STATES ?? [];
// Nullability is known only when the model writes NN on its columns; then an FK without NN (and not a PK) is optional.
const NULLS_KNOWN = Object.values(TABLES).some((tb) => (tb.cols ?? []).some((c) => keyOf(c).nn));
const optFk = (col) => NULLS_KNOWN && !keyOf(col).nn && !keyOf(col).pk;

const LR = (s) => "\u2066" + s + "\u2069"; // isolates a Latin label (multiplicity, protocol) inside an SVG on RTL pages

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

// Architecture styles: what each is, when it fits, its costs. The chosen one is P.architecture.style.
const STYLES = {
  layered: { ar: "المعمارية الطبقية", en: "Layered", what: { ar: "طبقات عرض ومنطق أعمال وبيانات، تعتمد كل طبقة على التي تحتها فقط.", en: "Presentation, business and data layers; each depends only on the one below." }, plus: { ar: "بسيطة وواضحة وسهلة الاختبار", en: "Simple, clear, easy to test" }, minus: { ar: "قد تضيف استدعاءات عابرة بين الطبقات", en: "Can add pass-through calls between layers" } },
  "client-server": { ar: "عميل وخادم", en: "Client–server", what: { ar: "عملاء يطلبون الخدمة من خادم مركزي يملك البيانات.", en: "Clients request services from a central server that owns the data." }, plus: { ar: "تحكم مركزي في البيانات والأمن", en: "Central control of data and security" }, minus: { ar: "الخادم نقطة اختناق ونقطة فشل واحدة", en: "The server is a bottleneck and a single point of failure" } },
  mvc: { ar: "النموذج والعرض والمتحكم", en: "Model–View–Controller", what: { ar: "فصل البيانات (النموذج) عن العرض وعن معالجة الطلبات (المتحكم).", en: "Separates data (model) from presentation (view) and request handling (controller)." }, plus: { ar: "فصل واضح للمسؤوليات وتطوير متوازٍ", en: "Clear separation of concerns, parallel work" }, minus: { ar: "متحكمات متضخمة إن لم تُضبط", en: "Controllers grow large if unchecked" } },
  microservices: { ar: "الخدمات المصغرة", en: "Microservices", what: { ar: "خدمات صغيرة مستقلة النشر، لكل منها بياناتها، تتواصل عبر الشبكة.", en: "Small independently deployed services, each owning its data, talking over the network." }, plus: { ar: "توسع ونشر مستقل لكل خدمة", en: "Independent scaling and deployment" }, minus: { ar: "تعقيد تشغيلي وتوزيع البيانات", en: "Operational complexity and distributed data" } },
  "event-driven": { ar: "المعتمدة على الأحداث", en: "Event-driven", what: { ar: "مكونات تنشر أحداثًا وتستهلكها عبر وسيط رسائل.", en: "Components publish and consume events through a message broker." }, plus: { ar: "اقتران ضعيف واستجابة غير متزامنة", en: "Loose coupling, asynchronous response" }, minus: { ar: "تتبع التدفق والأخطاء أصعب", en: "Flows and failures are harder to trace" } },
  serverless: { ar: "بلا خوادم", en: "Serverless", what: { ar: "دوال تُشغَّل عند الطلب على منصة سحابية مُدارة.", en: "Functions run on demand on a managed cloud platform." }, plus: { ar: "لا إدارة خوادم والدفع حسب الاستخدام", en: "No servers to manage, pay per use" }, minus: { ar: "قيود زمن التشغيل والارتباط بالمزوّد", en: "Runtime limits and vendor lock-in" } },
};

// Component role from its icon / name: client, server, db or ext (external system).
const roleOf = (c) => (c.external ? "ext" : c.icon === "db" || /data|store|db|sql/i.test(c.en) ? "db" : ["globe", "mobile"].includes(c.icon) || /client|web|app|front|mobile|ui/i.test(c.en) ? "client" : "server");
const ROLE_LAYER = { client: { ar: "طبقة العرض", en: "Presentation layer" }, server: { ar: "طبقة منطق الأعمال", en: "Business logic layer" }, db: { ar: "طبقة البيانات", en: "Data layer" }, ext: { ar: "طبقة التكامل", en: "Integration layer" } };
const ROLE_COLOR = { client: "sky", server: "brand", db: "sand", ext: "lav" };

// Entity classes from tables: "loan_items" → "LoanItem"; SQL types → domain types.
const singular = (w) => (/ies$/.test(w) ? w.slice(0, -3) + "y" : /(ss|us)$/.test(w) ? w : /s$/.test(w) ? w.slice(0, -1) : w);
const className = (id) => id.split(/[_\s-]+/).map((p, i, a) => (i === a.length - 1 ? singular(p) : p)).map((p) => p[0].toUpperCase() + p.slice(1)).join("");
const domType = (sql) => { const s = String(sql).toUpperCase(); return /INT|SERIAL/.test(s) ? "int" : /DEC|NUM|MONEY|FLOAT|DOUBLE|REAL/.test(s) ? "decimal" : /BOOL|BIT/.test(s) ? "bool" : /TIMESTAMP|DATETIME/.test(s) ? "datetime" : /DATE/.test(s) ? "date" : /TIME/.test(s) ? "time" : /JSON/.test(s) ? "json" : "string"; };
const fkOf = (key) => keyOf([null, null, key]).fk?.table ?? null; // "FK members.id", "FK members.id UQ", "NN FK …"
const isPk = (key) => keyOf([null, null, key]).pk;

/** Groups tables into connected clusters of at most `max` (breadth-first over foreign keys), in model order. */
function clusters(max) {
  const idsAll = Object.keys(TABLES), adj = Object.fromEntries(idsAll.map((i) => [i, new Set()]));
  for (const [id, tb] of Object.entries(TABLES)) for (const c of tb.cols) { const p = fkOf(c[2]); if (p && adj[p] && p !== id) { adj[id].add(p); adj[p].add(id); } }
  const seen = new Set(), out = [];
  for (const s of idsAll) {
    if (seen.has(s)) continue;
    const g = [s]; seen.add(s);
    for (let i = 0; i < g.length && g.length < max; i++) for (const n of adj[g[i]]) if (!seen.has(n) && g.length < max) { seen.add(n); g.push(n); }
    out.push(g);
  }
  // merge small clusters so a figure is not wasted on one table
  const merged = [];
  for (const g of out) { const last = merged.at(-1); if (last && last.length + g.length <= max && (g.length <= 2 || last.length <= 2)) last.push(...g); else merged.push([...g]); }
  return merged;
}

export default {
  title: { ar: "التصميم المعماري وتصميم النظام", en: "Architecture and System Design" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const A = P.architecture ?? { style: "layered", components: [], links: [] };
    const comps = A.components ?? [], links = A.links ?? [];
    const style = STYLES[A.style] ?? STYLES.layered;
    const role = Object.fromEntries(comps.map((c) => [c.id, roleOf(c)]));
    const first = (r) => comps.find((c) => role[c.id] === r);
    // the node is named after a stack entry only when one really names the hosting (never "the last stack item")
    const hosting = (P.stack ?? []).find((s) => /host|deploy|cloud|infra|server|platform/i.test(s.layer?.en ?? "") && !/framework|runtime/i.test(s.layer?.en ?? ""));
    const hasEnv = (P.environments ?? []).length > 0;
    const nm = (x) => (ar && /^[A-Za-z]/.test(t(x)) ? L(t(x)) : t(x));
    const envBuilt = (P.environments ?? []).filter((e) => !e.planned), envPlanned = (P.environments ?? []).filter((e) => e.planned);

    // ---------------- design process and refinement
    const m0 = MODULES[0], fr0 = m0 ? FR.filter((f) => f.module === m0.id) : [], api0 = fr0.flatMap((f) => f.api ?? [])[0];
    const refinement = D.flow([
      { icon: "target", title: { ar: "النظام", en: "System" }, text: P.name },
      ...(m0 ? [{ icon: m0.icon ?? "layers", title: { ar: "الوحدة", en: "Module" }, text: T(m0) }] : []),
      ...(fr0[0] ? [{ icon: "doc", title: { ar: "المتطلب", en: "Requirement" }, text: fr0[0].id }] : []),
      ...(api0 ? [{ icon: "code", title: { ar: "الواجهة البرمجية", en: "Interface" }, text: api0 }] : []),
      { icon: "check", title: { ar: "الوحدة البرمجية", en: "Code unit" }, text: { ar: "دالة قابلة للاختبار", en: "a testable function" } },
    ], { boxH: 78 });

    // ---------------- structure chart: system → modules → requirements (≤ 6 modules per figure)
    const structureCharts = [];
    for (let s = 0; s < MODULES.length; s += 6) {
      const mods = MODULES.slice(s, s + 6), n = mods.length, colW = 800 / n, bw = Math.min(170, colW - 14);
      const per = mods.map((m) => FR.filter((f) => f.module === m.id));
      const maxRows = Math.min(5, Math.max(1, ...per.map((x) => x.length)));
      const h = 190 + maxRows * 32;
      const nodes = [{ id: "root", x: 300, y: 6, w: 200, h: 52, title: P.name, color: "ink", ink: "#fff", titleColor: "#fff", bold: true }];
      const edges = [];
      mods.forEach((m, i) => {
        const x = i * colW + (colW - bw) / 2;
        nodes.push({ id: m.id, x, y: 100, w: bw, h: 58, title: T(m), icon: m.icon, color: "brand", fs: 11.5 });
        edges.push({ from: "root", to: m.id, via: [[400, 80], [x + bw / 2, 80]], fs: "b", ts: "t" });
        const list = per[i].slice(0, 5);
        list.forEach((f, j) => { nodes.push({ id: f.id, x: x + 14, y: 186 + j * 32, w: bw - 14, h: 24, title: f.id, color: "grey", fs: 10.5 }); });
        if (list.length) edges.push({ from: m.id, to: list.at(-1).id, head: "", via: [[x + 6, 158], [x + 6, 186 + (list.length - 1) * 32 + 12]], ts: "l" });
        if (per[i].length > 5) nodes.push({ id: `${m.id}-more`, x: x + 14, y: 186 + 5 * 32 - 8, w: bw - 14, h: 14, shape: "plain", text: `+${per[i].length - 5}`, fs: 10 });
      });
      structureCharts.push(D.graph({ w: 800, h: h + 8, nodes, edges }));
    }

    // ---------------- component diagram from P.architecture
    const internal = comps.filter((c) => !c.external), external = comps.filter((c) => c.external);
    const cw = Math.min(190, (800 - 40 * (internal.length - 1)) / Math.max(1, internal.length));
    const gap = internal.length > 1 ? (800 - cw * internal.length) / (internal.length - 1) : 0;
    const pos = {};
    internal.forEach((c, i) => { pos[c.id] = { x: internal.length === 1 ? 305 : i * (cw + gap), y: 40 }; });
    const extX = {};
    external.forEach((c, i) => {
      const peer = links.find(([a, b]) => (a === c.id && pos[b]) || (b === c.id && pos[a]));
      const anchor = peer ? pos[peer[0] === c.id ? peer[1] : peer[0]].x : i * (cw + gap);
      let x = anchor; while (Object.values(extX).includes(x)) x += cw + 20; extX[c.id] = x; pos[c.id] = { x: Math.min(800 - cw, x), y: 190 };
    });
    const compNodes = comps.map((c) => ({ id: c.id, x: pos[c.id].x, y: pos[c.id].y, w: cw, h: 70, title: T(c), text: c.external ? { ar: "«نظام خارجي»", en: "«external»" } : { ar: "«مكوّن»", en: "«component»" }, icon: c.icon, color: ROLE_COLOR[role[c.id]], dash: !!c.external }));
    const compEdges = links.filter(([a, b]) => pos[a] && pos[b]).map(([a, b, proto]) => ({ from: a, to: b, label: proto ? LR(proto) : "", dy: pos[a].y === pos[b].y ? -8 : 0 }));
    const components = comps.length ? D.graph({ w: 800, h: external.length ? 270 : 120, nodes: compNodes, edges: compEdges }) : "";

    // ---------------- deployment diagram: user device | server | external services
    const deplCols = [
      { key: "client", title: SCREENS.length ? { ar: "«جهاز» جهاز المستخدم", en: "«device» User device" } : { ar: "«عميل» تطبيقات عميلة", en: "«client» Client applications" }, color: "sky", items: comps.filter((c) => role[c.id] === "client") },
      { key: "server", title: hosting ? { ar: `«خادم» ${t(hosting.tech)}`, en: `«node» ${t(hosting.tech)}` } : hasEnv ? { ar: "«خادم» بيئة الإنتاج", en: "«node» Production server" } : { ar: "جانب الخادم", en: "Server side" }, color: "brand", items: comps.filter((c) => role[c.id] === "server" || role[c.id] === "db") },
      { key: "ext", title: { ar: "«خدمات» خارجية", en: "«services» External" }, color: "lav", items: external },
    ].filter((c) => c.items.length);
    const dW = 800 / deplCols.length, dNodes = [], frames = [], labelsD = [];
    const maxItems = Math.max(1, ...deplCols.map((c) => c.items.length));
    const dH = 70 + maxItems * 78;
    deplCols.forEach((c, i) => {
      const x = i * dW + 8;
      frames.push({ x, y: 4, w: dW - 16, h: dH - 8, color: c.color, opacity: 0.16, title: c.title });
      c.items.forEach((it, j) => dNodes.push({ id: it.id, x: x + 42, y: 44 + j * 78, w: dW - 100, h: 58, title: T(it), text: role[it.id] === "db" ? { ar: "«قاعدة بيانات»", en: "«database»" } : role[it.id] === "client" ? (SCREENS.length ? { ar: "«واجهة»", en: "«artifact»" } : { ar: "«عميل»", en: "«client»" }) : role[it.id] === "ext" ? { ar: "«خدمة»", en: "«service»" } : { ar: "«تطبيق»", en: "«application»" }, icon: it.icon, color: ROLE_COLOR[role[it.id]], row: true, fs: 11.5 }));
    });
    const deployment = deplCols.length ? D.graph({ w: 800, h: dH, frames, nodes: dNodes, labels: labelsD, edges: links.filter(([a, b]) => dNodes.find((n) => n.id === a) && dNodes.find((n) => n.id === b)).map(([a, b, proto]) => { const A = dNodes.find((n) => n.id === a), Bn = dNodes.find((n) => n.id === b); return { from: a, to: b, label: proto ? LR(proto) : "", dy: A.y === Bn.y ? -9 : 0, dx: A.y !== Bn.y ? 22 : 0 }; }) }) : "";

    // ---------------- class diagrams from TABLES (≤ 8 classes per figure)
    const entityTables = Object.keys(TABLES).filter((id) => !TABLES[id].assoc);
    const anyOpt = Object.values(TABLES).some((tb) => tb.cols.some((c) => fkOf(c[2]) && optFk(c)));
    const classFigs = clusters(8).map((g) => g.filter((id) => !TABLES[id].assoc)).filter((g) => g.length).map((g) => {
      const W = 210, colX = [4, 295, 586];
      const rowsOf = (id) => TABLES[id].cols.filter((c) => !fkOf(c[2])).slice(0, 7).map((c) => `${isPk(c[2]) ? "#" : "-"} ${c[0]}: ${domType(c[1])}`);
      const heights = g.map((id) => 30 + Math.max(1, rowsOf(id).length) * 15 + 8);
      const hOf = (id) => heights[g.indexOf(id)];
      const rel = [];
      for (const id of g) for (const c of TABLES[id].cols) {
        const p = fkOf(c[2]); if (p && g.includes(p) && p !== id) rel.push([id, p, optFk(c) ? "* .. 0..1" : "* .. 1"]);
      }
      for (const [, tb] of Object.entries(TABLES)) if (tb.assoc) {
        const ps = tb.cols.map((c) => fkOf(c[2])).filter(Boolean);
        if (ps.length >= 2 && g.includes(ps[0]) && g.includes(ps[1])) rel.push([ps[0], ps[1], "* .. *"]);
      }
      const { P: at, bottom } = gridPlace(g, { colX, w: W, h: hOf, top: 8, gap: 56, links: rel });
      const nodes = g.map((id) => ({ id, ...at[id], shape: "class", title: LR(className(id)), rows: rowsOf(id), ops: [], color: "brand" }));
      const edges = rel.map(([a, b, m]) => ({ from: a, to: b, head: "", label: LR(m), ...labelOff(at[a], at[b], m) }));
      return { g, svg: D.graph({ w: 800, h: bottom + 8, nodes, edges }) };
    });

    // ---------------- sequence diagrams for the main use cases (human actors, with endpoints)
    const client = first("client"), server = first("server"), db = first("db");
    const seqUCs = [];
    for (const u of UC) {
      const act = (u.actors ?? []).map((id) => ACTORS.find((a) => a.id === id)).find((a) => a && a.kind !== "system"); // the use case's primary actor
      const eps = [...new Set((u.fr ?? []).flatMap((f) => FR.find((x) => x.id === f)?.api ?? []))];
      if (act && eps.length && !seqUCs.some((s) => s.act.id === act.id)) seqUCs.push({ u, act, eps: eps.slice(0, 3) });
      if (seqUCs.length === 2) break;
    }
    const seqOf = ({ u, act, eps }) => {
      const ext = ACTORS.find((a) => (u.actors ?? []).includes(a.id) && a.kind === "system");
      const parts = [{ id: "u", title: T(act), color: "grey" }, { id: "c", title: client ? T(client) : { ar: "الواجهة", en: "Client" }, color: "sky" }, { id: "s", title: server ? T(server) : { ar: "الخادم", en: "Server" }, color: "brand" }, { id: "d", title: db ? T(db) : { ar: "قاعدة البيانات", en: "Database" }, color: "sand" }];
      if (ext) parts.push({ id: "x", title: T(ext), color: "lav" });
      const msgs = [{ from: "u", to: "c", text: T(u) }];
      eps.forEach((ep) => {
        const write = !/^GET /.test(ep);
        const api = API.find((a) => `${a.method} ${a.path}` === ep);
        msgs.push({ from: "c", to: "s", text: ep });
        // a public endpoint has no sign-in step; a protected one checks the token and the role
        if (!api || authOf(api).some((r) => r !== "public")) msgs.push({ from: "s", to: "s", text: { ar: "التحقق من الهوية والصلاحية", en: "authenticate + authorise" } });
        // validation and transactions are drawn only when the code has them (PRACTICES)
        if (write && has("inputValidation")) msgs.push({ from: "s", to: "s", text: { ar: "التحقق من المدخلات", en: "validate input" } });
        msgs.push({ from: "s", to: "d", text: !write ? { ar: "استعلام", en: "query" } : has("transactions") ? { ar: "كتابة داخل معاملة", en: "write in a transaction" } : { ar: "كتابة (إدراج أو تعديل)", en: "write (insert / update)" } });
        msgs.push({ from: "d", to: "s", text: write ? { ar: "تأكيد الحفظ", en: "committed" } : { ar: "السجلات", en: "rows" }, ret: true });
        msgs.push({ from: "s", to: "c", text: { ar: "الرد", en: "response" }, ret: true });
      });
      if (ext) msgs.push({ from: "s", to: "x", text: { ar: "إشعار / استدعاء خارجي", en: "notify / external call" } });
      msgs.push({ from: "c", to: "u", text: SCREENS.length ? { ar: "عرض النتيجة", en: "show the result" } : { ar: "النتيجة", en: "result" }, ret: true });
      return D.seq({ parts, msgs, step: 26 });
    };

    // ---------------- design patterns (keep only those the code uses)
    const auths = [...new Set(API.flatMap(authOf))];
    const hasExt = external.length > 0;
    // The patterns the code really uses (PROJECT.architecture.patterns: name + where). Without them, the chapter recommends
    // patterns (RECOMMENDED below, marked as plan) instead of claiming them.
    const BUILT = A.patterns ?? [];
    const RECOMMENDED = [
      { name: "Repository", ar: "عزل الوصول إلى البيانات خلف واجهة واحدة", en: "Hide data access behind one interface", use: { ar: `وصول موحد إلى ${arN(Object.keys(TABLES).length, "جدول", "جداول", "جدولًا")} بدل استعلامات متناثرة في المسارات`, en: `Uniform access to the ${Object.keys(TABLES).length} tables instead of queries scattered across the routes` } },
      { name: "Service layer", ar: "قواعد العمل في دوال خدمة مستقلة عن المسارات", en: "Business rules in service functions separate from the routes", use: { ar: "تُختبر القواعد دون خادم ويعاد استخدامها بين المسارات", en: "Rules can be tested without the server and reused across routes" } },
      { name: "Middleware", ar: "سلسلة معالجات يمر بها الطلب", en: "A chain of handlers each request passes", use: { ar: `التحقق من الهوية والصلاحية في مكان واحد لكل مستوى (${auths.map((a) => L(a)).join("، ")})`, en: `Authentication and authorisation in one place per level (${auths.join(", ")})` } },
      { name: "DTO", ar: "كائنات نقل بيانات بين الطبقات", en: "Data transfer objects between layers", use: { ar: "ردود ثابتة الشكل لا تكشف الأعمدة الداخلية", en: "Stable response shapes that never expose internal columns" } },
      ...(hasExt ? [{ name: "Observer / Queue", ar: "إخطار المشتركين بالأحداث دون اقتران مباشر", en: "Notify subscribers of events without direct coupling", use: { ar: `إرسال الأحداث إلى ${join(k, external.map((e) => T(e)))} خارج دورة الطلب`, en: `Send events to ${join(k, external.map((e) => T(e)))} outside the request cycle` } }] : []),
      ...(P.features?.payments ? [{ name: "Strategy", ar: "خوارزميات قابلة للتبديل خلف واجهة واحدة", en: "Interchangeable algorithms behind one interface", use: { ar: "مزوّدو الدفع وطرق الدفع", en: "Payment providers and methods" } }] : []),
    ];

    // ---------------- architecture decision log from the stack
    const ADR = [
      { id: "ADR-01", ar: `اعتماد ${t(style)}`, en: `Adopt the ${style.en} architecture`, why: A.why ?? null },
      ...(P.stack ?? []).map((s, i) => ({ id: `ADR-${String(i + 2).padStart(2, "0")}`, ar: `${t(s.layer)}: ${t(s.tech)}`, en: `${s.layer.en}: ${t(s.tech)}`, why: s.why })),
    ];

    const COH = [
      ["Functional", "وظيفي", { ar: "كل العناصر تؤدي مهمة واحدة محددة", en: "All elements perform one well-defined task" }, 7],
      ["Sequential", "تتابعي", { ar: "مخرج عنصر هو مدخل التالي", en: "One element's output is the next one's input" }, 6],
      ["Communicational", "اتصالي", { ar: "العناصر تعمل على البيانات نفسها", en: "Elements operate on the same data" }, 5],
      ["Procedural", "إجرائي", { ar: "العناصر تتبع ترتيب تنفيذ محددًا", en: "Elements follow a fixed order of execution" }, 4],
      ["Temporal", "زمني", { ar: "العناصر تُنفذ في الوقت نفسه (مثل التهيئة)", en: "Elements run at the same time (e.g. start-up)" }, 3],
      ["Logical", "منطقي", { ar: "عناصر متشابهة منطقيًا يُختار أحدها بعلامة", en: "Logically similar elements, one chosen by a flag" }, 2],
      ["Coincidental", "عَرَضي", { ar: "لا علاقة بين العناصر", en: "No relation between elements" }, 1],
    ];
    const COU = [
      ["Data", "بالبيانات", { ar: "تمرير معاملات بسيطة فقط", en: "Only simple parameters are passed" }, 1],
      ["Stamp", "بالهيكل", { ar: "تمرير هيكل بيانات كامل يُستخدم جزء منه", en: "A whole structure is passed, part of it used" }, 2],
      ["Control", "بالتحكم", { ar: "تمرير علامة تتحكم في منطق الآخر", en: "A flag that steers the other's logic" }, 3],
      ["External", "خارجي", { ar: "الاعتماد على صيغة أو جهاز أو بروتوكول خارجي", en: "Shared external format, device or protocol" }, 4],
      ["Common", "مشترك", { ar: "مشاركة بيانات عامة", en: "Shared global data" }, 5],
      ["Content", "بالمحتوى", { ar: "تعديل البيانات الداخلية لوحدة أخرى مباشرة", en: "Directly changing another module's internals" }, 6],
    ];

    const relEx = (() => { for (const [id, tb] of Object.entries(TABLES)) for (const c of tb.cols) { const p = fkOf(c[2]); if (p && p !== id && TABLES[p]) return `${className(id)} → ${className(p)}`; } return "Order → Customer"; })();
    const relFig = D.graph({
      w: 800, h: 232,
      nodes: [
        ["as", "A", "B", 0], ["ag", "Team", "Player", 1], ["co", "Order", "OrderLine", 2],
        ["in", "Staff", "Person", 3], ["de", "Report", "Printer", 4], ["re", "Mailer", "Notifier", 5],
      ].flatMap(([id, a, b, i]) => {
        const x = (i % 3) * 270, y = Math.floor(i / 3) * 120;
        return [{ id: `${id}1`, x, y: y + 34, w: 90, h: 36, shape: "class", title: LR(a), color: "brand" }, { id: `${id}2`, x: x + 160, y: y + 34, w: 90, h: 36, shape: "class", title: LR(b), color: "brand" }];
      }).map((n) => (n.id === "as1" ? { ...n, title: LR(relEx.split(" → ")[0]) } : n.id === "as2" ? { ...n, title: LR(relEx.split(" → ")[1]) } : n)),
      edges: [
        { from: "as1", to: "as2", head: "", label: LR("* .. 1") },
        { from: "ag2", to: "ag1", head: "odia" },
        { from: "co2", to: "co1", head: "dia" },
        { from: "in1", to: "in2", head: "tri" },
        { from: "de1", to: "de2", head: "open", dash: true },
        { from: "re1", to: "re2", head: "tri", dash: true },
      ],
      labels: [
        [0, { ar: "ارتباط", en: "Association" }], [1, { ar: "تجميع", en: "Aggregation" }], [2, { ar: "تركيب", en: "Composition" }],
        [3, { ar: "وراثة (تعميم)", en: "Inheritance (generalisation)" }], [4, { ar: "اعتماد", en: "Dependency" }], [5, { ar: "تحقيق (تنفيذ واجهة)", en: "Realisation" }],
      ].map(([i, text]) => ({ x: (i % 3) * 270 + 125, y: Math.floor(i / 3) * 120 + 20, text, cls: "big" })),
    });

    const uses = (types) => types.map((x) => ({ ...x }));
    const here = chap(k, "05-architecture-design"), c4 = chap(k, "04-analysis-models");
    const UML = uses([
      ["Class", "الأصناف", "s", classFigs.length ? here : ""], ["Object", "الكائنات", "s", ""], ["Component", "المكونات", "s", comps.length ? here : ""],
      ["Deployment", "النشر", "s", deplCols.length ? here : ""], ["Package", "الحزم", "s", ""], ["Composite structure", "الهيكل المركب", "s", ""], ["Profile", "الملف التعريفي", "s", ""],
      ["Use case", "حالات الاستخدام", "b", UC.length ? c4 : ""], ["Activity", "النشاط", "b", UC.length ? c4 : ""], ["State machine", "آلة الحالات", "b", STATES.length ? c4 : ""],
      ["Sequence", "التتابع", "b", seqUCs.length || P.features?.payments ? here : ""], ["Communication", "الاتصال", "b", ""], ["Timing", "التوقيت", "b", ""], ["Interaction overview", "نظرة عامة على التفاعل", "b", ""],
    ].map(([en, arn, kind, where]) => ({ en, ar: arn, kind, where })));

    const out = [
      k.p({
        ar: `يحوّل هذا الفصل المتطلبات${chap(k, "04-analysis-models") ? " ونماذج التحليل" : ""} إلى تصميم قابل للتنفيذ لـ${nm(P.name)}: المبادئ التي يقوم عليها، والمعمارية المختارة${comps.length ? " ومكوناتها ونشرها" : ""}، والتصميم الهيكلي والكائني${seqUCs.length ? "، ومخططات التتابع" : ""}، والأنماط التصميمية، وسجل القرارات المعمارية.`,
        en: `This chapter turns the requirements${chap(k, "04-analysis-models") ? " and analysis models" : ""} into a buildable design for ${t(P.name)}: the principles behind it, the chosen architecture${comps.length ? " with its components and deployment" : ""}, the structured and object-oriented design${seqUCs.length ? ", sequence diagrams" : ""}, design patterns and the architecture decision log.`,
      }),

      k.section({ ar: "عملية التصميم", en: "The design process" }),
      k.p(theory({
        ar: "يجري التصميم على مستويين: تصميم معماري يحدد المكونات الرئيسية وعلاقاتها وتوزيعها، ثم تصميم تفصيلي يحدد بنية كل مكوّن وواجهاته وبياناته وخوارزمياته. ويُراجَع كل مستوى قبل البدء في التالي، ويُتتبَّع كل عنصر تصميم إلى المتطلب الذي يحققه.",
        en: "Design runs at two levels: architectural design fixes the main components, their relations and their distribution; detailed design then fixes each component's structure, interfaces, data and algorithms. Each level is reviewed before the next starts, and every design element is traced to the requirement it satisfies.",
      })),
      D.fig("c5-design-process", D.flow([
        { icon: "doc", title: { ar: "المتطلبات", en: "Requirements" }, text: { ar: arN(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا"), en: `${FR.length} functional` } },
        { icon: "layers", title: { ar: "التصميم المعماري", en: "Architectural design" }, text: style },
        { icon: "gear", title: { ar: "التصميم التفصيلي", en: "Detailed design" }, text: { ar: "أصناف وبيانات وواجهات", en: "classes, data, interfaces" } },
        { icon: "eye", title: { ar: "مراجعة التصميم", en: "Design review" }, text: { ar: "قبل التنفيذ", en: "before coding" } },
        { icon: "code", title: { ar: "التنفيذ", en: "Construction" }, text: { ar: "وفق التصميم المعتمد", en: "to the approved design" } },
      ]), { caption: { ar: "مراحل عملية التصميم", en: "Stages of the design process" } }),

      k.section({ ar: "مبادئ التصميم المطبقة", en: "Design principles applied" }),
      k.sub({ ar: "التجريد والتنقيح التدريجي", en: "Abstraction and stepwise refinement" }),
      k.p({
        ar: "التجريد (Abstraction) هو إظهار ما يهم في مستوى معين وإخفاء التفاصيل، والتنقيح التدريجي (Stepwise refinement) هو النزول من وصف عام إلى تفاصيل أدق خطوة بعد خطوة. ويوضح الشكل التالي هذا النزول في النظام من المستوى الأعلى حتى وحدة برمجية قابلة للاختبار.",
        en: "Abstraction shows what matters at a given level and hides the detail; stepwise refinement moves from a general description to finer detail one step at a time. The figure follows this descent in the system from the top level down to a testable code unit.",
      }),
      D.fig("c5-refinement", refinement, { caption: { ar: "التنقيح التدريجي من النظام إلى الوحدة البرمجية", en: "Stepwise refinement from the system to a code unit" } }),
      k.sub({ ar: "النمطية وإخفاء المعلومات والاستقلال الوظيفي", en: "Modularity, information hiding and functional independence" }),
      k.p({
        ar: `يُقسَّم النظام إلى وحدات (Modularity) لكل منها مسؤولية واحدة، وتخفي كل وحدة قراراتها الداخلية (Information hiding) فلا تكشف إلا واجهتها: ${SCREENS.length ? "نقاط الواجهة البرمجية والشاشات التي تخدمها" : "نقاط الواجهة البرمجية التي تخدمها"}. ويقاس الاستقلال الوظيفي بتماسك مرتفع داخل الوحدة واقتران منخفض بينها وبين غيرها.`,
        en: `The system is divided into modules, each with one responsibility; each module hides its internal decisions and exposes only its interface — ${SCREENS.length ? "the endpoints and screens it serves" : "the endpoints it serves"}. Functional independence is measured by high cohesion inside a module and low coupling between modules.`,
      }),
      k.table({
        // no Screens column for a system without screens (an API or a back-end service)
        caption: SCREENS.length ? { ar: "واجهة كل وحدة: المتطلبات والشاشات ونقاط الواجهة البرمجية", en: "Interface of each module: requirements, screens and endpoints" } : { ar: "واجهة كل وحدة: المتطلبات ونقاط الواجهة البرمجية", en: "Interface of each module: requirements and endpoints" },
        id: "c5-module-interfaces", cls: "small", widths: SCREENS.length ? ["22%", "26%", "18%", "34%"] : ["24%", "32%", "44%"],
        head: [{ ar: "الوحدة", en: "Module" }, { ar: "المتطلبات", en: "Requirements" }, ...(SCREENS.length ? [{ ar: "الشاشات", en: "Screens" }] : []), { ar: "نقاط الواجهة البرمجية", en: "Endpoints" }],
        rows: MODULES.map((m) => {
          const fs = FR.filter((f) => f.module === m.id);
          return [t(T(m)), ids(k, fs.map((f) => f.id)) || "—", ...(SCREENS.length ? [ids(k, [...new Set(fs.flatMap((f) => f.screens ?? []))]) || "—"] : []), [...new Set(fs.flatMap((f) => f.api ?? []))].map((e) => `<span class="ltrcell">${k.esc(e)}</span>`).join("<br>") || "—"];
        }),
      }),

      k.section({ ar: "التصميم المعماري", en: "Architectural design" }),
      k.p({
        ar: `اعتمد النظام ${t(style)}: ${t(style.what)}${comps.length ? ` ويتكون من ${arN(comps.length, "مكوّن", "مكونات", "مكوّنًا")}${external.length ? `، منها ${arN(external.length, "نظام خارجي", "أنظمة خارجية", "نظامًا خارجيًا")}` : ""}.` : ""}`,
        en: `The system follows the ${style.en} architecture: ${style.what.en}${comps.length ? ` It has ${comps.length} ${comps.length === 1 ? "component" : "components"}${external.length ? `, ${external.length} of them external ${external.length === 1 ? "system" : "systems"}` : ""}.` : ""}`,
      }),
      A.why ? k.p(A.why) : k.tbd({ ar: "سبب اختيار هذا النمط المعماري لهذا المشروع (PROJECT.architecture.why)", en: "Why this architecture style fits this project (PROJECT.architecture.why)" }),
      comps.length ? D.fig("c5-layers", D.layers(["client", "server", "db", "ext"].filter((r) => comps.some((c) => role[c.id] === r)).map((r) => ({
        title: r === "client" && !SCREENS.length ? { ar: "طبقة العملاء", en: "Client layer" } : ROLE_LAYER[r], color: ROLE_COLOR[r], icon: first(r)?.icon, text: { ar: comps.filter((c) => role[c.id] === r).map((c) => c.ar).join("، "), en: comps.filter((c) => role[c.id] === r).map((c) => c.en).join(", ") },
      }))), { caption: { ar: "طبقات النظام ومكوناتها", en: "System layers and their components" } }) : "",
      k.sub({ ar: "مقارنة الأنماط المعمارية", en: "Architecture styles compared" }),
      k.table({
        caption: { ar: "مقارنة الأنماط المعمارية", en: "Comparison of architecture styles" }, id: "c5-styles", cls: "small", widths: ["18%", "34%", "22%", "26%"],
        head: [{ ar: "النمط", en: "Style" }, { ar: "الفكرة", en: "Idea" }, { ar: "المزايا", en: "Strengths" }, { ar: "القيود", en: "Weaknesses" }],
        rows: Object.entries(STYLES).map(([key, s]) => [key === A.style ? `<b>${t(s)} ✓</b>` : t(s), t(s.what), t(s.plus), t(s.minus)]),
      }),
      ...(comps.length ? [k.sub({ ar: "مخطط المكونات", en: "Component diagram" }),
      k.p({
        ar: "يبين مخطط المكونات (Component diagram) الأجزاء القابلة للنشر والاستبدال في النظام والواجهات التي تتصل عبرها؛ والمكونات الخارجية مرسومة بإطار متقطع.",
        en: "The component diagram shows the deployable, replaceable parts of the system and the interfaces they connect through; external components are drawn with a dashed border.",
      }),
      components ? D.fig("c5-components", components, { caption: { ar: "مخطط المكونات", en: "Component diagram" } }) : "",
      links.length ? k.table({
        caption: { ar: "الاتصالات بين المكونات", en: "Connections between components" }, id: "c5-links", widths: ["30%", "30%", "40%"],
        head: [{ ar: "من", en: "From" }, { ar: "إلى", en: "To" }, { ar: "البروتوكول", en: "Protocol" }],
        rows: links.map(([a, b, proto]) => [t(T(comps.find((c) => c.id === a) ?? { ar: a, en: a })), t(T(comps.find((c) => c.id === b) ?? { ar: b, en: b })), proto ? `<span class="ltrcell">${k.esc(proto)}</span>` : "—"]),
      }) : "",
      k.sub({ ar: "مخطط النشر", en: "Deployment diagram" }),
      k.p({
        ar: `يبين مخطط النشر (Deployment diagram) العُقد المادية أو السحابية التي تعمل عليها المكونات${hasEnv ? " في بيئة الإنتاج" : ""}.${hosting || hasEnv ? "" : " ولا يسجل نموذج المشروع بعدُ الاستضافة أو البيئات، لذا يجمع الشكل مكونات جانب الخادم دون تحديد الجهاز الذي يعمل عليه كل منها."}${envBuilt.length > 1 ? ` ويمر النظام عبر ${arN(envBuilt.length, "بيئة", "بيئات", "بيئةً")}: ${join(k, envBuilt.map((e) => T(e)))}.` : ""}${envPlanned.length ? ` ${plan(`${envPlanned.length > 1 ? "وبيئات مخطط لها" : "وبيئة مخطط لها"} لم تُبنَ بعد: ${join(k, envPlanned.map((e) => T(e)))}.`)}` : ""}`,
        en: `The deployment diagram shows the physical or cloud nodes the components run on${hasEnv ? " in production" : ""}.${hosting || hasEnv ? "" : " The project model records no hosting or environments yet, so the figure groups the server-side components without stating which machine each one runs on."}${envBuilt.length > 1 ? ` The system moves through ${envBuilt.length} environments: ${join(k, envBuilt.map((e) => T(e)))}.` : ""}${envPlanned.length ? ` ${plan(`Planned, not built yet: ${join(k, envPlanned.map((e) => T(e)))}.`)}` : ""}`,
      }),
      deployment ? D.fig("c5-deployment", deployment, { caption: hasEnv ? { ar: "مخطط النشر في بيئة الإنتاج", en: "Deployment diagram — production" } : { ar: "مخطط النشر", en: "Deployment diagram" } }) : ""] : [k.tbd({ ar: "مكونات النظام واتصالاتها (PROJECT.architecture.components و links) لرسم مخططي المكونات والنشر", en: "System components and their links (PROJECT.architecture.components, links) for the component and deployment diagrams" })]),
      (P.stack ?? []).length ? k.table({
        caption: { ar: "المكدس التقني حسب الطبقة", en: "Technology stack by layer" }, id: "c5-stack", widths: ["22%", "30%", "48%"],
        head: [{ ar: "الطبقة", en: "Layer" }, { ar: "التقنية", en: "Technology" }, { ar: "سبب الاختيار", en: "Reason" }],
        rows: P.stack.map((s) => [t(s.layer), `<span class="ltrcell">${k.esc(t(s.tech))}</span>`, t(s.why)]),
      }) : "",

      k.section({ ar: "التصميم الهيكلي", en: "Structured design" }),
      k.p({
        ar: "يمثّل مخطط الهيكل (Structure chart) تفكيك النظام هرميًا إلى وحدات، وتحت كل وحدة المتطلبات التي تنفذها؛ وهو أساس توزيع العمل وتحديد واجهات الوحدات.",
        en: "The structure chart decomposes the system hierarchically into modules, with the requirements each module implements below it; it is the basis for dividing the work and fixing module interfaces.",
      }),
      ...structureCharts.map((svg, i) => D.fig(`c5-structure-chart${i ? `-${i + 1}` : ""}`, svg, { caption: structureCharts.length > 1 ? { ar: `مخطط الهيكل (${i + 1} من ${structureCharts.length})`, en: `Structure chart (${i + 1} of ${structureCharts.length})` } : { ar: "مخطط الهيكل", en: "Structure chart" } })),
      k.sub({ ar: "تحليل التماسك والاقتران", en: "Cohesion and coupling analysis" }),
      k.p({
        ar: "التماسك (Cohesion) مقياس لترابط عناصر الوحدة الواحدة، والاقتران (Coupling) مقياس لاعتماد الوحدات بعضها على بعض. والهدف تماسك وظيفي واقتران بالبيانات؛ ويرتب الجدولان التاليان الأنواع من الأفضل إلى الأسوأ مع ما يطبقه التصميم.",
        en: "Cohesion measures how closely the elements of one module belong together; coupling measures how much modules depend on each other. The goal is functional cohesion and data coupling; the two tables rank the types from best to worst and state what the design applies.",
      }),
      k.table({
        caption: { ar: "أنواع التماسك (من الأفضل إلى الأسوأ)", en: "Types of cohesion (best to worst)" }, id: "c5-cohesion", cls: "small", widths: ["22%", "46%", "32%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "المعنى", en: "Meaning" }, { ar: "هدف التصميم", en: "Design target" }],
        rows: COH.map(([en, arn, mean, rank]) => [ar ? `${arn} (${en})` : en, t(mean), rank >= 6 ? { ar: "مستهدف: كل وحدة تخدم وظيفة واحدة", en: "Target: each module serves one function" } : rank >= 4 ? { ar: "مقبول داخل الخدمات المساعدة", en: "Acceptable inside helper services" } : { ar: "يُتجنب", en: "To avoid" }].map((c) => (typeof c === "object" ? t(c) : c))),
      }),
      k.table({
        caption: { ar: "أنواع الاقتران (من الأفضل إلى الأسوأ)", en: "Types of coupling (best to worst)" }, id: "c5-coupling", cls: "small", widths: ["22%", "46%", "32%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "المعنى", en: "Meaning" }, { ar: "هدف التصميم", en: "Design target" }],
        rows: COU.map(([en, arn, mean, rank]) => [ar ? `${arn} (${en})` : en, t(mean), t(rank <= 2 ? { ar: "مستهدف: تتبادل الوحدات بيانات عبر الواجهة البرمجية", en: "Target: modules exchange data through the API" } : rank === 4 ? { ar: "يُحصر في طبقة التكامل", en: "To confine to the integration layer" } : { ar: "يُتجنب", en: "To avoid" })]),
      }),

      k.section({ ar: "التصميم الكائني", en: "Object-oriented design" }),
      k.p({
        ar: `تُشتق أصناف المجال (Domain classes) من الكيانات الدائمة في نموذج البيانات: ${arN(entityTables.length, "صنف", "أصناف", "صنفًا")} تقابل جداول ${chap(k, "06-data-design", { ar: "تصميم البيانات", en: "the data design" })}. وتُعرض الخصائص بأنواعها المجالية، ويحل الارتباط محل المفاتيح الأجنبية، وتُعرَّف العمليات في واجهات الخدمات ونقاط الواجهة البرمجية.`,
        en: `The domain classes are derived from the persistent entities of the data model: ${entityTables.length} classes matching the tables of ${chap(k, "06-data-design", "the data design")}. Attributes are shown with domain types, associations replace foreign keys, and operations are defined by the service interfaces and endpoints.`,
      }),
      ...classFigs.map((c, i) => D.fig(`c5-class-${i + 1}`, c.svg, {
        caption: classFigs.length > 1 ? { ar: `مخطط الأصناف (${i + 1} من ${classFigs.length})`, en: `Class diagram (${i + 1} of ${classFigs.length})` } : { ar: "مخطط الأصناف", en: "Class diagram" },
        note: anyOpt ? { ar: "الرمز # معرّف، والرمز - خاصية خاصة؛ تُقرأ التعددية «* .. 1» بأن كائنات كثيرة ترتبط بكائن واحد، و«* .. 0..1» بأن الارتباط اختياري.", en: "# identifier, - private attribute; multiplicity “* .. 1” reads many objects related to one, and “* .. 0..1” an optional link." }
          : { ar: "الرمز # معرّف، والرمز - خاصية خاصة؛ تُقرأ التعددية «* .. 1» بأن كائنات كثيرة ترتبط بكائن واحد.", en: "# identifier, - private attribute; multiplicity “* .. 1” reads many objects related to one." },
      })),
      k.sub({ ar: "مخططات التتابع", en: "Sequence diagrams" }),
      k.p({
        ar: "يبين مخطط التتابع (Sequence diagram) الرسائل المتبادلة بين الكائنات عبر الزمن: خطوط الحياة رأسية، والطلبات أسهم متصلة، والردود أسهم متقطعة. وتغطي المخططات التالية حالات الاستخدام الرئيسية بنقاط الواجهة البرمجية الفعلية.",
        en: "A sequence diagram shows the messages exchanged between objects over time: lifelines are vertical, requests are solid arrows and replies dashed. The diagrams below cover the main use cases with their actual endpoints.",
      }),
      ...seqUCs.map((s, i) => D.fig(`c5-seq-${i + 1}`, seqOf(s), { caption: { ar: `مخطط تتابع: ${t(T(s.u))} (${s.u.id})`, en: `Sequence diagram — ${s.u.en} (${s.u.id})` } })),
      P.features?.payments ? D.fig("c5-seq-payment", D.seq({
        parts: [{ id: "c", title: client ? T(client) : "Client", color: "sky" }, { id: "s", title: server ? T(server) : "Server", color: "brand" }, { id: "p", title: { ar: "مزوّد الدفع", en: "Payment provider" }, color: "lav" }, { id: "d", title: db ? T(db) : "Database", color: "sand" }],
        msgs: [
          { from: "c", to: "s", text: { ar: "طلب الدفع (الطلب فقط، بلا مبلغ)", en: "checkout (order id only, no amount)" } },
          { from: "s", to: "d", text: { ar: "حساب الإجمالي من الأسعار المحفوظة", en: "compute total from stored prices" } },
          { from: "s", to: "p", text: { ar: "إنشاء عملية دفع بمفتاح عدم التكرار", en: "create payment (idempotency key)" } },
          { from: "p", to: "c", text: { ar: "صفحة الدفع الآمنة", en: "hosted payment page" }, ret: true },
          { from: "p", to: "s", text: { ar: "إشعار موقّع (Webhook)", en: "signed webhook" } },
          { from: "s", to: "s", text: { ar: "التحقق من التوقيع والمبلغ", en: "verify signature + amount" } },
          { from: "s", to: "d", text: { ar: "تحديث حالة الطلب مرة واحدة", en: "mark order paid (once)" } },
        ], step: 28,
      }), { caption: { ar: "مخطط تتابع الدفع الإلكتروني", en: "Sequence diagram — online payment" } }) : "",
      k.sub({ ar: "أنواع مخططات UML والعلاقات بين الأصناف", en: "UML diagram types and class relationships" }),
      k.p({
        ar: "تضم لغة النمذجة الموحدة (UML) أربعة عشر نوعًا من المخططات: سبعة هيكلية تصف ما يتكون منه النظام، وسبعة سلوكية تصف ما يفعله. ويبين الجدول أين تستخدم الوثيقة كل نوع.",
        en: "The Unified Modeling Language (UML) has fourteen diagram types: seven structural ones describe what the system is made of and seven behavioural ones describe what it does. The table shows where this document uses each type.",
      }),
      k.table({
        caption: { ar: "أنواع مخططات UML واستخدامها في الوثيقة", en: "UML diagram types and their use in this document" }, id: "c5-uml-types", cls: "small", widths: ["40%", "28%", "32%"],
        head: [{ ar: "المخطط", en: "Diagram" }, { ar: "الفئة", en: "Category" }, { ar: "موضعه في الوثيقة", en: "Where used" }],
        rows: UML.map((u) => [ar ? `مخطط ${u.ar} (${u.en})` : `${u.en} diagram`, t(u.kind === "s" ? { ar: "هيكلي", en: "Structural" } : { ar: "سلوكي", en: "Behavioural" }), u.where || "—"]),
      }),
      D.fig("c5-relations", relFig, { caption: { ar: "رموز العلاقات بين الأصناف", en: "Notation of class relationships" } }),
      k.table({
        caption: { ar: "العلاقات بين الأصناف", en: "Class relationships" }, id: "c5-relations-table", cls: "small", widths: ["20%", "42%", "38%"],
        head: [{ ar: "العلاقة", en: "Relationship" }, { ar: "المعنى", en: "Meaning" }, { ar: "مثال", en: "Example" }],
        rows: [
          [{ ar: "ارتباط", en: "Association" }, { ar: "صلة بنيوية بين صنفين مع تعددية", en: "A structural link between two classes, with multiplicity" }, { ar: `في هذا النظام ${L(relEx)}`, en: `In this system ${relEx}` }],
          [{ ar: "تجميع", en: "Aggregation" }, { ar: "كل وجزء، ويعيش الجزء مستقلًا عن الكل", en: "Whole–part; the part can live without the whole" }, { ar: "الفريق ولاعبوه", en: "A team and its players" }],
          [{ ar: "تركيب", en: "Composition" }, { ar: "كل وجزء، ويفنى الجزء بفناء الكل", en: "Whole–part; the part dies with the whole" }, { ar: "الطلب وبنوده", en: "An order and its lines" }],
          [{ ar: "وراثة", en: "Inheritance" }, { ar: "الصنف الفرعي حالة خاصة من الأعم", en: "The subclass is a special case of the general one" }, { ar: "الموظف شخص", en: "A staff member is a person" }],
          [{ ar: "اعتماد", en: "Dependency" }, { ar: "يستخدم صنف آخر مؤقتًا، ويتأثر بتغيره", en: "One class uses another briefly and is affected by its change" }, { ar: "التقرير يستخدم الطابعة", en: "A report uses a printer" }],
          [{ ar: "تحقيق", en: "Realisation" }, { ar: "صنف ينفذ واجهة", en: "A class implements an interface" }, { ar: "مرسل البريد ينفذ واجهة الإشعار", en: "A mailer implements the notifier interface" }],
        ].map((r) => r.map((c) => t(c))),
      }),

      P.features?.ai ? k.section({ ar: "تصميم المكوّن الذكي", en: "AI component design" }) : "",
      P.features?.ai ? k.p(plan({
        ar: "التصميم الموصى به: عزل استدعاء النماذج اللغوية في مكوّن واحد على الخادم يحمل المفتاح السري، ويطبق حدود الاستخدام والتكلفة لكل مستخدم، ويبني الطلب من قوالب ثابتة، ويسترجع من بيانات المستخدم نفسه فقط، ويتحقق من صيغة الرد قبل عرضه، ويسجل الاستدعاءات دون بيانات شخصية.",
        en: "Recommended design: isolate calls to language models in one server-side component that holds the secret key, applies per-user usage and cost limits, builds the request from fixed templates, retrieves only from the requesting user's own data, validates the response format before display, and logs calls without personal data.",
      })) : "",
      P.features?.ai ? D.fig("c5-ai", D.flow([
        { icon: "user", title: { ar: "طلب المستخدم", en: "User request" } }, { icon: "shield", title: { ar: "الحدود والصلاحية", en: "Limits + auth" } },
        { icon: "search", title: { ar: "الاسترجاع", en: "Retrieval" }, text: { ar: "بيانات المستخدم فقط", en: "user's own data" } }, { icon: "ai", title: { ar: "النموذج", en: "Model" }, text: { ar: "قالب ثابت", en: "fixed template" } },
        { icon: "check", title: { ar: "التحقق من الرد", en: "Validate output" } },
      ]), { caption: { ar: "مسار الطلب الموصى به في المكوّن الذكي", en: "Recommended request path through the AI component" } }) : "",

      ...(BUILT.length ? [
        k.section({ ar: "الأنماط التصميمية المستخدمة", en: "Design patterns used" }),
        k.p({
          ar: `النمط التصميمي (Design pattern) حل مجرَّب لمشكلة تصميم متكررة. ويلخص الجدول الأنماط التي يستخدمها كود النظام فعلًا (${arN(BUILT.length, "نمط", "أنماط", "نمطًا")}) وموضع كل منها.`,
          en: `A design pattern is a proven solution to a recurring design problem. The table lists the ${BUILT.length === 1 ? "pattern" : "patterns"} the system's code actually uses and where.`,
        }),
        k.table({
          caption: { ar: "الأنماط التصميمية في الكود", en: "Design patterns in the code" }, id: "c5-patterns", cls: "small", widths: ["32%", "68%"],
          head: [{ ar: "النمط", en: "Pattern" }, { ar: "موضعه في الكود", en: "Where in the code" }],
          rows: BUILT.map((p) => [ar ? `نمط ${L(t(p.name))}` : t(p.name), t(p.where ?? "—")]),
        }),
      ] : [
        k.section({ ar: "الأنماط التصميمية الموصى بها", en: "Recommended design patterns" }),
        k.p({
          ar: `النمط التصميمي (Design pattern) حل مجرَّب لمشكلة تصميم متكررة. ولم يُسجَّل في نموذج المشروع نمط يستخدمه الكود صراحة؛ ${plan({ ar: "لذا يوصي الجدول بأنماط تناسب حجم النظام وموضع كل منها، وتُعتمد عند إعادة الهيكلة أو في الإصدار التالي.", en: "" }).ar}`,
          en: `A design pattern is a proven solution to a recurring design problem. The project model records no pattern the code uses explicitly; ${plan({ ar: "", en: "the table therefore recommends patterns that suit the size of the system and where each would apply, to adopt when refactoring or in the next release." }).en}`,
        }),
        k.table({
          caption: { ar: "الأنماط التصميمية الموصى بها", en: "Recommended design patterns" }, id: "c5-patterns", cls: "small", widths: ["22%", "30%", "34%", "14%"],
          head: [{ ar: "النمط", en: "Pattern" }, { ar: "الغرض", en: "Purpose" }, { ar: "موضع التطبيق المقترح", en: "Where it would apply" }, { ar: "الحالة", en: "Status" }],
          rows: RECOMMENDED.map((p) => [plan(ar ? `نمط ${L(p.name)}` : p.name), plan(t(T(p))), plan(t(p.use)), `<span class="pill md">${t({ ar: "موصى به", en: "Recommended" })}</span>`]),
        }),
      ]),

      k.section({ ar: "مراجعات التصميم", en: "Design reviews" }),
      k.p(theory({
        ar: "تُراجَع التصاميم قبل التنفيذ لاكتشاف العيوب حين تكون أرخص في إصلاحها. وتختلف أنواع المراجعة في رسميتها ومن يديرها:",
        en: "A design is reviewed before construction, to find defects while they are cheapest to fix. Review types differ in formality and in who leads them:",
      })),
      k.table({
        caption: { ar: "أنواع مراجعات التصميم", en: "Types of design review" }, id: "c5-reviews", cls: "small", widths: ["22%", "26%", "52%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "يقودها", en: "Led by" }, { ar: "الأسلوب والمخرج", en: "Method and output" }],
        rows: [
          [{ ar: "جولة استعراضية (Walkthrough)", en: "Walkthrough" }, { ar: "مُعِد التصميم", en: "The author" }, { ar: "عرض التصميم على الزملاء وجمع الملاحظات؛ غير رسمية", en: "The author presents the design to peers and collects remarks; informal" }],
          [{ ar: "مراجعة فنية", en: "Technical review" }, { ar: "قائد فني", en: "A technical lead" }, { ar: "تقييم التصميم مقابل المتطلبات والمعايير؛ قرار بالقبول أو التعديل", en: "Assesses the design against requirements and standards; decision to accept or revise" }],
          [{ ar: "تفتيش (Inspection)", en: "Inspection" }, { ar: "مُيسّر مدرَّب", en: "A trained moderator" }, { ar: "قوائم فحص وأدوار محددة وتسجيل العيوب وقياسها؛ الأكثر رسمية", en: "Checklists, defined roles, logged and measured defects; the most formal" }],
        ].map((r) => r.map((c) => t(c))),
      }),
      k.checklist([
        { ar: "كل متطلب وظيفي له عنصر تصميم واحد على الأقل (وحدة، صنف، نقطة واجهة)", en: "Every functional requirement has at least one design element (module, class, endpoint)" },
        SCREENS.length ? { ar: "لا تعتمد طبقة العرض على قاعدة البيانات مباشرة", en: "The presentation layer never depends on the database directly" } : { ar: "لا يصل أي عميل إلى قاعدة البيانات إلا عبر الواجهة البرمجية", en: "No client reaches the database except through the API" },
        { ar: "كل نقطة واجهة برمجية لها مستوى صلاحية محدد", en: "Every endpoint has a defined authorisation level" },
        { ar: "الأسرار والمفاتيح على الخادم فقط", en: "Secrets and keys live on the server only" },
        { ar: "كل استدعاء لنظام خارجي له مهلة وإعادة محاولة ومعالجة إخفاق", en: "Every external call has a timeout, retries and failure handling" },
        { ar: "التصميم يحقق المتطلبات غير الوظيفية المقيسة (الأداء والإتاحة والأمن)", en: "The design meets the measured non-functional requirements (performance, availability, security)" },
      ], { caption: { ar: "قائمة فحص مراجعة التصميم", en: "Design review checklist" } }),

      k.section({ ar: "سجل القرارات المعمارية", en: "Architecture decision log" }),
      k.p({
        ar: "يحفظ سجل القرارات المعمارية (ADR) كل قرار مؤثر مع سببه، حتى يعرف من يأتي لاحقًا لماذا بُني النظام هكذا قبل أن يغيّره.",
        en: "The architecture decision record (ADR) keeps every significant decision with its reason, so that whoever comes later knows why the system was built this way before changing it.",
      }),
      k.table({
        caption: { ar: "سجل القرارات المعمارية", en: "Architecture decision log" }, id: "c5-adr", cls: "small", widths: ["12%", "34%", "40%", "14%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "القرار", en: "Decision" }, { ar: "السبب", en: "Reason" }, { ar: "الحالة", en: "Status" }],
        // the decisions are read from the system as built, so their status is "in use", not an approval nobody recorded
        rows: ADR.map((d) => [L(d.id), ar ? d.ar.replace(/^([A-Za-z])/, "اعتماد $1") : d.en, d.why ? t(d.why) : t({ ar: "يُستكمل من المبررات أعلاه", en: "See the style rationale above" }), t({ ar: "مطبَّق", en: "In use" })]),
      }),
    ];
    return out;
  },
};
