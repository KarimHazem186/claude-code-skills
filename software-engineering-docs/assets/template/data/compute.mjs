// node data/compute.mjs — derives every number the document prints from the project model and writes numbers.json.
// Nothing here is project-specific: sizes come from TABLES / EXTERNAL / API, the schedule from ACTIVITIES / DEPS,
// the rest from ASSUMPTIONS (each with its basis). Run again after any change to the model (make.mjs does).
import { writeFileSync } from "node:fs";
import { ACTIVITIES, API, ASSUMPTIONS as AS, DEPS, EXTERNAL, FILES, FR, NFR, TABLES, TESTS, UC } from "./model.mjs";

const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;
const out = { generated: new Date().toISOString().slice(0, 10), warnings: [] };
const warn = (s) => { out.warnings.push(s); console.warn("! " + s); };

// ---------------------------------------------------------------- Counts used in the text
out.counts = {
  fr: FR.length, nfr: NFR.length, uc: UC.length, api: API.length, tables: Object.keys(TABLES).length, tests: TESTS.length,
  frByPri: Object.fromEntries(["M", "S", "C", "W"].map((p) => [p, FR.filter((f) => f.pri === p).length])),
  columns: Object.values(TABLES).reduce((s, t) => s + t.cols.length, 0),
  fks: Object.values(TABLES).reduce((s, t) => s + t.cols.filter((c) => /^FK /.test(c[2] ?? "")).length, 0),
};

// ---------------------------------------------------------------- Function points (IFPUG 4.3)
const W = { EI: { L: 3, A: 4, H: 6 }, EO: { L: 4, A: 5, H: 7 }, EQ: { L: 3, A: 4, H: 6 }, ILF: { L: 7, A: 10, H: 15 }, EIF: { L: 5, A: 7, H: 10 } };
const fileCx = (ret, det) => { const c = det <= 19 ? 0 : det <= 50 ? 1 : 2; const r = ret <= 1 ? 0 : ret <= 5 ? 1 : 2; return [["L", "L", "A"], ["L", "A", "H"], ["A", "H", "H"]][r][c]; };
const groups = FILES ?? Object.entries(TABLES).filter(([, t]) => !t.assoc).map(([id, t]) => ({ ar: t.ar, en: t.en, tables: [id] }));
const ILF = groups.map((g) => {
  const ret = g.tables.length, det = g.tables.reduce((s, id) => s + (TABLES[id]?.cols.length ?? 0), 0);
  g.tables.forEach((id) => { if (!TABLES[id]) warn(`FILES names unknown table ${id}`); });
  const cx = fileCx(ret, det); return { ar: g.ar, en: g.en, tables: g.tables, ret, det, cx, w: W.ILF[cx] };
});
const EIF = (EXTERNAL ?? []).map((e) => { const cx = fileCx(e.ret ?? 1, e.det ?? 5); return { ar: e.ar, en: e.en, ret: e.ret ?? 1, det: e.det ?? 5, cx, w: W.EIF[cx] }; });
const txType = (a) => (a.kind === "output" ? "EO" : a.kind === "query" ? "EQ" : a.kind === "input" ? "EI" : a.method === "GET" ? "EQ" : "EI");
const TX = API.filter((a) => a.fp !== false).map((a) => { const type = txType(a), cx = a.cx ?? "A"; return { ar: a.ar, en: a.en, ep: `${a.method} ${a.path}`, type, cx, w: W[type][cx] }; });
const summary = ["EI", "EO", "EQ", "ILF", "EIF"].map((type) => {
  const rows = type === "ILF" ? ILF : type === "EIF" ? EIF : TX.filter((x) => x.type === type);
  const by = { L: 0, A: 0, H: 0 }; rows.forEach((x) => { by[x.cx] += 1; });
  return { type, ...by, total: by.L * W[type].L + by.A * W[type].A + by.H * W[type].H };
});
const UFP = summary.reduce((s, x) => s + x.total, 0);
const GSC_NAMES = [["Data communications", "اتصالات البيانات"], ["Distributed data processing", "المعالجة الموزعة"], ["Performance", "الأداء"],
  ["Heavily used configuration", "بيئة تشغيل كثيفة الاستخدام"], ["Transaction rate", "معدل المعاملات"], ["Online data entry", "إدخال البيانات المباشر"],
  ["End-user efficiency", "كفاءة المستخدم النهائي"], ["Online update", "التحديث المباشر"], ["Complex processing", "المعالجة المعقدة"],
  ["Reusability", "قابلية إعادة الاستخدام"], ["Installation ease", "سهولة التثبيت"], ["Operational ease", "سهولة التشغيل"],
  ["Multiple sites", "تعدد المواقع"], ["Facilitate change", "تسهيل التغيير"]];
const gv = AS.gsc?.v ?? Array(14).fill(3);
if (gv.length !== 14) warn(`ASSUMPTIONS.gsc needs 14 ratings (has ${gv.length})`);
const GSC = GSC_NAMES.map(([en, ar], i) => ({ en, ar, f: gv[i] ?? 0 }));
const sumF = GSC.reduce((s, g) => s + g.f, 0);
const VAF = r2(0.65 + 0.01 * sumF);
const FP = r1(UFP * VAF);
// Size in lines of code needs a LOC/FP ratio; without one (an SRS or SDD needs no estimate) LOC, KLOC and COCOMO stay null.
const LPF = AS.locPerFp?.v ?? null;
const LOC = LPF ? Math.round(FP * LPF) : null, KLOC = LOC ? r2(LOC / 1000) : null;
out.fp = { weights: W, ilf: ILF, eif: EIF, tx: TX, summary, UFP, gsc: GSC, gscAssumed: !AS.gsc, sumF, VAF, FP, locPerFp: LPF, LOC, KLOC,
  counts: Object.fromEntries(["EI", "EO", "EQ"].map((t) => [t, TX.filter((x) => x.type === t).length]).concat([["ILF", ILF.length], ["EIF", EIF.length]])) };

// ---------------------------------------------------------------- COCOMO 81 (basic, intermediate, reuse)
const mode = AS.cocomoMode ?? "organic";
out.cocomo = null;
if (KLOC) {
const MODES = { organic: [2.4, 1.05, 2.5, 0.38, 3.2], semidetached: [3.0, 1.12, 2.5, 0.35, 3.0], embedded: [3.6, 1.20, 2.5, 0.32, 2.8] };
const basic = Object.fromEntries(Object.entries(MODES).map(([m, [a, b, c, d]]) => {
  const E = a * KLOC ** b, T = c * E ** d; return [m, { a, b, c, d, E: r1(E), T: r1(T), staff: r1(E / T), P: Math.round(LOC / E) }];
}));
// Effort multipliers, COCOMO 81 (Boehm 1981, table 8). Ratings: VL L N H VH XH.
const EM = {
  RELY: ["Required reliability", "الاعتمادية المطلوبة", { VL: 0.75, L: 0.88, N: 1, H: 1.15, VH: 1.40 }],
  DATA: ["Database size", "حجم قاعدة البيانات", { L: 0.94, N: 1, H: 1.08, VH: 1.16 }],
  CPLX: ["Product complexity", "تعقيد المنتج", { VL: 0.70, L: 0.85, N: 1, H: 1.15, VH: 1.30, XH: 1.65 }],
  TIME: ["Execution-time constraint", "قيود زمن التنفيذ", { N: 1, H: 1.11, VH: 1.30, XH: 1.66 }],
  STOR: ["Main-storage constraint", "قيود الذاكرة", { N: 1, H: 1.06, VH: 1.21, XH: 1.56 }],
  VIRT: ["Platform volatility", "تقلب المنصة", { L: 0.87, N: 1, H: 1.15, VH: 1.30 }],
  TURN: ["Turnaround time", "زمن الاستجابة للتطوير", { L: 0.87, N: 1, H: 1.07, VH: 1.15 }],
  ACAP: ["Analyst capability", "كفاءة المحللين", { VL: 1.46, L: 1.19, N: 1, H: 0.86, VH: 0.71 }],
  AEXP: ["Application experience", "خبرة مجال التطبيق", { VL: 1.29, L: 1.13, N: 1, H: 0.91, VH: 0.82 }],
  PCAP: ["Programmer capability", "كفاءة المبرمجين", { VL: 1.42, L: 1.17, N: 1, H: 0.86, VH: 0.70 }],
  VEXP: ["Platform experience", "خبرة المنصة", { VL: 1.21, L: 1.10, N: 1, H: 0.90 }],
  LEXP: ["Language experience", "خبرة لغة البرمجة", { VL: 1.14, L: 1.07, N: 1, H: 0.95 }],
  MODP: ["Modern practices", "الممارسات الحديثة", { VL: 1.24, L: 1.10, N: 1, H: 0.91, VH: 0.82 }],
  TOOL: ["Software tools", "أدوات البرمجيات", { VL: 1.24, L: 1.10, N: 1, H: 0.91, VH: 0.83 }],
  SCED: ["Schedule constraint", "قيود الجدول", { VL: 1.23, L: 1.08, N: 1, H: 1.04, VH: 1.10 }],
};
const DRIVERS = Object.entries(EM).map(([id, [en, ar, tab]]) => {
  const rating = AS.drivers?.[id] ?? "N"; let m = tab[rating];
  if (m === undefined) { warn(`driver ${id}: rating ${rating} does not exist (allowed: ${Object.keys(tab).join(" ")}); N used`); m = 1; }
  return { id, en, ar, rating, m };
});
const EAF = r2(DRIVERS.reduce((s, d) => s * d.m, 1));
const [, bM, cM, dM, aI] = MODES[mode];
const Enom = aI * KLOC ** bM, Eint = Enom * EAF, Tint = cM * Eint ** dM;
out.cocomo = { modes: MODES, mode, basic, drivers: DRIVERS, EAF,
  intermediate: { a: aI, b: bM, Enom: r1(Enom), E: r1(Eint), T: r1(Tint), staff: r1(Eint / Tint), P: Math.round(LOC / Eint) },
  costPerPM: AS.costPerPM?.v ?? null, currency: AS.costPerPM?.currency ?? "USD",
  cost: AS.costPerPM?.v ? { basic: Math.round(basic[mode].E * AS.costPerPM.v), intermediate: Math.round(Eint * AS.costPerPM.v) } : null };
if (AS.reuse) { // COCOMO adaptation: AAF = 0.4 DM + 0.3 CM + 0.3 IM
  const R = AS.reuse; const AAF = 0.4 * R.DM + 0.3 * R.CM + 0.3 * R.IM; const EK = KLOC * (R.newShare + R.adaptedShare * AAF);
  const [a, b, c, d] = MODES[mode]; const E = a * EK ** b, T = c * E ** d;
  out.cocomo.reuse = { ...R, AAF: r2(AAF), EKLOC: r2(EK), E: r1(E), T: r1(T), staff: r1(E / T) };
}

} // end COCOMO

// The plan (CPM, PERT, staffing, EV) needs ACTIVITIES and a start date; an SRS or SDD may have neither: all stay null.
out.cpm = null; out.pert = null; out.staffing = null; out.ev = null;
if (ACTIVITIES.length && !AS.projectStart) warn("ACTIVITIES given but ASSUMPTIONS.projectStart is missing: the schedule is skipped");
if (ACTIVITIES.length && AS.projectStart) {
// ---------------------------------------------------------------- Calendar: activity dates from the network
// A DEPS entry lists predecessors. Each is an id ("B" = finish-to-start), or "B:SS+5" / { id: "B", type: "SS", lag: 5 }
// for start-to-start, finish-to-finish or start-to-finish links with a lag (negative = lead) in the schedule's day unit.
const ids = ACTIVITIES.map((a) => a.id), dur = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a.d]));
const parseLink = (x) => {
  if (typeof x === "object" && x) return { id: x.id, type: (x.type ?? "FS").toUpperCase(), lag: Number(x.lag ?? 0) };
  const m = /^([^:+\-\s]+)(?::(FS|SS|FF|SF))?([+-]\d+(?:\.\d+)?)?$/i.exec(String(x).trim());
  if (!m) { warn(`DEPS: cannot read link "${x}" (use "B", "B:SS+5" or { id, type, lag })`); return null; }
  return { id: m[1], type: (m[2] ?? "FS").toUpperCase(), lag: Number(m[3] ?? 0) };
};
const links = Object.fromEntries(ids.map((i) => [i, (DEPS[i] ?? []).map(parseLink).filter(Boolean)]));
ids.forEach((i) => { if (!DEPS[i]) warn(`DEPS has no entry for activity ${i} (treated as no predecessors)`); links[i].forEach((l) => { if (!(l.id in dur)) warn(`activity ${i}: unknown predecessor ${l.id}`); if (!["FS", "SS", "FF", "SF"].includes(l.type)) warn(`activity ${i}: unknown link type ${l.type}`); }); });
Object.values(links).forEach((ls) => ls.splice(0, ls.length, ...ls.filter((l) => l.id in dur)));
const pred = Object.fromEntries(ids.map((i) => [i, links[i].map((l) => l.id)]));
const succ = Object.fromEntries(ids.map((i) => [i, ids.filter((j) => pred[j].includes(i))]));
const linkLabel = (l) => (l.type === "FS" && !l.lag ? l.id : `${l.id} ${l.type}${l.lag ? (l.lag > 0 ? "+" : "") + l.lag : ""}`);
const off = new Set(AS.calendarDays ? [] : AS.weekend ?? [5, 6]);
const start0 = new Date(`${AS.projectStart}T00:00:00Z`);
const dateAt = (n) => { // the date of working day n (0 = first day)
  const d = new Date(start0); while (off.has(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  for (let k = 0; k < n;) { d.setUTCDate(d.getUTCDate() + 1); if (!off.has(d.getUTCDay())) k++; }
  return d.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------- CPM: forward and backward pass, floats, every critical path
const order = []; { const seen = new Set(); const visit = (i, path = []) => { if (seen.has(i)) return; if (path.includes(i)) throw new Error(`dependency cycle: ${[...path, i].join(" → ")}`); pred[i].forEach((p) => visit(p, [...path, i])); seen.add(i); order.push(i); }; ids.forEach((i) => visit(i)); }
// earliest start of i allowed by link l, given the predecessor's start s and finish f
const esFrom = (l, s, f, d) => ({ FS: f + l.lag, SS: s + l.lag, FF: f + l.lag - d, SF: s + l.lag - d })[l.type];
// latest finish of p allowed by link l to a successor with start s and finish f
const lfFrom = (l, s, f, d) => ({ FS: s - l.lag, SS: s - l.lag + d, FF: f - l.lag, SF: f - l.lag + d })[l.type];
const forward = (D) => { const S = {}, F = {}; for (const i of order) { S[i] = Math.max(0, ...links[i].map((l) => esFrom(l, S[l.id], F[l.id], D[i]))); F[i] = S[i] + D[i]; } return [S, F]; };
const [ES, EF] = forward(dur);
const projDur = Math.max(...ids.map((i) => EF[i]));
const LS = {}, LFn = {};
for (const i of [...order].reverse()) {
  LFn[i] = Math.min(projDur, ...succ[i].map((s) => lfFrom(links[s].find((l) => l.id === i), LS[s], LFn[s], dur[i])));
  LS[i] = LFn[i] - dur[i];
}
const slack = (p, s) => { const l = links[s].find((x) => x.id === p); return esFrom(l, ES[p], EF[p], dur[s]) === undefined ? 0 : ES[s] - esFrom(l, ES[p], EF[p], dur[s]); };
const cpm = ids.map((i) => {
  const TF = LS[i] - ES[i];
  const FF = succ[i].length ? Math.min(...succ[i].map((s) => slack(i, s))) : projDur - EF[i];
  const boundF = succ[i].length ? Math.min(...succ[i].map((s) => lfFrom(links[s].find((l) => l.id === i), ES[s], EF[s], dur[i]))) : projDur;
  const boundS = Math.max(0, ...links[i].map((l) => esFrom(l, LS[l.id], LFn[l.id], dur[i])));
  const IF = Math.max(0, boundF - boundS - dur[i]);
  return { id: i, d: dur[i], pred: pred[i], links: links[i].map(linkLabel), ES: ES[i], EF: EF[i], LS: LS[i], LF: LFn[i], TF, FF, IF, critical: TF === 0, start: dateAt(ES[i]), end: dateAt(Math.max(ES[i], EF[i] - 1)) };
});
// every chain of critical activities joined by driving links (zero slack), from a start to a finish
const isCrit = (i) => LS[i] === ES[i];
const drives = (p, s) => isCrit(p) && isCrit(s) && slack(p, s) === 0;
const criticalPaths = []; {
  const walk = (i, path) => { const next = succ[i].filter((s) => drives(i, s)); if (!next.length) { if (EF[i] === projDur || LFn[i] === projDur) criticalPaths.push([...path, i]); return; } if (criticalPaths.length < 12) next.forEach((s) => walk(s, [...path, i])); };
  ids.filter((i) => isCrit(i) && !pred[i].some((p) => drives(p, i))).forEach((i) => walk(i, []));
}
const critical = criticalPaths[0] ?? [];
out.cpm = { rows: cpm, duration: projDur, critical, criticalPaths, criticalIds: ids.filter(isCrit), hasLinkTypes: Object.values(links).flat().some((l) => l.type !== "FS" || l.lag), sumDurations: ids.reduce((s, i) => s + dur[i], 0), start: dateAt(0), end: dateAt(projDur - 1), unit: AS.calendarDays ? "calendar" : "working" };

// ---------------------------------------------------------------- PERT: three-point estimates, probability of finishing by T
const assumed3 = [];
const pertRows = ids.map((i) => {
  const a = ACTIVITIES.find((x) => x.id === i); const tm = a.d;
  const to = a.o ?? Math.max(1, Math.round(tm * 0.75)), tp = a.p ?? Math.ceil(tm * 1.5);
  if (a.o === undefined || a.p === undefined) assumed3.push(i);
  const te = (to + 4 * tm + tp) / 6, v = ((tp - to) / 6) ** 2;
  return { id: i, to, tm, tp, te: r2(te), var: r2(v), sd: r2(Math.sqrt(v)) };
});
const teOf = Object.fromEntries(pertRows.map((r) => [r.id, (r.to + 4 * r.tm + r.tp) / 6]));
const [TE, TEF] = forward(teOf);
const pertDur = Math.max(...ids.map((i) => TEF[i]));
// PERT path: walk back from the last finish along the predecessor link that sets each start
const pcp = []; { let cur = ids.reduce((a, b) => (TEF[b] > TEF[a] ? b : a)); while (cur) { pcp.unshift(cur); const l = links[cur].find((x) => Math.abs(esFrom(x, TE[x.id], TEF[x.id], teOf[cur]) - TE[cur]) < 1e-9 && TE[cur] > 0); cur = l ? l.id : null; } }
const pVar = pcp.reduce((s, i) => s + pertRows.find((x) => x.id === i).var, 0), sigma = Math.sqrt(pVar);
const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const targets = [...new Set([projDur, Math.round(pertDur), Math.round(pertDur * 1.1), Math.round(pertDur * 1.2)])].map((T) => ({ T, z: sigma ? r2((T - pertDur) / sigma) : 0, p: sigma ? r2(Phi((T - pertDur) / sigma) * 100) : 100 }));
out.pert = { rows: pertRows, assumedThreePoint: assumed3, duration: r1(pertDur), critical: pcp, variance: r2(pVar), sigma: r2(sigma), targets };

// ---------------------------------------------------------------- Actual staffing vs estimate
const T_months = r1(projDur / (AS.calendarDays ? 30.44 : 21.7));
if (AS.team) out.staffing = { team: AS.team.size, availability: AS.team.availability, months: T_months,
  calendarPM: r1(AS.team.size * T_months), effectivePM: r1(AS.team.size * T_months * AS.team.availability) };

// ---------------------------------------------------------------- Earned value at the status day
if (AS.ev) {
  const { bac: BAC, statusDay, pct = {}, acFactor = 1 } = AS.ev; const total = out.cpm.sumDurations;
  const budget = (i) => (BAC * dur[i]) / total;
  const planned = (i) => Math.min(1, Math.max(0, (statusDay - ES[i]) / Math.max(1, dur[i])));
  const PV = ids.reduce((s, i) => s + budget(i) * planned(i), 0), EV = ids.reduce((s, i) => s + budget(i) * (pct[i] ?? 0), 0), AC = EV * acFactor;
  const CPI = AC ? EV / AC : 1, SPI = PV ? EV / PV : 1;
  out.ev = { BAC, statusDay, statusDate: dateAt(statusDay), pct, PV: Math.round(PV), EV: Math.round(EV), AC: Math.round(AC), SV: Math.round(EV - PV), CV: Math.round(EV - AC),
    SPI: r2(SPI), CPI: r2(CPI), EAC: Math.round(BAC / CPI), ETC: Math.round(BAC / CPI - AC), VAC: Math.round(BAC - BAC / CPI), TCPI: r2((BAC - EV) / (BAC - AC)) };
}

} // end plan

// ---------------------------------------------------------------- Code metrics on the sample function: V(G) and Halstead
const CS = AS.codeSample;
if (CS?.code) {
  const code = CS.code.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const noStr = code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  const decisions = (noStr.match(/\b(if|elif|while|for|case|catch)\b|\?(?![.?])/g) ?? []).length; // one per decision statement
  const ops = (noStr.match(/&&|\|\||\band\b|\bor\b/g) ?? []).length;                           // each extra simple condition
  const vg = { decisions, compound: ops, P: decisions + ops, VGp: decisions + ops + 1, VGd: decisions + 1 };
  if (CS.cfg) {
    const { nodes, edges } = CS.cfg; vg.N = nodes.length; vg.E = edges.length; vg.VG = edges.length - nodes.length + 2; vg.nodes = nodes; vg.edges = edges;
    edges.forEach(([a, b]) => { if (!nodes.includes(a) || !nodes.includes(b)) warn(`codeSample.cfg edge ${a}→${b} uses an unknown node`); });
    const dNodes = nodes.filter((n) => edges.filter(([a]) => a === n).length > 1).length; vg.decisionNodes = dNodes;
    if (vg.VG !== dNodes + 1) warn(`codeSample.cfg: E − N + 2 = ${vg.VG} but decision nodes + 1 = ${dNodes + 1}; check the graph`);
    if (vg.VG !== vg.VGd) warn(`codeSample: flow graph gives V(G) = ${vg.VG}, the code has ${decisions} decision statements (V = ${vg.VGd}); check the graph`);
  }
  out.vg = { name: CS.name, file: CS.file, ...vg };
  const KW = new Set(["function", "if", "else", "elif", "return", "const", "let", "var", "throw", "new", "for", "while", "do", "switch", "case", "break", "continue", "try", "catch", "finally", "def", "in", "of", "await", "async", "public", "private", "protected", "static", "void", "and", "or", "not", "is", "yield", "typeof", "instanceof"]);
  const tokens = code.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|===|!==|==|!=|=>|&&|\|\||\?\?|\?\.|<=|>=|\+\+|--|[-+*/%]=|[<>=!+\-*/%.,;:?(){}\[\]]/g) ?? [];
  const opL = [], opd = [];
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (tk === ")" || tk === "}" || tk === "]") continue; // a bracket pair counts once, at its opening
    if (KW.has(tk) || /^(===|!==|==|!=|=>|&&|\|\||\?\?|\?\.|<=|>=|\+\+|--|[-+*/%]=|[<>=!+\-*/%.,;:?({\[])$/.test(tk)) opL.push(tk === "(" ? "()" : tk === "{" ? "{}" : tk === "[" ? "[]" : tk);
    else if (tokens[i + 1] === "(" && !["function", "def"].includes(tokens[i - 1])) opL.push(`${tk}()`); // a call is an operator
    else opd.push(tk);
  }
  const n1 = new Set(opL).size, n2 = new Set(opd).size, N1 = opL.length, N2 = opd.length;
  const n = n1 + n2, Nn = N1 + N2, V = Nn * Math.log2(n), D = (n1 / 2) * (N2 / n2), E = D * V;
  out.halstead = { n1, n2, N1, N2, n, N: Nn, V: r1(V), D: r2(D), E: Math.round(E), T: Math.round(E / 18), B: r2(V / 3000), Nhat: r1(n1 * Math.log2(n1) + n2 * Math.log2(n2)),
    operators: [...new Set(opL)], operands: [...new Set(opd)] };
}

// ---------------------------------------------------------------- Availability and reliability
const yearH = 365 * 24;
out.availability = [...new Set([99, 99.5, 99.9, 99.95, 99.99, AS.availabilityTarget].filter(Boolean))].sort((a, b) => a - b)
  .map((a) => ({ a, target: a === AS.availabilityTarget, yearH: r2(yearH * (1 - a / 100)), monthMin: r1((yearH * (1 - a / 100) * 60) / 12), day30Min: r1(30 * 24 * 60 * (1 - a / 100)), weekMin: r1(7 * 24 * 60 * (1 - a / 100)) }));
if (AS.reliability) {
  const { mttf, mttr } = AS.reliability; const lam = 1 / mttf;
  out.reliability = { MTTF: mttf, MTTR: mttr, MTBF: mttf + mttr, A: r2((mttf / (mttf + mttr)) * 100), lambda: Number(lam.toFixed(5)), R: [24, 168, 720].map((t) => ({ t, R: r2(Math.exp(-lam * t) * 100) })) };
}
if (AS.growth) {
  const { a, b, weeks = 12 } = AS.growth; const half = Math.round(weeks / 2);
  out.growth = { a, b, weeks, points: Array.from({ length: weeks + 1 }, (_, w) => [w, r1(a * (1 - Math.exp(-b * w)))]), half, remainingAtHalf: r1(a * Math.exp(-b * half)), remainingAtEnd: r1(a * Math.exp(-b * weeks)) };
}
// defect figures only from real counts (ASSUMPTIONS.defects); otherwise the quality numbers stay null
const def = AS.defects ?? null;
out.quality = def ? { KLOC, preRelease: def.pre, postRelease: def.post, illustrative: !!def.illustrative, DD: KLOC ? r2((def.pre + def.post) / KLOC) : null, DRE: r1((def.pre / (def.pre + def.post)) * 100) } : { KLOC, preRelease: null, postRelease: null, illustrative: false, DD: null, DRE: null };

// ---------------------------------------------------------------- Traceability coverage
const tested = new Set(TESTS.flatMap((t) => [...(t.fr ?? []), ...(t.nfr ?? [])]));
out.trace = { frTested: FR.filter((f) => tested.has(f.id)).length, nfrTested: NFR.filter((f) => tested.has(f.id)).length,
  untested: [...FR, ...NFR].filter((f) => !tested.has(f.id)).map((f) => f.id), noUseCase: FR.filter((f) => !(f.uc ?? []).length).map((f) => f.id) };
if (out.trace.untested.length) warn(`requirements with no test: ${out.trace.untested.join(", ")}`);

writeFileSync(new URL("./numbers.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ UFP, VAF, FP, KLOC, cocomo: out.cocomo && { mode, E: out.cocomo.intermediate.E, T: out.cocomo.intermediate.T, EAF: out.cocomo.EAF }, cpm: out.cpm && { d: out.cpm.duration, cp: out.cpm.criticalPaths.map((p) => p.join("-")).join(" | "), end: out.cpm.end },
  pert: out.pert && { d: out.pert.duration, sigma: out.pert.sigma }, ev: out.ev && { SPI: out.ev.SPI, CPI: out.ev.CPI }, vg: out.vg && { VG: out.vg.VG, P1: out.vg.VGp }, hal: out.halstead && { V: out.halstead.V, E: out.halstead.E }, warnings: out.warnings.length }));
