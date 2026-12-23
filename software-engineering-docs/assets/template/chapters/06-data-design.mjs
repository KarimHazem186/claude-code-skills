// Chapter 6 — Data design. Built from TABLES (columns, keys, optional note per column, optional `volume`), FILES-free:
// the ER diagrams, data dictionary, normalisation checks, integrity rules, index plan and personal-data classification are
// all derived from the column list. Optional inputs: TABLES[x].volume = { initial, perYear } (rows) for the growth estimate;
// ASSUMPTIONS.backup = { rpoHours, rtoHours, keepDays } for the backup policy (defaults are shown as assumed).
// For a real project: copy the schema exactly (migrations / schema.prisma / models), put a short note on every column the
// DESC map below cannot explain, and confirm the ON DELETE rules against the migrations.
import { makeDiag } from "../diag.mjs";
import { ACTORS, API, ASSUMPTIONS as AS, PROJECT as P, TABLES } from "../data/model.mjs";
import { arN, asBuilt, assumed, chap, evidenceOf, fmt, has, keyOf, plan, tablesOf, theory, uniquesOf } from "./_lib.mjs";

const LR = (s) => "\u2066" + s + "\u2069";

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
// keys through _lib keyOf: "PK", "FK members.id", "UQ", "NN" or several ("FK members.id UQ")
const fkOf = (key) => keyOf([null, null, key]).fk?.table ?? null;
const fkCol = (key) => keyOf([null, null, key]).fk?.ref ?? "";
const isPk = (c) => keyOf(c).pk, isUq = (c) => keyOf(c).uq;
/** All key flags of a column for a table cell or an ER row: "PK", "FK, UQ", "NN" … */
const keyTags = (c) => { const x = keyOf(c); return [x.pk && "PK", x.fk && "FK", x.uq && "UQ", x.nn && "NN"].filter(Boolean); };
/** Column-name words: snake_case, kebab-case and camelCase split, lower-cased ("passwordHash" → password, hash). */
const words = (name) => String(name).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[_\-\s]+/).filter(Boolean);
/** A matcher on whole words of a column name; an alternative may span words ("id_number", "account_no"). */
const wordRe = (alts) => { const re = new RegExp(`(?:^|_)(?:${alts})(?:_|$)`); return (name) => re.test(words(name).join("_")); };
// Descriptions of common column names; a column note in the model (4th element) always wins.
const DESC = {
  id: ["المعرّف الفريد للسجل", "Unique record identifier"], name: ["الاسم", "Name"], title: ["العنوان", "Title"], email: ["البريد الإلكتروني", "E-mail address"],
  phone: ["رقم الهاتف", "Phone number"], password_hash: ["كلمة المرور بعد التجزئة", "Hashed password"], password: ["كلمة المرور بعد التجزئة", "Hashed password"],
  status: ["الحالة الحالية للسجل", "Current status of the record"], role: ["الدور والصلاحيات", "Role and permissions"], created_at: ["تاريخ ووقت الإنشاء", "Creation date and time"],
  updated_at: ["تاريخ ووقت آخر تعديل", "Last update date and time"], deleted_at: ["تاريخ الحذف المنطقي", "Soft-delete date"], description: ["وصف نصي", "Text description"],
  price: ["السعر", "Price"], quantity: ["الكمية", "Quantity"], qty: ["الكمية", "Quantity"], total: ["الإجمالي المحسوب", "Computed total"], address: ["العنوان البريدي", "Postal address"],
  code: ["رمز فريد", "Unique code"], slug: ["معرّف نصي للرابط", "URL identifier"],
  image: ["مسار الصورة", "Image path"], photo: ["مسار الصورة", "Image path"], notes: ["ملاحظات", "Notes"], date: ["التاريخ", "Date"], amount: ["المبلغ", "Amount"], currency: ["العملة", "Currency"],
};
const descOf = (c) => {
  if (c[3]) return typeof c[3] === "object" ? c[3] : { ar: c[3], en: c[3] };
  const ref = fkCol(c[2]); if (ref) return { ar: `مرجع إلى ${ref}`, en: `Reference to ${ref}` };
  const d = DESC[c[0]] ?? DESC[words(c[0]).join("_")]; if (d) return { ar: d[0], en: d[1] };
  if (words(c[0]).at(-1) === "at") return { ar: "تاريخ ووقت", en: "Date and time" };
  if (["is", "has"].includes(words(c[0])[0])) return { ar: "علامة نعم/لا", en: "Yes/no flag" };
  return { ar: "—", en: "—" };
};
// Approximate stored bytes per column type, for the size estimate.
const bytes = (type) => { const s = String(type).toUpperCase(); const n = Number((s.match(/\((\d+)/) ?? [])[1]); return /BIGINT/.test(s) ? 8 : /INT|SERIAL/.test(s) ? 4 : /CHAR/.test(s) ? Math.ceil((n || 100) / 2) : /TEXT|JSON/.test(s) ? 300 : /TIMESTAMP|DATETIME/.test(s) ? 8 : /DATE/.test(s) ? 4 : /DEC|NUM|DOUBLE|FLOAT/.test(s) ? 8 : /BOOL|BIT/.test(s) ? 1 : 16; };
// Personal-data categories by the WORDS of a column name (so "capacity" is not "city", "passport" is not a password).
// "name" counts only in a person-like table: one holding contact or credential data, or one named after an actor.
const PD = [
  ["credential", wordRe("pass|password|passcode|passwd|hash|token|secret|otp|pin|salt"), { ar: "بيانات اعتماد", en: "Credential" }, { ar: "طوال عمر الحساب؛ تُحذف معه", en: "Life of the account; deleted with it" }],
  ["identity", wordRe("national|passport|birth|birthday|birthdate|dob|gender|sex|id_number|ssn"), { ar: "هوية", en: "Identity" }, { ar: "أقل مدة يفرضها الغرض أو القانون", en: "Shortest period the purpose or law requires" }],
  ["contact", wordRe("email|e_mail|phone|telephone|tel|mobile|address|city|whatsapp"), { ar: "بيانات اتصال", en: "Contact" }, { ar: "طوال عمر الحساب ثم تُحذف أو تُجهَّل", en: "Life of the account, then deleted or anonymised" }],
  ["financial", wordRe("card|iban|account_no|account_number|salary|wage|bank"), { ar: "مالية", en: "Financial" }, { ar: "حسب متطلبات المحاسبة والضرائب", en: "As accounting and tax rules require" }],
  ["location", wordRe("lat|lng|lon|latitude|longitude|location|gps|geo"), { ar: "موقع", en: "Location" }, { ar: "أقصر مدة لازمة للخدمة", en: "Shortest period the service needs" }],
];
const isNameCol = wordRe("name|first_name|last_name|full_name|firstname|lastname|fullname");
const sing = (w) => String(w).toLowerCase().replace(/[_\-\s]/g, "").replace(/ies$/, "y").replace(/s$/, "");
// Nullability is known only when the model writes NN on its columns; then an FK without NN (and not a PK) is optional.
const NULLS_KNOWN = Object.values(TABLES).some((tb) => (tb.cols ?? []).some((c) => keyOf(c).nn));

export default {
  title: { ar: "تصميم البيانات", en: "Data Design" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const tids = Object.keys(TABLES);
    const cols = (id) => TABLES[id].cols;
    const fks = tids.flatMap((id) => cols(id).filter((c) => fkOf(c[2])).map((c) => ({ table: id, col: c[0], ref: fkCol(c[2]), parent: fkOf(c[2]), onDelete: keyOf(c).fk?.onDelete ?? null, one: keyOf(c).uq, opt: NULLS_KNOWN && !keyOf(c).nn && !keyOf(c).pk })));
    // "N : 1" for a required reference, "N : 0..1" for an optional (nullable) one
    const card = (f) => `${f.one ? "1" : "N"} : ${f.opt ? "0..1" : "1"}`, anyOpt = fks.some((f) => f.opt);
    const pkOf = (id) => cols(id).filter(isPk).map((c) => c[0]);
    const composites = tids.flatMap((id) => uniquesOf(TABLES[id]).filter((u) => u?.length).map((u) => ({ table: id, cols: u })));
    const nUnique = tids.reduce((s, id) => s + cols(id).filter(isUq).length, 0) + composites.length;
    const nCols = tids.reduce((s, id) => s + cols(id).length, 0);
    const cell = (s) => `<span class="ltrcell">${k.esc(s)}</span>`;

    // ---------------- ER diagrams: connected clusters of ≤ 7 tables, plus key-only stubs of referenced tables (≤ 9 boxes)
    const adj = Object.fromEntries(tids.map((i) => [i, new Set()]));
    fks.forEach((f) => { if (adj[f.parent] && f.parent !== f.table) { adj[f.table].add(f.parent); adj[f.parent].add(f.table); } });
    const seen = new Set(), groups = [];
    for (const s of tids) {
      if (seen.has(s)) continue; const g = [s]; seen.add(s);
      for (let i = 0; i < g.length && g.length < 7; i++) for (const n of adj[g[i]]) if (!seen.has(n) && g.length < 7) { seen.add(n); g.push(n); }
      const last = groups.at(-1);
      if (last && last.length + g.length <= 7 && (g.length <= 2 || last.length <= 2)) last.push(...g); else groups.push(g);
    }
    const nb = "\u00a0";
    const entRows = (id, stub) => {
      const cs = stub ? cols(id).filter(isPk) : cols(id);
      const shown = cs.slice(0, 11).map((c) => `${keyTags(c).filter((x) => x !== "NN")[0] ?? nb + nb}${nb}${nb}${c[0]}`);
      return stub || cs.length > 11 ? [...shown, "\u2026"] : shown;
    };
    const erds = groups.map((g) => {
      const stubs = [...new Set(g.flatMap((id) => cols(id).map((c) => fkOf(c[2])).filter((p) => p && TABLES[p] && !g.includes(p))))].slice(0, Math.max(0, 9 - g.length));
      const all = [...g, ...stubs];
      const W = 200, colX = [4, 300, 596];
      const H = (id) => 30 + entRows(id, stubs.includes(id)).length * 15 + 4;
      const gf = fks.filter((f) => all.includes(f.table) && all.includes(f.parent) && f.table !== f.parent && g.includes(f.table));
      const { P: at, bottom } = gridPlace(all, { colX, w: W, h: H, top: 6, gap: 52, links: gf.map((f) => [f.table, f.parent]) });
      const nodes = all.map((id) => ({ id, ...at[id], shape: "entity", title: id, rows: entRows(id, stubs.includes(id)), color: stubs.includes(id) ? "grey" : "brand" }));
      const edges = gf.map((f) => ({ from: f.table, to: f.parent, head: "open", label: LR(card(f)), ...labelOff(at[f.table], at[f.parent], card(f)) }));
      const missing = fks.filter((f) => g.includes(f.table) && !all.includes(f.parent)).map((f) => `${f.table}.${f.col} → ${f.ref}`);
      return { g, stubs, missing, svg: D.graph({ w: 800, h: bottom + 6, nodes, edges }) };
    });

    // ---------------- data dictionary: tables packed into dictionary tables of ≤ 30 rows
    const dictChunks = []; let cur = [];
    for (const id of tids) { const n = cols(id).length; if (cur.length && cur.reduce((s, x) => s + cols(x).length, 0) + n > 30) { dictChunks.push(cur); cur = []; } cur.push(id); }
    if (cur.length) dictChunks.push(cur);

    // ---------------- normalisation checks (mechanical; a design review confirms 3NF)
    const noPk = tids.filter((id) => !pkOf(id).length);
    const composite = tids.filter((id) => pkOf(id).length > 1);
    const nonAtomic = tids.flatMap((id) => cols(id).filter((c) => /JSON|ARRAY|\[\]|SET\(/i.test(c[1]) || /(_list|tags)$/.test(c[0])).map((c) => `${id}.${c[0]}`));
    const repeating = tids.flatMap((id) => { const by = {}; cols(id).forEach((c) => { const m = c[0].match(/^(.*?)_?(\d+)$/); if (m) (by[m[1]] ??= []).push(c[0]); }); return Object.values(by).filter((x) => x.length > 1).map((x) => `${id}.(${x.join(", ")})`); });
    const singularOf = (w) => (/ies$/.test(w) ? w.slice(0, -3) + "y" : /s$/.test(w) ? w.slice(0, -1) : w);
    const transitive = fks.flatMap((f) => cols(f.table).filter((c) => !c[2] && c[0].startsWith(singularOf(f.parent) + "_") && c[0] !== f.col).map((c) => `${f.table}.${c[0]}`));
    const derived = tids.flatMap((id) => cols(id).filter((c) => /^(total|subtotal|sum|count)$|_(total|count|sum)$/.test(c[0])).map((c) => `${id}.${c[0]}`));
    const listOrOk = (xs) => (xs.length ? xs.map(cell).join("<br>") : t({ ar: "لا يوجد", en: "None found" }));
    const pass = (xs) => t(xs.length ? { ar: "يُراجَع", en: "Review" } : { ar: "مستوفى", en: "Met" });

    // ---------------- indexes: PK, unique, every FK, plus title/name columns behind public list endpoints
    const listed = new Set(API.filter((a) => a.method === "GET" && !/\{/.test(a.path)).flatMap((a) => tablesOf(a)));
    const idx = [];
    tids.forEach((id) => {
      if (pkOf(id).length) idx.push([id, pkOf(id).join(", "), { ar: "أساسي (تلقائي)", en: "Primary (automatic)" }, { ar: "تفرد السجل والوصول بالمعرّف", en: "Record uniqueness and lookup by id" }]);
      cols(id).filter(isUq).forEach((c) => idx.push([id, c[0], { ar: "فريد", en: "Unique" }, { ar: "منع التكرار والبحث المباشر", en: "Prevents duplicates; direct lookup" }]));
      uniquesOf(TABLES[id]).filter((u) => u?.length).forEach((u) => idx.push([id, u.join(", "), { ar: "فريد مركب", en: "Unique (composite)" }, { ar: "منع تكرار القيم نفسها مجتمعةً", en: "Prevents a repeated combination of values" }]));
      // not created by a key constraint: proposed until the migrations show them (the 5th element marks a proposal)
      cols(id).filter((c) => fkOf(c[2]) && !isUq(c) && !(isPk(c) && pkOf(id).length === 1)).forEach((c) => idx.push([id, c[0], { ar: "عادي", en: "B-tree" }, { ar: "الربط مع الجدول المرجعي وحذف آمن", en: "Joins to the parent table; safe deletes" }, true]));
      if (listed.has(id)) cols(id).filter((c) => /^(title|name|author)$/i.test(c[0])).forEach((c) => idx.push([id, c[0], { ar: "بحث نصي", en: "Text search" }, { ar: "البحث في القوائم العامة", en: "Search in public lists" }, true]));
    });

    // ---------------- personal data
    const personal = [];
    tids.forEach((id) => {
      const cs = cols(id);
      const actorTable = ACTORS.some((a) => a.kind !== "system" && [a.id, a.en].some((x) => sing(x) === sing(id) || sing(x) === sing(TABLES[id].en ?? "")));
      const personLike = actorTable || cs.some((c) => PD.some(([key, re]) => ["contact", "credential"].includes(key) && re(c[0])));
      cs.forEach((c) => {
        const hit = PD.find(([, re]) => re(c[0])) ?? (personLike && isNameCol(c[0]) ? ["identity", null, { ar: "تعريف شخصي", en: "Identification" }, { ar: "طوال عمر الحساب", en: "Life of the account" }] : null);
        if (hit) personal.push({ table: id, col: c[0], cat: hit[2], keep: hit[3], key: hit[0] });
      });
    });

    // ---------------- volumes (optional)
    const vol = tids.filter((id) => TABLES[id].volume);
    const pdOn = P.features?.personalData !== false;
    const rowBytes = (id) => cols(id).reduce((s, c) => s + bytes(c[1]), 0) + 24;
    const bk = { rpoHours: 24, rtoHours: 4, keepDays: 30, ...(AS.backup ?? {}) }, bkAssumed = !AS.backup;
    // a backup that runs today (PRACTICES.backups) is policy; otherwise the values below are the plan
    const bkBuilt = has("backups"), bkEv = evidenceOf("backups");

    // business rules: "inside one transaction" only when the code really writes that way (PRACTICES.transactions)
    // business rules are "enforced in the code" only when input validation is built (PRACTICES.inputValidation)
    // asBuilt() returns "" when the practice is absent and no plan is given: keep both languages addressable
    const ab = (key, done, pl = null) => { const r = asBuilt(key, done, pl); return typeof r === "object" ? r : { ar: r, en: r }; };
    const businessRules = has("inputValidation")
      ? { ar: `${ab("inputValidation", { ar: "تُفرض في الكود قبل الحفظ، وبقيود قاعدة البيانات حيث أمكن", en: "" }).ar}${ab("transactions", { ar: "؛ وتُنفَّذ الكتابة متعددة الخطوات داخل معاملة واحدة", en: "" }, { ar: "؛ ويُوصى بتنفيذ الكتابة متعددة الخطوات داخل معاملة واحدة", en: "" }).ar}`,
          en: `${ab("inputValidation", { ar: "", en: "Enforced in the code before saving, and by database constraints where possible" }).en}${ab("transactions", { ar: "", en: "; multi-step writes run inside one transaction" }, { ar: "", en: "; recommended: run multi-step writes inside one transaction" }).en}` }
      : { ar: `تفرضها قيود قاعدة البيانات المعرّفة في المخطط${ab("transactions", { ar: "، وتُنفَّذ الكتابة متعددة الخطوات داخل معاملة واحدة", en: "" }).ar}؛ ${plan({ ar: `ويُوصى بفحصها في الكود قبل الحفظ أيضًا${has("transactions") ? "" : "، وبتنفيذ الكتابة متعددة الخطوات داخل معاملة واحدة"}`, en: "" }).ar}`,
          en: `Enforced by the database constraints the schema defines${ab("transactions", { ar: "", en: ", and multi-step writes run inside one transaction" }).en}; ${plan({ ar: "", en: `recommended: also check them in the code before saving${has("transactions") ? "" : ", and run multi-step writes inside one transaction"}` }).en}` };
    // the rule the migration states ("FK x.id CASCADE"), else the recommended default, marked as such
    const ON_DELETE = (f) => (f.onDelete ? cell(f.onDelete) : `${cell(TABLES[f.table].assoc ? "CASCADE" : "RESTRICT")} ${t(plan({ ar: "(مقترح)", en: "(proposed)" }))}`);
    const allStated = fks.length && fks.every((x) => x.onDelete);

    return [
      k.p({
        ar: `يصف هذا الفصل البيانات الدائمة للنظام: ${arN(tids.length, "جدول", "جداول", "جدولًا")} تضم ${arN(nCols, "عمود", "أعمدة", "عمودًا")}${fks.length ? `، وبينها ${arN(fks.length, "علاقة مفتاح أجنبي", "علاقات مفتاح أجنبي", "علاقةَ مفتاح أجنبي")}` : ""}. ويبدأ بمبادئ التصميم، ثم النموذج المنطقي ومخططات الكيانات والعلاقات، وقاموس البيانات، وتحليل التطبيع، وقواعد السلامة والفهارس، ثم ${pdOn ? "تصنيف البيانات الشخصية و" : ""}النسخ الاحتياطي.`,
        en: `This chapter describes the system's persistent data: ${tids.length} ${tids.length === 1 ? "table" : "tables"} with ${nCols} columns${fks.length ? ` and ${fks.length} foreign-key ${fks.length === 1 ? "relationship" : "relationships"}` : ""}. It covers the design principles, the logical model and entity-relationship diagrams, the data dictionary, normalisation, integrity rules and indexes, then ${pdOn ? "personal-data classification and " : ""}backup.`,
      }),

      k.section({ ar: "مبادئ تصميم البيانات", en: "Data design principles" }),
      D.fig("c6-principles", D.cards([
        { icon: "db", title: { ar: "مصدر واحد للحقيقة", en: "One source of truth" }, text: { ar: "كل معلومة تُخزن في مكان واحد وتُشتق منه البقية", en: "Each fact is stored once; everything else is derived" } },
        { icon: "link", title: { ar: "سلامة مرجعية", en: "Referential integrity" }, text: { ar: "المفاتيح الأجنبية تفرضها قاعدة البيانات لا الكود وحده", en: "Foreign keys are enforced by the database, not only the code" } },
        { icon: "layers", title: { ar: "تطبيع حتى الصيغة الثالثة", en: "Normalised to 3NF" }, text: { ar: "وأي تكرار مقصود يُوثَّق بسببه", en: "Any deliberate redundancy is documented with its reason" } },
        { icon: "lock", title: { ar: "حماية البيانات الشخصية", en: "Personal data protection" }, text: has("passwordHashing") ? { ar: "أقل قدر لازم، وتجزئة كلمات المرور", en: "Minimum needed; passwords hashed" } : { ar: "أقل قدر لازم، وكلمات المرور لا تُخزَّن إلا مجزأة", en: "Minimum needed; passwords only ever stored hashed" } },
        { icon: "clock", title: { ar: "قابلية التتبع", en: "Traceability" }, text: { ar: "طوابع زمنية للإنشاء والتعديل", en: "Creation and update timestamps" } },
        { icon: "chart", title: { ar: "أداء مخطط له", en: "Planned performance" }, text: { ar: "فهرس لكل مفتاح أجنبي ومسار بحث", en: "An index for every foreign key and search path" } },
      ], { cols: 3 }), { caption: { ar: "مبادئ تصميم البيانات", en: "Data design principles" } }),

      k.section({ ar: "النموذج المنطقي للبيانات", en: "Logical data model (ERD)" }),
      k.p({
        ar: `يمثل مخطط الكيانات والعلاقات (ERD) الجداول وأعمدتها ومفاتيحها والعلاقات بينها. ${erds.length > 1 ? `ويُقسم النموذج إلى ${erds.length} مخططات مترابطة حتى يبقى كل منها مقروءًا؛ ويظهر الجدول المرجعي من مجموعة أخرى بمفتاحه فقط وبلون رمادي.` : ""}`,
        en: `The entity-relationship diagram (ERD) shows the tables, their columns and keys, and the relationships between them. ${erds.length > 1 ? `The model is split into ${erds.length} related diagrams so that each stays readable; a referenced table from another group appears grey with its key only.` : ""}`,
      }),
      ...erds.map((e, i) => D.fig(`c6-erd-${i + 1}`, e.svg, {
        caption: erds.length > 1 ? { ar: `مخطط الكيانات والعلاقات (${i + 1} من ${erds.length})`, en: `Entity-relationship diagram (${i + 1} of ${erds.length})` } : { ar: "مخطط الكيانات والعلاقات", en: "Entity-relationship diagram" },
        note: { ar: `الرموز: PK مفتاح أساسي، FK مفتاح أجنبي، UQ قيمة فريدة؛ يتجه السهم من الجدول التابع (N) إلى الجدول المرجعي (1)${anyOpt ? `، و${L("0..1")} إشارة اختيارية قد تبقى فارغة` : ""}.${e.missing.length ? ` مراجع أخرى: ${e.missing.map((m) => L(m)).join("، ")}.` : ""}`, en: `PK primary key, FK foreign key, UQ unique; the arrow points from the dependent table (N) to the referenced table (1)${anyOpt ? "; 0..1 marks an optional reference that may be empty" : ""}.${e.missing.length ? ` Further references: ${e.missing.join(", ")}.` : ""}` },
      })),
      k.table({
        caption: { ar: "العلاقات بين الجداول", en: "Relationships between tables" }, id: "c6-relationships", cls: "small", widths: ["24%", "22%", "26%", "14%", "14%"],
        head: [{ ar: "الجدول التابع", en: "Dependent table" }, { ar: "العمود", en: "Column" }, { ar: "يشير إلى", en: "References" }, { ar: "التعددية", en: "Cardinality" }, { ar: "عند الحذف", en: "On delete" }],
        rows: fks.map((f) => [cell(f.table), cell(f.col), cell(f.ref), cell(card(f)), ON_DELETE(f)]),
      }),

      k.section({ ar: "قاموس البيانات", en: "Data dictionary" }),
      k.p({
        ar: "يحدد قاموس البيانات (Data dictionary) لكل عمود نوعه ومفتاحه ومعناه، وهو المرجع المشترك للمطورين ومختبري الجودة ومسؤولي قاعدة البيانات.",
        en: "The data dictionary gives each column its type, key and meaning; it is the common reference for developers, testers and database administrators.",
      }),
      ...dictChunks.map((chunk, i) => k.table({
        caption: dictChunks.length > 1 ? { ar: `قاموس البيانات (${i + 1} من ${dictChunks.length})`, en: `Data dictionary (${i + 1} of ${dictChunks.length})` } : { ar: "قاموس البيانات", en: "Data dictionary" },
        id: `c6-dict-${i + 1}`, cls: "xs", widths: ["17%", "19%", "17%", "11%", "36%"],
        head: [{ ar: "الجدول", en: "Table" }, { ar: "العمود", en: "Column" }, { ar: "النوع", en: "Type" }, { ar: "المفتاح", en: "Key" }, { ar: "الوصف", en: "Description" }],
        rows: chunk.flatMap((id) => [
          ...cols(id).map((c, j) => [j === 0 ? `<b>${cell(id)}</b>` : "", cell(c[0]), cell(c[1]), keyTags(c).length ? cell(keyTags(c).join(", ")) : "", t(descOf(c))]),
          // composite unique keys (TABLES[x].unique): one row each, after the table's columns
          ...uniquesOf(TABLES[id]).filter((u) => u?.length).map((u) => ["", cell(`(${u.join(", ")})`), "", cell("UQ"), t({ ar: "قيد فريد مركب: لا تتكرر هذه القيم مجتمعةً في سجلين", en: "Composite unique key: this combination of values never repeats" })]),
        ]),
      })),

      k.section({ ar: "تحليل التطبيع", en: "Normalisation analysis" }),
      k.p({
        ar: "التطبيع (Normalisation) تنظيم الجداول بحيث تُخزن كل معلومة مرة واحدة، فتختفي شذوذات الإدراج والتعديل والحذف. ويلخص الجدول الأول الصيغ العادية، ويعرض الثاني نتيجة الفحوص التي أُجريت على نموذج هذا النظام.",
        en: "Normalisation organises tables so that each fact is stored once, removing insertion, update and deletion anomalies. The first table summarises the normal forms; the second shows the checks run on this system's model.",
      }),
      k.table({
        caption: { ar: "الصيغ العادية", en: "Normal forms" }, id: "c6-normal-forms", cls: "small", widths: ["16%", "50%", "34%"],
        head: [{ ar: "الصيغة", en: "Form" }, { ar: "الشرط", en: "Condition" }, { ar: "الشذوذ الذي تمنعه", en: "Anomaly prevented" }],
        rows: [
          ["1NF", { ar: "قيم ذرية، ولا مجموعات متكررة، ولكل سجل مفتاح", en: "Atomic values, no repeating groups, every row has a key" }, { ar: "صعوبة البحث والتحديث في القيم المركبة", en: "Hard search and update inside composite values" }],
          ["2NF", { ar: "1NF، وكل عمود غير مفتاحي يعتمد على المفتاح كاملًا", en: "1NF, and every non-key column depends on the whole key" }, { ar: "تكرار البيانات مع المفاتيح المركبة", en: "Duplication under composite keys" }],
          ["3NF", { ar: "2NF، ولا يعتمد عمود غير مفتاحي على عمود غير مفتاحي آخر", en: "2NF, and no non-key column depends on another non-key column" }, { ar: "شذوذ التعديل بسبب الاعتماد المتعدي", en: "Update anomalies from transitive dependencies" }],
          ["BCNF", { ar: "كل محدِّد مفتاح مرشح", en: "Every determinant is a candidate key" }, { ar: "حالات نادرة مع مفاتيح مرشحة متداخلة", en: "Rare cases with overlapping candidate keys" }],
        ].map(([f, c, a]) => [cell(f), t(c), t(a)]),
      }),
      k.table({
        caption: { ar: "فحوص التطبيع على نموذج النظام", en: "Normalisation checks on the system model" }, id: "c6-norm-checks", cls: "small", widths: ["30%", "14%", "56%"],
        head: [{ ar: "الفحص", en: "Check" }, { ar: "النتيجة", en: "Result" }, { ar: "الحالات", en: "Cases" }],
        rows: [
          [{ ar: "لكل جدول مفتاح أساسي (1NF)", en: "Every table has a primary key (1NF)" }, noPk],
          [{ ar: "قيم ذرية بلا قوائم مخزنة (1NF)", en: "Atomic values, no stored lists (1NF)" }, nonAtomic],
          [{ ar: "لا مجموعات أعمدة متكررة (1NF)", en: "No repeating column groups (1NF)" }, repeating],
          [{ ar: "مفاتيح مركبة تحتاج فحص الاعتماد الجزئي (2NF)", en: "Composite keys needing a partial-dependency check (2NF)" }, composite],
          [{ ar: "أعمدة تكرر بيانات جدول مرجعي (3NF)", en: "Columns copying data of a referenced table (3NF)" }, transitive],
          [{ ar: "قيم مشتقة مخزنة (تكرار مقصود؟)", en: "Stored derived values (deliberate redundancy?)" }, derived],
        ].map(([c, xs]) => [t(c), pass(xs), listOrOk(xs)]),
      }),
      k.p({
        ar: `${composite.length ? "" : "ولأن مفاتيح الجداول كلها مفردة، تتحقق الصيغة الثانية تلقائيًا متى تحققت الأولى. "}ويُعتمد استيفاء الصيغة الثالثة في مراجعة التصميم بفحص كل عمود غير مفتاحي: هل يصفه المفتاح وحده؟ وأي قيمة مشتقة تُبقى عمدًا للأداء يُوثق سببها وطريقة تحديثها.`,
        en: `${composite.length ? "" : "Because every key is a single column, 2NF holds as soon as 1NF does. "}3NF is confirmed in the design review by asking of every non-key column whether the key alone describes it; any derived value kept on purpose for performance is documented with its reason and how it is kept up to date.`,
      }),

      k.section({ ar: "قواعد السلامة والقيود", en: "Integrity rules and constraints" }),
      k.table({
        caption: { ar: "قواعد سلامة البيانات", en: "Data integrity rules" }, id: "c6-integrity", cls: "small", widths: ["22%", "48%", "30%"],
        head: [{ ar: "النوع", en: "Type" }, { ar: "القاعدة", en: "Rule" }, { ar: "التطبيق", en: "Applied to" }],
        rows: [
          [{ ar: "سلامة الكيان", en: "Entity integrity" }, { ar: "المفتاح الأساسي فريد وغير فارغ", en: "The primary key is unique and not null" }, { ar: `${tids.length - noPk.length} من ${arN(tids.length, "جدول", "جداول", "جدولًا")}`, en: `${tids.length - noPk.length} of ${tids.length} tables` }],
          [{ ar: "السلامة المرجعية", en: "Referential integrity" }, { ar: "كل مفتاح أجنبي يشير إلى سجل موجود؛ وتحدد قاعدة الحذف لكل مفتاح (الجدول أعلاه) مصير السجلات التابعة عند حذف السجل المرجعي", en: "Every foreign key points to an existing row; the on-delete rule of each key (table above) decides what happens to dependants when a referenced row is deleted" }, { ar: arN(fks.length, "مفتاح أجنبي", "مفاتيح أجنبية", "مفتاحًا أجنبيًا"), en: `${fks.length} foreign ${fks.length === 1 ? "key" : "keys"}` }],
          [{ ar: "سلامة المجال", en: "Domain integrity" }, { ar: "النوع والطول والقيم المسموح بها لكل عمود، والقيم الفريدة", en: "Type, length and allowed values per column; unique values" }, { ar: `${arN(nUnique, "قيد فريد", "قيود فريدة", "قيدًا فريدًا")}${composites.length ? `، منها ${arN(composites.length, "قيد مركب", "قيود مركبة", "قيدًا مركبًا")}` : ""}`, en: `${nUnique} unique ${nUnique === 1 ? "constraint" : "constraints"}${composites.length ? `, ${composites.length} of them composite` : ""}` }],
          [{ ar: "قواعد الأعمال", en: "Business rules" }, businessRules, { ar: chap(k, "03-requirements", { ar: "المتطلبات الوظيفية", en: "functional requirements" }), en: chap(k, "03-requirements", "the functional requirements") }],
        ].map((r) => r.map((c) => t(c))),
      }),
      allStated ? "" : k.note({
        ar: "حيث لا تحدد ملفات الترحيل قاعدة، يُقترح RESTRICT عند الحذف للجداول المرجعية حتى لا يضيع سجل تاريخي بحذف أصله، وCASCADE لجداول الربط فقط؛ ويُفضل الحذف المنطقي للسجلات التي لها تاريخ.",
        en: "Where the migrations state no rule, RESTRICT on delete is proposed to protect historical records from losing their parent, and CASCADE for link tables only. Records with history are better soft-deleted.",
      }),

      k.section({ ar: "خطة الفهارس", en: "Indexing plan" }),
      k.p({
        ar: `تنشئ قاعدة البيانات فهرسًا تلقائيًا لكل مفتاح أساسي وقيد فريد.${idx.some((x) => x[4]) ? ` ${t(plan({ ar: "ويُقترح فهرس لكل مفتاح أجنبي ولأعمدة البحث في القوائم العامة، ما لم تنشئه ملفات الترحيل بالفعل؛ وهي معلّمة بأنها مقترحة.", en: "" }))}` : ""} ${t(plan({ ar: "ولا تُضاف فهارس أخرى إلا بعد قياس استعلام بطيء فعلًا.", en: "" }))}`,
        en: `The database creates an index automatically for every primary key and unique constraint.${idx.some((x) => x[4]) ? ` ${t(plan({ ar: "", en: "An index is proposed for every foreign key and for the search columns of public lists, unless the migrations already create it; those rows are marked as proposed." }))}` : ""} ${t(plan({ ar: "", en: "Further indexes should be added only after a slow query has been measured." }))}`,
      }),
      k.table({
        caption: { ar: "خطة الفهارس", en: "Indexing plan" }, id: "c6-indexes", cls: "xs", widths: ["20%", "22%", "20%", "38%"],
        head: [{ ar: "الجدول", en: "Table" }, { ar: "العمود", en: "Column" }, { ar: "نوع الفهرس", en: "Index type" }, { ar: "السبب", en: "Reason" }],
        rows: idx.map(([tb, c, ty, why, proposed]) => [cell(tb), cell(c), proposed ? `${t(ty)} ${t(plan({ ar: "(مقترح)", en: "(proposed)" }))}` : t(ty), proposed ? t(plan(why)) : t(why)]),
      }),

      ...(vol.length ? [
        k.section({ ar: "تقدير حجم البيانات ونموها", en: "Data volume and growth estimate" }),
        k.p({
          ar: "يقدر الجدول التالي عدد السجلات وحجم التخزين التقريبي على ثلاث سنوات، من حجم السجل المحسوب من أنواع الأعمدة؛ وهو تقدير لتخطيط السعة لا قياس.",
          en: "The table estimates row counts and approximate storage over three years, from a row size computed from the column types; it is a capacity-planning estimate, not a measurement.",
        }),
        k.table({
          caption: { ar: "تقدير حجم البيانات على ثلاث سنوات (افتراض)", en: "Three-year data volume estimate (assumed)" }, id: "c6-volume", cls: "small", widths: ["22%", "15%", "15%", "16%", "16%", "16%"],
          head: [{ ar: "الجدول", en: "Table" }, { ar: "البداية", en: "Initial rows" }, { ar: "سنويًا", en: "Rows / year" }, { ar: "بعد 3 سنوات", en: "After 3 years" }, { ar: "حجم السجل", en: "Row size" }, { ar: "الحجم", en: "Size" }],
          rows: vol.map((id) => { const v = TABLES[id].volume, n3 = (v.initial ?? 0) + 3 * (v.perYear ?? 0); return [cell(id), fmt(v.initial ?? 0), fmt(v.perYear ?? 0), fmt(n3), `${rowBytes(id)} B`, `${fmt((n3 * rowBytes(id) * 1.5) / 1048576, 1)} MB`]; }),
        }),
      ] : []),

      ...(pdOn ? [
        k.section({ ar: "تصنيف البيانات الشخصية والاحتفاظ بها", en: "Personal data classification and retention" }),
        k.p({
          ar: `يحدد الجدول الأعمدة التي تحمل بيانات شخصية وفئتها ومدة الاحتفاظ المقترحة. والمبدأ المطبق في التصميم أن تُجمع هذه البيانات لغرض محدد، ولا يصل إليها إلا من يحتاجها، وتُحذف أو تُجهَّل بانتهاء الغرض.${chap(k, "16-security-ethics") ? ` وتفصل ${chap(k, "16-security-ethics")} ضوابط الحماية.` : ""}`,
          en: `The table lists the columns holding personal data, their category and the proposed retention period. The design principle is that this data is collected for a stated purpose, accessed only by those who need it, and deleted or anonymised when the purpose ends.${chap(k, "16-security-ethics") ? ` ${chap(k, "16-security-ethics")} details the protection controls.` : ""}`,
        }),
        personal.length ? k.table({
          caption: { ar: "تصنيف البيانات الشخصية", en: "Personal data classification" }, id: "c6-personal", cls: "small", widths: ["20%", "22%", "20%", "38%"],
          head: [{ ar: "الجدول", en: "Table" }, { ar: "العمود", en: "Column" }, { ar: "الفئة", en: "Category" }, { ar: "مدة الاحتفاظ المقترحة", en: "Proposed retention" }],
          rows: personal.map((p) => [cell(p.table), cell(p.col), t(p.cat), t(p.keep)]),
        }) : k.p({ ar: "لم يُعثر في النموذج على أعمدة تحمل بيانات شخصية.", en: "No column in the model holds personal data." }),
        personal.some((p) => p.key === "credential") ? k.important(has("passwordHashing")
          ? asBuilt("passwordHashing", { ar: `تُخزن كلمات المرور مجزأة بخوارزمية بطيئة مخصصة: ${L(evidenceOf("passwordHashing")?.ar ?? "bcrypt")}، ولا تظهر في أي رد أو سجل تشغيل.`, en: `Passwords are stored hashed with a slow, purpose-built algorithm, ${evidenceOf("passwordHashing")?.en ?? "bcrypt"}, and never appear in any response or log.` })
          : plan({ ar: "يُوصى بألا تُخزن كلمات المرور إلا بعد تجزئتها بخوارزمية بطيئة مخصصة (bcrypt أو Argon2)، وألا تظهر في أي رد أو سجل تشغيل.", en: "Recommended: store passwords only as hashes from a slow, purpose-built algorithm (bcrypt or Argon2), and never return or log them." })) : "",
      ] : []),

      k.section({ ar: "سياسة النسخ الاحتياطي والاستعادة", en: "Backup and restore policy" }),
      k.p({
        ar: `تحدد سياسة النسخ الاحتياطي أقصى بيانات يمكن فقدها (RPO) وأقصى مدة توقف لاستعادة الخدمة (RTO). ولا تُعد النسخة صالحة إلا إذا جُربت استعادتها. ${asBuilt("backups", { ar: `والنسخ الاحتياطي قائم في المشروع${bkEv ? ` (${L(bkEv.ar)})` : ""}.`, en: "" }, { ar: "ولا يوجد في المشروع نسخ احتياطي آلي بعد؛ فالسياسة أدناه خطة موصى بها.", en: "" }).ar}`,
        en: `The backup policy fixes the most data that may be lost (RPO) and the longest outage to restore service (RTO). A backup counts only once a restore from it has been tested. ${asBuilt("backups", { ar: "", en: `Backups are in place${bkEv ? ` (${bkEv.en})` : ""}.` }, { ar: "", en: "The project has no automated backup yet; the policy below is the recommended plan." }).en}`,
      }),
      D.fig("c6-backup", D.flow([
        { icon: "db", title: { ar: "قاعدة الإنتاج", en: "Production DB" } },
        { icon: "clock", title: { ar: "نسخة دورية", en: "Scheduled dump" }, text: { ar: `كل ${bk.rpoHours} ساعة`, en: `every ${bk.rpoHours} h` } },
        { icon: "lock", title: { ar: "تشفير ونقل", en: "Encrypt + copy" }, text: { ar: "موقع منفصل", en: "separate location" } },
        { icon: "calendar", title: { ar: "الاحتفاظ", en: "Retention" }, text: { ar: `${bk.keepDays} يومًا`, en: `${bk.keepDays} days` } },
        { icon: "test", title: { ar: "اختبار الاستعادة", en: "Restore test" }, text: { ar: "شهريًا", en: "monthly" } },
      ]), { caption: bkBuilt ? { ar: "دورة النسخ الاحتياطي والاستعادة", en: "Backup and restore cycle" } : { ar: "دورة النسخ الاحتياطي والاستعادة الموصى بها", en: "Recommended backup and restore cycle" } }),
      k.table({
        caption: { ar: `أهداف الاستعادة${bkBuilt ? "" : " (خطة)"}${bkAssumed ? " (افتراض)" : ""}`, en: `Recovery objectives${bkBuilt ? "" : " (planned)"}${bkAssumed ? " (assumed)" : ""}` }, id: "c6-backup-policy", widths: ["34%", "22%", "44%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "القيمة", en: "Value" }, { ar: "الأساس", en: "Basis" }],
        rows: [
          [{ ar: "أقصى فقد للبيانات (RPO)", en: "Recovery point objective (RPO)" }, { ar: `${bk.rpoHours} ساعة`, en: `${bk.rpoHours} h` }],
          [{ ar: "أقصى مدة للاستعادة (RTO)", en: "Recovery time objective (RTO)" }, { ar: `${bk.rtoHours} ساعات`, en: `${bk.rtoHours} h` }],
          [{ ar: "مدة الاحتفاظ بالنسخ", en: "Backup retention" }, { ar: `${bk.keepDays} يومًا`, en: `${bk.keepDays} days` }],
        ].map(([a, b]) => [t(a), t(b), t(bkAssumed ? assumed : bkBuilt ? { ar: "سياسة المشروع", en: "project policy" } : plan({ ar: `خطة موصى بها${AS.backup?.basis ? ` (${AS.backup.basis.ar})` : ""}`, en: `Recommended plan${AS.backup?.basis ? ` (${AS.backup.basis.en})` : ""}` }))]),
      }),
    ];
  },
};
