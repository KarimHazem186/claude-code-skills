// Chapter 7 — Interface design: user interface (principles, palette, site maps, screen inventory, wireframes, responsive
// layout, accessibility, RTL, states and messages) and the programming interface (API conventions, endpoint catalogue,
// status codes, error format, an example request, external interfaces).
// Built from SCREENS, FR (screens/api links), UC, ACTORS, API, TABLES, PROJECT.architecture and doc.config accent/accent2
// (the product's brand colours, found with palette.mjs). For a real project: check the endpoint list against the router,
// replace the example request with a real one from the API, and add screenshots with k.figure if the user wants them.
// Shape-aware: with no SCREENS (an API or back-end service) every user-interface section is left out and the chapter is
// the programming interface only; with no API the API sections are left out. API conventions have three states: in place
// (PROJECT.api / PRACTICES), required by a requirement but not built yet (PROJECT.api.<key>Req naming the FR/NFR, or an
// FR/NFR whose text asks for it), and recommended. Status codes are facts only when PROJECT.api.statusCodes lists them
// (or 429 with PRACTICES.rateLimit). The example request carries client-supplied columns only (API[].body overrides).
import { contrast, makeDiag } from "../diag.mjs";
import { ACTORS, API, FR, NFR, PROJECT as P, SCREENS, STATES, TABLES, UC } from "../data/model.mjs";
import { arN, asBuilt, authOf, chap, evidenceOf, has, ids, illustrative, keyOf, lcFirst, plan, T, tablesOf } from "./_lib.mjs";

// What a requirement asks of the API: a narrow pattern on the English text and measure of FR / NFR (or an explicit link in
// PROJECT.api.<key>Req, whose text names the requirement IDs).
const REQ = {
  pagination: /\bper page\b|\bpaginat/i, versioning: /\bAPI version|\bversion(?:ed|ing) (?:API|endpoints?)\b/i, errorFormat: /\berror (?:format|shape|body|response)/i,
  auth: /\bJWT\b|\btoken\b|\bsigned[- ]in\b|\bauthenticat/i, rateLimit: /\brate[- ]?limit|\brequests? per (?:second|minute|hour|\d)/i, dates: /\bISO 8601\b/i, naming: null,
};
const reqText = (r) => `${r.en ?? ""} ${r.measure?.en ?? ""}`;
const reqIds = (key) => {
  const link = P.api?.[`${key}Req`]; const linked = link ? [...new Set(JSON.stringify(link).match(/\b(?:N?FR)-\d+\b/g) ?? [])] : [];
  return linked.length ? linked : REQ[key] ? [...FR, ...NFR].filter((r) => REQ[key].test(reqText(r))).map((r) => r.id) : [];
};

// Generic auth levels; any other role is matched to an actor (by id or name) or printed as the code gives it.
const AUTH = {
  public: { name: { ar: "عام", en: "Public" }, meaning: { ar: "لا يلزم تسجيل الدخول", en: "No sign-in required" } },
  user: { name: { ar: "مستخدم مسجل الدخول", en: "Signed-in user" }, meaning: { ar: "أي مستخدم مسجل الدخول", en: "Any signed-in user" } },
  admin: { name: { ar: "مسؤول النظام", en: "System administrator" }, meaning: { ar: "مسؤول النظام بعد تسجيل الدخول", en: "A signed-in system administrator" } },
};
const actorOf = (r) => ACTORS.find((x) => x.id === r || x.ar === r || x.en.toLowerCase() === String(r).toLowerCase());
// a role string may list several roles ("OWNER/CASHIER", "admin, staff"): split it so each is named on its own
const rolesOf = (a) => { const rs = authOf(a).flatMap((r) => String(r).split(/\s*[/,|]\s*/)).filter(Boolean); return rs.length ? [...new Set(rs)] : ["public"]; };
const isLatin = (s) => /^[\x00-\x7F]*$/.test(String(s));

export default {
  title: { ar: "تصميم الواجهات", en: "Interface Design" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const cell = (s) => `<span class="ltrcell">${k.esc(s)}</span>`;
    const apps = [...new Map(SCREENS.map((s) => [t(s.app ?? { ar: "التطبيق", en: "Application" }), s.app ?? { ar: "التطبيق", en: "Application" }])).values()];
    const appKey = (s) => t(s.app ?? { ar: "التطبيق", en: "Application" });
    const frOfScreen = (sid) => FR.filter((f) => (f.screens ?? []).includes(sid));
    const actorsOfScreen = (sid) => [...new Set(frOfScreen(sid).flatMap((f) => (f.uc ?? []).flatMap((u) => UC.find((x) => x.id === u)?.actors ?? [])))].map((a) => ACTORS.find((x) => x.id === a)).filter(Boolean);
    const accent = k.config?.accent ?? "#1f3a68", accent2 = k.config?.accent2 ?? "#8a2d1f";
    const cr = (a, b) => Math.round(contrast(a, b) * 10) / 10;
    // roles: a short name (actor name when the role matches an actor), its meaning, and the role list of an endpoint
    const roleName = (r) => { const g = AUTH[String(r).toLowerCase()]; if (g) return t(g.name); const act = actorOf(r); return act ? t(T(act)) : ar ? `الدور ${L(r)}` : r; };
    const roleMeaning = (r) => {
      const g = AUTH[String(r).toLowerCase()]; if (g) return t(g.meaning); const act = actorOf(r);
      return act ? t({ ar: `مستخدم مسجل الدخول بدور «${act.ar}»`, en: `A signed-in user with the ${act.en} role` }) : t({ ar: `مستخدم مسجل الدخول بالدور ${L(r)}`, en: `A signed-in user with the ${r} role` });
    };
    const roleLevel = (r) => { const n = roleName(r); const same = n.toLowerCase() === String(r).toLowerCase(); return same || /^الدور /.test(n) ? n : `${n} ${L(`(${r})`)}`; };
    const rolesCell = (a) => rolesOf(a).map(roleName).join(ar ? "، " : ", ");
    const auths = [...new Set(API.flatMap(rolesOf))];
    // API conventions as built (PROJECT.api); a null value is a recommendation, never a claim
    const A = P.api ?? {};
    const txt = (v) => (v && typeof v === "object" ? v : { ar: String(v), en: String(v) });
    const ev = (v) => { const x = txt(v); return { ar: isLatin(x.ar) ? L(x.ar) : x.ar, en: x.en }; };
    const evCell = (v) => { const x = ev(v); return isLatin(txt(v).ar) ? { ar: `المعتمد: ${x.ar}`, en: x.en } : x; }; // an Arabic cell never starts with a Latin word
    // states: "ok" in place, "part" partly in place (api.<key>Status: "part"), "req" asked for by a requirement but not
    // built yet, "rec" recommended
    const status = (st, rq = []) => (st === "ok" || st === true ? `<span class="pill lo">${t({ ar: "قائم", en: "In place" })}</span>`
      : st === "part" ? `<span class="pill should">${t({ ar: "قائم جزئيًا", en: "Partly in place" })}</span>`
      : st === "req" ? `<span class="pill hi">${t({ ar: "مطلوب", en: "Required" })}</span><br><small>${ids(k, rq)} · ${t({ ar: "لم يُبنَ بعد", en: "not built yet" })}</small>`
      : `<span class="pill md">${t({ ar: "موصى به", en: "Recommended" })}</span>`);
    const reqLead = (rq) => ({ ar: `يطلبه ${ids(k, rq)} ولم يُبنَ بعد؛ `, en: `Required by ${ids(k, rq)}; not built yet. ` });
    const hasUI = SCREENS.length > 0, hasAPI = API.length > 0;
    const prefix = API.length && API.every((a) => /^\/api(\/|$)/.test(a.path)) ? "/api" : null;
    const planned = (s) => s.status === "planned";
    const partOf = (key) => !!key && A[`${key}Status`] === "part"; // the model says the convention is only partly built
    const anyPart = ["versioning", "naming", "auth", "pagination", "errorFormat"].some((x) => A[x] && partOf(x)) || (has("rateLimit") && partOf("rateLimit"));
    const nPlanned = SCREENS.filter(planned).length;
    const plannedTag = plan({ ar: "(مخططة)", en: "(planned)" });

    // ---------------- site map per application: root + screens in rows of 4
    const sitemaps = apps.map((app) => {
      const scr = SCREENS.filter((s) => appKey(s) === t(app));
      const per = Math.min(4, scr.length), bw = 180, rows = Math.ceil(scr.length / per), gap = 26, x0 = (800 - per * bw - (per - 1) * gap) / 2;
      const nodes = [{ id: "root", x: 300, y: 6, w: 200, h: 50, title: app, icon: "globe", color: "ink", ink: "#fff", titleColor: "#fff", iconColor: "#fff", bold: true }];
      const edges = [];
      // screens fill columns; each column hangs from the menu bus, siblings below the first share a rail on its side
      scr.forEach((s, i) => {
        const c = i % per, r = Math.floor(i / per), x = x0 + c * (bw + gap);
        nodes.push({ id: s.id, x: x + (r ? 14 : 0), y: 100 + r * 70, w: bw - (r ? 14 : 0), h: r ? 48 : 56, title: T(s), text: planned(s) ? { ar: `${s.id} · مخططة`, en: `${s.id} · planned` } : s.id, color: r || planned(s) ? "grey" : "brand", dash: planned(s), fs: 11.5 });
        if (!r) edges.push({ from: "root", to: s.id, via: [[400, 78], [x + bw / 2, 78]], fs: "b", ts: "t" });
      });
      for (let c = 0; c < per; c++) {
        const col = scr.filter((_, i) => i % per === c); if (col.length < 2) continue;
        const x = x0 + c * (bw + gap); const last = nodes.find((n) => n.id === col.at(-1).id);
        edges.push({ from: col[0].id, to: last.id, head: "", via: [[x + 6, 156], [x + 6, last.y + 24]], fs: "b", ts: "l" });
      }
      return { app, svg: D.graph({ w: 800, h: 100 + (rows - 1) * 70 + 62, nodes, edges, mirror: true }) };
    });

    // ---------------- wireframes for the two screens with most requirements
    const key = [...SCREENS].sort((a, b) => planned(a) - planned(b) || frOfScreen(b.id).length - frOfScreen(a.id).length).filter((s) => frOfScreen(s.id).length).slice(0, 2);
    const wireframe = (s) => {
      const others = SCREENS.filter((x) => appKey(x) === appKey(s)).slice(0, 6);
      const frs = frOfScreen(s.id).slice(0, 4);
      const nodes = [
        { id: "hdr", x: 0, y: 0, w: 800, h: 38, title: { ar: `${t(P.name)} — ${t(s.app ?? "")}`, en: `${t(P.name)} — ${t(s.app ?? "")}` }, color: "ink", ink: "#fff", titleColor: "#fff", r: 4, align: "start", fs: 12 },
        { id: "nav", x: 0, y: 46, w: 170, h: 52 + others.length * 34, color: "grey", r: 6 },
        ...others.map((o, i) => ({ id: `n${i}`, x: 10, y: 56 + i * 34, w: 150, h: 26, title: T(o), color: o.id === s.id ? "brand" : "grey", fs: 10.5, bold: o.id === s.id })),
        { id: "ttl", x: 190, y: 46, w: 610, h: 40, title: T(s), text: s.id, color: "brand", align: "start", fs: 13, row: true },
        ...frs.map((f, i) => ({ id: `c${i}`, x: 190 + (i % 2) * 310, y: 98 + Math.floor(i / 2) * 92, w: 300, h: 80, shape: "card", title: f.id, text: T(f), color: "sky", align: "start", fs: 10.5 })),
      ];
      const h = Math.max(46 + 52 + others.length * 34, 98 + Math.ceil(frs.length / 2) * 92) + 6;
      nodes.push({ id: "ftr", x: 0, y: h, w: 800, h: 22, title: has("privacyPolicy") ? { ar: "التذييل: الدعم وسياسة الخصوصية", en: "Footer: support and privacy policy" } : { ar: "التذييل: الدعم والتواصل", en: "Footer: support and contact" }, color: "grey", fs: 10, r: 4 });
      return D.graph({ w: 800, h: h + 26, nodes, mirror: true });
    };

    // ---------------- example request: the first POST endpoint (with a table), body from the table it writes
    const posts = API.filter((a) => a.method === "POST");
    const post = posts.find((a) => tablesOf(a).length) ?? posts[0];
    const tbl = post ? tablesOf(post)[0] : null;
    const named = (n) => { const s = String(n).replace(/_?hash$/i, ""); return A.naming === "camelCase" ? s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase()) : A.naming === "snake_case" ? s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase() : s; };
    const sample = (c) => {
      const n = String(c[0]), ty = String(c[1]).toUpperCase();
      if (/email/i.test(n)) return "user@example.com"; if (/phone|mobile/i.test(n)) return "+20 100 000 0000"; if (/password/i.test(n)) return "********"; if (/cents/i.test(n)) return 2500;
      if (keyOf(c).fk || /INT|SERIAL/.test(ty)) return 1; if (/DEC|NUM|FLOAT|DOUBLE|MONEY/.test(ty)) return 10.5; if (/BOOL/.test(ty)) return true;
      if (/TIMESTAMP|DATETIME/.test(ty)) return "2026-03-01T10:00:00Z"; if (/DATE/.test(ty)) return "2026-03-15"; return `sample ${n.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}`;
    };
    // request = client-supplied columns only; the server sets keys, the caller's own id, status, generated numbers,
    // secrets and timestamps, and those appear in the response only
    const cols = tbl ? TABLES[tbl].cols : [];
    const nm = (c) => String(c[0]);
    const stamp = (c) => /(^|_)at$|[a-z]At$/.test(nm(c)) || (/TIMESTAMP|DATETIME/i.test(c[1]) && /^(created|updated|deleted)/i.test(nm(c)));
    const isStatus = (c) => /^(status|state)$|_(status|state)$/i.test(nm(c));
    const generated = (c) => /tracking|reference|(^|_)ref(_|$)|(^|_)no$/i.test(nm(c));
    const secret = (c) => /token|secret|salt/i.test(nm(c));
    const hashed = (c) => /_?hash$/i.test(nm(c));
    const callerTables = post ? [...new Set(rolesOf(post).flatMap((r) => [...tablesOf(`/${r}`), ...tablesOf(`/${actorOf(r)?.en ?? r}`)]))] : [];
    const usesNN = cols.some((c) => keyOf(c).nn);
    const callerFk = (c) => keyOf(c).fk && callerTables.includes(keyOf(c).fk.table);
    const laterFk = (c) => keyOf(c).fk && usesNN && !keyOf(c).nn && !callerFk(c); // nullable link set by a later step
    const client = (c) => (post?.body ? post.body.includes(nm(c)) : !keyOf(c).pk && !stamp(c) && !isStatus(c) && !generated(c) && !secret(c) && !callerFk(c) && !laterFk(c));
    const defaultOf = (c) => { const m = /defaults? to ([^\s.;,()]+)/i.exec(String(txt(c[3] ?? "").en ?? "")); if (!m) return undefined; const v = m[1];
      return /now/i.test(v) ? "2026-03-01T10:00:00Z" : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : /^(true|false)$/i.test(v) ? /true/i.test(v) : v; };
    const machine = (STATES ?? []).find((s) => s.entity === tbl);
    const statusVal = (c) => defaultOf(c) ?? (machine ? (machine.states.find((s) => s.id === machine.initial)?.en ?? machine.initial) : "ACTIVE");
    const body = cols.length ? Object.fromEntries(cols.filter(client).map((c) => [named(c[0]), sample(c)])) : { field: "value" };
    const pkName = named(cols.find((c) => keyOf(c).pk)?.[0] ?? "id");
    const created = cols.find((c) => stamp(c) && (/^created/i.test(nm(c)) || /now/i.test(String(txt(c[3] ?? "").en ?? ""))));
    const serverCols = post?.body ? [] : cols.filter((c) => !keyOf(c).pk && (generated(c) || callerFk(c) || isStatus(c) || c === created));
    const response = Object.fromEntries([[pkName, 101],
      ...cols.filter((c) => generated(c) && !post?.body).map((c) => [named(c[0]), `TRK-${String(101).padStart(6, "0")}`]),
      ...Object.entries(body).filter(([n]) => !cols.some((c) => (hashed(c) || secret(c)) && named(c[0]) === n)),
      ...serverCols.filter(callerFk).map((c) => [named(c[0]), 1]),
      ...serverCols.filter(isStatus).map((c) => [named(c[0]), statusVal(c)]),
      ...(created ? [[named(created[0]), "2026-03-01T10:00:00Z"]] : [])]);
    const authHint = A.auth ? txt(A.auth).en : "";
    const authHeader = !post || rolesOf(post).includes("public") ? "" : /cookie|session/i.test(authHint) ? "Cookie: <session cookie>\n" : /bearer|jwt|token|authori[sz]ation/i.test(authHint) ? "Authorization: Bearer <token>\n" : "";
    const pre = (s) => `<pre class="code" dir="ltr" style="direction:ltr;text-align:left;font:8.6pt/1.45 Consolas,monospace;background:#f6f7f9;border:1px solid #d9dee7;border-radius:2mm;padding:2.5mm 3.5mm;white-space:pre-wrap;break-inside:avoid">${k.esc(s)}</pre>`;

    // ---------------- status codes: only those this API can meet; in place only when the model records them
    const codesBuilt = (A.statusCodes ?? []).map(String);
    const codeReq = (c) => FR.concat(NFR).filter((r) => new RegExp(`\\b(?:HTTP|status(?: code)?|answers?|returns?|responds? with|code)\\s+${c}\\b|\\(${c}\\)`, "i").test(reqText(r))).map((r) => r.id);
    const isProtected = API.some((a) => !rolesOf(a).includes("public"));
    const writes = API.some((a) => /POST|PUT|PATCH/.test(a.method));
    const CODES = [
      ["200", { ar: "نجح الطلب وأُعيدت البيانات", en: "Success; data returned" }, hasAPI],
      ["201", { ar: "أُنشئ سجل جديد", en: "A new record was created" }, API.some((a) => a.method === "POST")],
      ["204", { ar: "نجح الطلب بلا محتوى (مثل الحذف)", en: "Success with no content (e.g. delete)" }, API.some((a) => a.method === "DELETE") || codeReq("204").length > 0],
      ["400", { ar: "طلب غير صالح الصيغة", en: "Malformed request" }, writes || API.some((a) => /[?{:]/.test(a.path))],
      ["401", { ar: "لم يُرسل رمز دخول صالح أو انتهت الجلسة", en: "No valid credentials, or the session has expired" }, isProtected],
      ["403", { ar: "الطالب معروف لكن دوره لا يسمح", en: "Authenticated, but the role does not allow it" }, isProtected],
      ["404", has("ownershipChecks") ? { ar: "السجل غير موجود أو لا يخص المستخدم", en: "Record not found or not the user's own" } : { ar: "السجل غير موجود", en: "Record not found" }, API.some((a) => /[{:]/.test(a.path))],
      ["409", { ar: "تعارض مع الحالة الحالية (مثل تكرار أو انتقال غير مسموح)", en: "Conflict with the current state (e.g. a duplicate or a transition not allowed)" }, writes || API.some((a) => a.method === "DELETE")],
      ["422", { ar: "فشل التحقق من الحقول", en: "Field validation failed" }, writes],
      ["429", { ar: "تجاوز حد الطلبات", en: "Request limit exceeded" }, has("rateLimit") || reqIds("rateLimit").length > 0 || codeReq("429").length > 0],
      ["500", { ar: "خطأ داخلي؛ لا تُكشف تفاصيله للمستخدم", en: "Internal error; details are not shown to the user" }, hasAPI],
    ];

    // ---------------- API catalogue in tables of ≤ 25 endpoints
    const apiChunks = []; for (let i = 0; i < API.length; i += 25) apiChunks.push(API.slice(i, i + 25));

    // ---------------- external interfaces
    const comps = P.architecture?.components ?? [], links = P.architecture?.links ?? [];
    const extComps = comps.filter((c) => c.external);
    const extActors = ACTORS.filter((a) => a.kind === "system");
    const extCount = () => Math.max(extComps.length, extActors.length);
    const extAdvice = plan({ ar: "ويُوصى بأن يُستدعى كل نظام خارجي من الخادم فقط، بمهلة محددة وإعادة محاولة، وأن يُسجَّل كل إخفاق دون أن يوقف العملية الأساسية.", en: "Recommended: call each one from the server only, with a timeout and retries, and log every failure without stopping the main operation." });

    const PRINCIPLES = [
      [{ ar: "الاتساق", en: "Strive for consistency" }, { ar: `تخطيط واحد وألوان ومصطلحات واحدة في ${SCREENS.length} شاشة`, en: `One layout, palette and vocabulary across all ${SCREENS.length} screens` }],
      [{ ar: "اختصارات للمستخدم المتكرر", en: "Shortcuts for frequent users" }, { ar: "بحث مباشر وروابط سريعة لأكثر المهام تكرارًا", en: "Direct search and quick links for the most frequent tasks" }],
      [{ ar: "تغذية راجعة مفيدة", en: "Informative feedback" }, { ar: "مؤشر تحميل ورسالة نجاح أو خطأ لكل إجراء", en: "A loading indicator and a success or error message for every action" }],
      [{ ar: "حوارات لها نهاية واضحة", en: "Dialogues that yield closure" }, { ar: "كل عملية متعددة الخطوات تنتهي بشاشة تأكيد", en: "Every multi-step task ends on a confirmation screen" }],
      [{ ar: "منع الأخطاء", en: "Prevent errors" }, asBuilt("inputValidation",
        { ar: "التحقق من المدخلات في الواجهة والخادم بالقواعد نفسها", en: "Inputs validated in the browser and on the server with the same rules" },
        { ar: "يُوصى بالتحقق من المدخلات في الواجهة والخادم بالقواعد نفسها", en: "Recommended: validate inputs in the browser and on the server with the same rules" })],
      [{ ar: "سهولة التراجع", en: "Easy reversal of actions" }, { ar: "تأكيد قبل الحذف وإمكان الإلغاء حيث أمكن", en: "Confirmation before deletion and undo where possible" }],
      [{ ar: "إحساس المستخدم بالتحكم", en: "Keep users in control" }, { ar: "لا انتقال أو حفظ مفاجئ دون فعل من المستخدم", en: "No navigation or saving the user did not trigger" }],
      [{ ar: "تقليل عبء الذاكرة", en: "Reduce short-term memory load" }, { ar: "عرض الخيارات بدل تذكرها، وحفظ المدخلات عند الرجوع", en: "Show options instead of recalling them; keep inputs when going back" }],
    ];

    // the parts this system really has, for the opening sentence
    const parts = [
      hasUI && { ar: `واجهة المستخدم في ${apps.length === 1 ? "تطبيق واحد" : arN(apps.length, "تطبيق", "تطبيقات", "تطبيقًا")} ${SCREENS.length === 1 ? "بشاشة واحدة" : `بإجمالي ${arN(SCREENS.length, "شاشة", "شاشات")}`}${nPlanned ? ` (منها ${nPlanned} مخططة لم تُبنَ بعد)` : ""}`,
        en: `the user interface across ${apps.length === 1 ? "one application" : `${apps.length} applications`} with ${SCREENS.length === 1 ? "one screen" : `${SCREENS.length} screens in total`}${nPlanned ? ` (${nPlanned} of them planned, not built yet)` : ""}` },
      hasAPI && { ar: `الواجهة البرمجية ${API.length === 1 ? "بنقطة واحدة" : `بإجمالي ${arN(API.length, "نقطة", "نقاط", "نقطة")}`}`, en: `the programming interface with ${API.length === 1 ? "one endpoint" : `${API.length} endpoints`}` },
      extCount() && { ar: "الواجهات مع الأنظمة الخارجية", en: "the interfaces to external systems" },
    ].filter(Boolean);
    const joinParts = (lang) => { const xs = parts.map((x) => x[lang]); return xs.length < 2 ? xs.join("") : lang === "ar" ? `${xs.slice(0, -1).join("، ")}، و${xs.at(-1)}` : `${xs.slice(0, -1).join(", ")}${xs.length > 2 ? "," : ""} and ${xs.at(-1)}`; };

    return [
      k.p({
        ar: `يصف هذا الفصل واجهات النظام: ${joinParts("ar")}.${!hasUI && hasAPI ? " ولا تتضمن هذه الوثيقة شاشات لواجهة مستخدم، فالواجهة الخارجية للنظام هي واجهته البرمجية: نقاطها، وآلية الدخول والصلاحيات، ورموز الحالة، وردود الخطأ." : ""}`,
        en: `This chapter describes the system's interfaces: ${joinParts("en")}.${!hasUI && hasAPI ? " This document covers no user-interface screens, so the system's external interface is its programming interface: its endpoints, authentication and authorisation, status codes and error responses." : ""}`,
      }),

      ...(hasUI ? [
      k.section({ ar: "مبادئ تصميم واجهة المستخدم", en: "User interface design principles" }),
      k.p({
        ar: "تتبع الواجهة القواعد الذهبية الثماني لتصميم الواجهات (Shneiderman)، ويبين الجدول كيف تُطبق كل قاعدة في هذا النظام.",
        en: "The interface follows Shneiderman's eight golden rules of interface design; the table shows how each rule is applied in this system.",
      }),
      k.table({
        caption: { ar: "قواعد تصميم الواجهة وتطبيقها", en: "Interface design rules and their application" }, id: "c7-principles", cls: "small", widths: ["34%", "66%"],
        head: [{ ar: "القاعدة", en: "Rule" }, { ar: "التطبيق في النظام", en: "Application in the system" }],
        rows: PRINCIPLES.map(([a, b]) => [t(a), t(b)]),
      }),

      k.section({ ar: "الهوية البصرية", en: "Visual identity" }),
      k.p({
        ar: "تقوم الواجهة على لونين للعلامة ومجموعة ألوان محايدة للنصوص والخطوط والخلفيات. ويُحسب تباين كل لون مع خلفيته وفق معيار WCAG: نسبة 4.5:1 على الأقل للنص العادي و3:1 للنص الكبير وعناصر الواجهة.",
        en: "The interface rests on two brand colours and a set of neutrals for text, lines and backgrounds. Each colour's contrast with its background is checked against WCAG: at least 4.5:1 for body text and 3:1 for large text and interface elements.",
      }),
      D.fig("c7-palette", `<div style="display:flex;gap:4mm;justify-content:center;margin:2mm 0">${[[accent, { ar: "اللون الرئيسي", en: "Primary" }], [accent2, { ar: "اللون الثانوي", en: "Secondary" }], ["#1f2430", { ar: "النص", en: "Text" }], ["#5d6576", { ar: "النص الثانوي", en: "Muted text" }], ["#d9dee7", { ar: "الخطوط", en: "Lines" }], ["#f4f6f9", { ar: "الخلفية", en: "Background" }]].map(([c, n]) => `<div style="text-align:center;width:24mm"><div style="height:16mm;border-radius:2mm;background:${c};border:1px solid #d9dee7"></div><div style="font-size:9pt;margin-top:1mm"><b>${t(n)}</b><br><span dir="ltr">${c}</span></div></div>`).join("")}</div>`,
        { caption: { ar: "لوحة ألوان الواجهة", en: "Interface colour palette" } }),
      k.table({
        caption: { ar: "تباين الألوان وفق WCAG", en: "Colour contrast against WCAG" }, id: "c7-contrast", widths: ["34%", "22%", "22%", "22%"],
        head: [{ ar: "الاستخدام", en: "Use" }, { ar: "الألوان", en: "Colours" }, { ar: "نسبة التباين", en: "Contrast ratio" }, { ar: "النتيجة", en: "Result" }],
        rows: [
          [{ ar: "نص أبيض على اللون الرئيسي", en: "White text on primary" }, accent, "#ffffff", 4.5],
          [{ ar: "نص أبيض على اللون الثانوي", en: "White text on secondary" }, accent2, "#ffffff", 4.5],
          [{ ar: "النص على الخلفية", en: "Text on background" }, "#1f2430", "#f4f6f9", 4.5],
          [{ ar: "النص الثانوي على الأبيض", en: "Muted text on white" }, "#5d6576", "#ffffff", 4.5],
        ].map(([u, a, b, min]) => { const r = cr(a, b); return [t(u), cell(`${a} / ${b}`), cell(`${r} : 1`), r >= min ? t({ ar: "مستوفٍ (AA)", en: "Pass (AA)" }) : `<span class="crit">${t({ ar: "غير مستوفٍ", en: "Fail" })}</span>`]; }),
      }),

      k.section({ ar: "هيكل التنقل وخرائط الشاشات", en: "Navigation structure and site maps" }),
      k.p({
        ar: `تبين خريطة الشاشات (Site map) لكل تطبيق الشاشات التي يصل إليها المستخدم من القائمة الرئيسية.${nPlanned ? " والمربعات المتقطعة شاشات مخططة لم تُبنَ بعد." : ""}`,
        en: `The site map of each application shows the screens reachable from its main menu.${nPlanned ? " Dashed boxes are planned screens that are not built yet." : ""}`,
      }),
      ...sitemaps.map((s, i) => D.fig(`c7-sitemap-${i + 1}`, s.svg, { caption: { ar: `خريطة شاشات ${t(s.app)}`, en: `Site map — ${s.app.en ?? t(s.app)}` } })),

      k.section({ ar: "قائمة الشاشات", en: "Screen inventory" }),
      k.table({
        caption: { ar: "قائمة الشاشات والمتطلبات التي تخدمها", en: "Screen inventory and the requirements each serves" }, id: "c7-screens", cls: "small", widths: ["9%", "20%", "25%", "24%", "22%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "التطبيق", en: "Application" }, { ar: "الشاشة", en: "Screen" }, { ar: "المتطلبات", en: "Requirements" }, { ar: "المستخدمون", en: "Users" }],
        rows: SCREENS.map((s) => [L(s.id), t(s.app ?? ""), planned(s) ? `${t(T(s))} ${t(plannedTag)}` : t(T(s)), ids(k, frOfScreen(s.id).map((f) => f.id)) || "—", actorsOfScreen(s.id).map((a) => t(T(a))).join(ar ? "، " : ", ") || "—"]),
      }),

      ...(key.length ? [
        k.section({ ar: "المخططات الهيكلية للشاشات الرئيسية", en: "Wireframes of key screens" }),
        k.p({
          ar: "المخطط الهيكلي (Wireframe) رسم منخفض الدقة يحدد مواضع عناصر الشاشة قبل التصميم المرئي: الشريط العلوي، والتنقل، والمحتوى الذي يخدم كل متطلب. وهذه مخططات أكثر الشاشات ارتباطًا بالمتطلبات.",
          en: "A wireframe is a low-fidelity drawing that fixes where a screen's elements go before visual design: the header, the navigation and the content serving each requirement. These are the wireframes of the screens linked to the most requirements.",
        }),
        ...key.map((s, i) => D.fig(`c7-wf-${i + 1}`, wireframe(s), { caption: { ar: `المخطط الهيكلي لشاشة ${t(T(s))} (${s.id})`, en: `Wireframe — ${s.en} (${s.id})` } })),
      ] : []),

      k.section({ ar: "التصميم المتجاوب وإتاحة الوصول", en: "Responsive design and accessibility" }),
      k.table({
        caption: { ar: "نقاط التحول في التصميم المتجاوب", en: "Responsive breakpoints" }, id: "c7-breakpoints", widths: ["22%", "22%", "56%"],
        head: [{ ar: "الجهاز", en: "Device" }, { ar: "العرض", en: "Width" }, { ar: "التخطيط", en: "Layout" }],
        rows: [
          [{ ar: "هاتف", en: "Phone" }, "360–767 px", { ar: "عمود واحد، وقائمة منسدلة، وأزرار لا يقل ارتفاعها عن 44 بكسل", en: "One column, collapsible menu, touch targets at least 44 px high" }],
          [{ ar: "جهاز لوحي", en: "Tablet" }, "768–1023 px", { ar: "عمودان، وقائمة جانبية قابلة للطي", en: "Two columns, collapsible side menu" }],
          [{ ar: "حاسوب", en: "Desktop" }, "≥ 1024 px", { ar: "التخطيط الكامل بقائمة جانبية ثابتة وجداول عريضة", en: "Full layout with a fixed side menu and wide tables" }],
        ].map(([a, b, c]) => [t(a), cell(b), t(c)]),
      }),
      k.checklist([
        { ar: "كل صورة لها نص بديل، وكل حقل له تسمية مرئية مرتبطة به", en: "Every image has alternative text and every field a visible, linked label" },
        { ar: "يمكن تشغيل كل الوظائف بلوحة المفاتيح مع إطار تركيز ظاهر", en: "Every function works from the keyboard with a visible focus ring" },
        { ar: "لا تُنقل المعلومة باللون وحده (الأخطاء لها نص وأيقونة)", en: "Colour is never the only carrier of meaning (errors have text and an icon)" },
        { ar: "تباين النصوص 4.5:1 على الأقل", en: "Text contrast is at least 4.5:1" },
        { ar: "تعمل الصفحات عند تكبير النص إلى 200% دون فقد محتوى", en: "Pages work at 200% text zoom without losing content" },
        { ar: "رسائل الخطأ تُعلن لقارئ الشاشة وتشرح طريقة التصحيح", en: "Error messages are announced to screen readers and explain how to fix the input" },
      ], { caption: { ar: "قائمة فحص إتاحة الوصول (WCAG 2.2 مستوى AA)", en: "Accessibility checklist (WCAG 2.2 level AA)" } }),
      ...((k.config?.languages ?? []).includes("ar") ? [
        k.sub({ ar: "دعم العربية والاتجاه من اليمين إلى اليسار", en: "Arabic and right-to-left support" }),
        k.list([
          { ar: "يُضبط اتجاه الصفحة واللغة على مستوى المستند، وتُستخدم الخصائص المنطقية (start وend) بدل اليسار واليمين", en: "Page direction and language are set on the document, and logical properties (start/end) replace left/right" },
          { ar: "تنعكس الأيقونات الاتجاهية (الأسهم والرجوع) ولا تنعكس الشعارات والأرقام والرموز", en: "Directional icons (arrows, back) are mirrored; logos, numbers and codes are not" },
          { ar: "تُعزل الرموز والأرقام والروابط اللاتينية داخل النص العربي حتى لا يختل ترتيبها", en: "Latin codes, numbers and links inside Arabic text are isolated so their order is kept" },
          plan({ ar: "يُوصى بأن يطابق البحث صور الهمزة والتاء المربوطة والألف المقصورة", en: "Recommended: search matches hamza, taa marbuta and alef maqsura variants" }),
          plan({ ar: "يُوصى باختبار كل شاشة باللغتين وعلى الهاتف قبل القبول", en: "Recommended: test every screen in both languages and on a phone before acceptance" }),
        ]),
      ] : []),

      k.section({ ar: "حالات الواجهة والرسائل", en: "Interface states and messages" }),
      k.p({
        ar: "لكل شاشة حالات غير الحالة الطبيعية يجب تصميمها صراحة؛ ويحدد الجدول الرسالة المعروضة في كل حالة وسببها وما يفعله المستخدم.",
        en: "Every screen has states besides the normal one that must be designed explicitly; the table gives the message shown in each, its cause and what the user does.",
      }),
      k.messages([
        [{ ar: "جارٍ التحميل…", en: "Loading…" }, { ar: "انتظار رد الخادم", en: "Waiting for the server" }, { ar: "هيكل مؤقت للمحتوى؛ لا يلزم فعل", en: "A content skeleton is shown; no action needed" }],
        [{ ar: "لا توجد نتائج بعد", en: "Nothing here yet" }, { ar: "قائمة فارغة", en: "An empty list" }, { ar: "زر يقود إلى أول إجراء مفيد", en: "A button leads to the first useful action" }],
        [{ ar: "تحقق من الحقول المحددة", en: "Please check the highlighted fields" }, { ar: "مدخلات غير صالحة", en: "Invalid input" }, { ar: "تصحيح الحقل المشار إليه بجانبه", en: "Fix the field marked next to it" }],
        [{ ar: "انتهت الجلسة، سجّل الدخول مرة أخرى", en: "Your session has ended. Please sign in again" }, { ar: "الجلسة منتهية أو غير صالحة", en: "Expired or invalid session" }, { ar: "تسجيل الدخول ثم العودة إلى الصفحة نفسها", en: "Sign in and return to the same page" }],
        [{ ar: "ليست لديك صلاحية لهذا الإجراء", en: "You do not have permission for this action" }, { ar: "الدور لا يسمح بالإجراء", en: "The role does not allow the action" }, { ar: "التواصل مع المسؤول", en: "Contact the administrator" }],
        [{ ar: "تعذر الاتصال، حاول مرة أخرى", en: "Could not connect. Try again" }, { ar: "انقطاع الشبكة أو خطأ في الخادم", en: "Network loss or server error" }, { ar: "زر إعادة المحاولة؛ تبقى المدخلات محفوظة", en: "Retry button; inputs are kept" }],
        [{ ar: "تم الحفظ بنجاح", en: "Saved" }, { ar: "اكتمل الإجراء", en: "The action completed" }, { ar: "لا يلزم فعل", en: "No action needed" }],
      ], { caption: { ar: "حالات الواجهة والرسائل", en: "Interface states and messages" } }),
      ] : []),

      ...(hasAPI ? [
      k.section({ ar: "مواصفات الواجهة البرمجية", en: "API specification" }),
      k.p({
        ar: `${hasUI ? "تتبادل الواجهة والخادم البيانات" : "تستدعي التطبيقات العميلة النظام"} عبر واجهة برمجية بأسلوب REST وصيغة JSON${has("https") ? " فوق HTTPS" : ""}. ويلخص الجدول الأول اصطلاحاتها: القائم منها${anyPart ? "، والقائم جزئيًا" : ""}، والمطلوب في المتطلبات ولم يُبنَ بعد، والموصى به؛ ويليه فهرس النقاط (${API.length === 1 ? "نقطة واحدة" : arN(API.length, "نقطة", "نقاط", "نقطة")}) بمستوى الصلاحية المطلوب لكل منها.`,
        en: `${hasUI ? "The client and the server exchange data" : "Client applications call the system"} through a REST API with JSON${has("https") ? " over HTTPS" : ""}. The first table summarises its conventions: those in place${anyPart ? ", those partly in place" : ""}, those a requirement asks for that are not built yet, and those recommended; the catalogue of ${API.length === 1 ? "the endpoint" : `all ${API.length} endpoints`} with the authorisation each requires follows.`,
      }),
      k.table({
        caption: { ar: "اصطلاحات الواجهة البرمجية", en: "API conventions" }, id: "c7-api-conventions", cls: "small", widths: ["22%", "60%", "18%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "الاصطلاح", en: "Convention" }, { ar: "الحالة", en: "Status" }],
        // [label, in place?, convention as built, recommendation, requirement key]
        rows: [
          [{ ar: "العنوان الأساسي", en: "Base path" }, !!prefix, prefix && { ar: `جميع المسارات تبدأ بـ${L(prefix)}`, en: `All paths start with ${prefix}` },
            { ar: `يُوصى بمسار أساسي موحد لكل النقاط (مثل ${L("/api")})`, en: "Recommended: one base path for every endpoint (such as /api)" }, null],
          [{ ar: "الإصدارات", en: "Versioning" }, !!A.versioning, A.versioning && evCell(A.versioning),
            { ar: `يُوصى بإضافة رقم إصدار إلى المسار ${L("(/api/v2)")} قبل أول تغيير يكسر التوافق`, en: "Recommended: add a version segment (/api/v2) before the first breaking change" }, "versioning"],
          [{ ar: "أسماء الحقول", en: "Field names" }, !!A.naming, A.naming && { ar: `طلبات وردود ${L("JSON")} بترميز ${L("UTF-8")}، وأسماء الحقول بنمط ${L(A.naming)}`, en: `JSON requests and responses in UTF-8; field names in ${A.naming}` },
            { ar: `يُوصى بنمط واحد لأسماء الحقول في كل الطلبات والردود (مثل ${L("camelCase")})`, en: "Recommended: one naming style for the fields of every request and response (such as camelCase)" }, "naming"],
          [{ ar: "الهوية", en: "Authentication" }, !!A.auth, A.auth && evCell(A.auth),
            { ar: "يُوصى بآلية دخول واحدة لكل النقاط المحمية (جلسة أو رمز يصدر عند تسجيل الدخول)", en: "Recommended: one sign-in mechanism for every protected endpoint (a session or a token issued at sign-in)" }, "auth"],
          [{ ar: "الترقيم", en: "Pagination" }, !!A.pagination, A.pagination && { ar: `القوائم ترجع صفحات (${L(A.pagination)})`, en: `Lists are returned in pages (${A.pagination})` },
            { ar: `يُوصى بإرجاع القوائم صفحات ${L("(?page=1&limit=20)")} ومعها العدد الكلي`, en: "Recommended: return lists in pages (?page=1&limit=20) with the total count" }, "pagination"],
          [{ ar: "الأخطاء", en: "Errors" }, !!A.errorFormat, A.errorFormat && evCell(A.errorFormat),
            { ar: "يُوصى بصيغة واحدة للخطأ في كل النقاط (رمز ورسالة وأخطاء الحقول)", en: "Recommended: one error shape for every endpoint (code, message and field errors)" }, "errorFormat"],
          [{ ar: "التواريخ", en: "Dates" }, false, null,
            hasUI ? { ar: `يُوصى بصيغة ${L("ISO 8601")} بالتوقيت العالمي، وعرضها بالتوقيت المحلي في الواجهة`, en: "Recommended: ISO 8601 in UTC, shown in local time in the interface" }
              : { ar: `يُوصى بصيغة ${L("ISO 8601")} بالتوقيت العالمي، ويحوّلها العميل إلى توقيته المحلي`, en: "Recommended: ISO 8601 in UTC, converted to local time by the client" }, "dates"],
          [{ ar: "الحد من الطلبات", en: "Rate limiting" }, has("rateLimit"),
            evidenceOf("rateLimit") ? { ar: `حد للطلبات: ${ev(evidenceOf("rateLimit")).ar}، ويُرد بالرمز ${L("429")} عند تجاوزه`, en: `A request limit: ${evidenceOf("rateLimit").en}; exceeding it returns 429` }
              : { ar: `حد للطلبات، ويُرد بالرمز ${L("429")} عند تجاوزه`, en: "A request limit; exceeding it returns 429" },
            { ar: `يُوصى بحد لكل مستخدم وعنوان على الدخول ونقاط الكتابة، مع الرد بالرمز ${L("429")}`, en: "Recommended: a limit per user and address on sign-in and write endpoints, answering 429" }, "rateLimit"],
        ].map(([a, ok, fact, rec, key]) => {
          if (ok) return [t(a), t(key === "rateLimit" ? asBuilt("rateLimit", fact) : fact), status(partOf(key) ? "part" : "ok")];
          const rq = key ? reqIds(key) : [];
          return rq.length ? [t(plan(a)), t(plan({ ar: reqLead(rq).ar + rec.ar, en: reqLead(rq).en + rec.en })), status("req", rq)] : [t(plan(a)), t(plan(rec)), status("rec")]; // not built: the row is a plan, label included
        }),
      }),
      k.table({
        caption: { ar: "مستويات الصلاحية في الواجهة البرمجية", en: "Authorisation levels of the API" }, id: "c7-auth", cls: "small", widths: ["30%", "50%", "20%"],
        head: [{ ar: "المستوى", en: "Level" }, { ar: "المعنى", en: "Meaning" }, { ar: "عدد النقاط", en: "Endpoints" }],
        rows: auths.map((r) => [roleLevel(r), roleMeaning(r), String(API.filter((x) => rolesOf(x).includes(r)).length)]),
      }),
      ...apiChunks.map((ch, i) => k.table({
        caption: apiChunks.length > 1 ? { ar: `فهرس نقاط الواجهة البرمجية (${i + 1} من ${apiChunks.length})`, en: `API endpoint catalogue (${i + 1} of ${apiChunks.length})` } : { ar: "فهرس نقاط الواجهة البرمجية", en: "API endpoint catalogue" },
        id: `c7-api-${i + 1}`, cls: "xs", widths: ["6%", "11%", "35%", "28%", "20%"],
        head: ["#", { ar: "الطريقة", en: "Method" }, { ar: "المسار", en: "Path" }, { ar: "الغرض", en: "Purpose" }, { ar: "الصلاحية", en: "Auth" }],
        rows: ch.map((a, j) => [String(i * 25 + j + 1), cell(a.method), cell(a.path), t(T(a)), rolesCell(a)]),
      })),
      k.sub({ ar: "رموز الحالة وصيغة الخطأ", en: "Status codes and error format" }),
      k.p({
        ar: `الرموز الموسومة «قائم» ثابتة في الكود المصدري؛ وبقية الرموز هي الاستخدام الموصى به، أو المطلوب في متطلب لم يُبنَ بعد${codesBuilt.length ? "" : "، إذ لا يسجل نموذج المشروع بعد الرموز التي يردها الكود"}.`,
        en: `Codes marked In place are confirmed in the source code; the others are recommended, or required by a requirement that is not built yet${codesBuilt.length ? "" : " (the project model does not yet record which codes the code returns)"}.`,
      }),
      k.table({
        caption: { ar: "رموز حالة HTTP", en: "HTTP status codes" }, id: "c7-status", cls: "small", widths: ["12%", "64%", "24%"],
        head: [{ ar: "الرمز", en: "Code" }, { ar: "المعنى", en: "Meaning" }, { ar: "الحالة", en: "Status" }],
        rows: CODES.filter(([, , show]) => show).map(([c, m]) => {
          const ok = codesBuilt.includes(c) || (c === "429" && has("rateLimit")), rq = [...new Set([...codeReq(c), ...(c === "429" ? reqIds("rateLimit") : [])])];
          return ok ? [cell(c), t(c === "429" ? asBuilt("rateLimit", m) : m), status("ok")] : [t(plan(cell(c))), t(plan(m)), status(rq.length ? "req" : "rec", rq)];
        }),
      }),
      A.errorFormat
        ? k.p({ ar: `وتُعاد الأخطاء بصيغة واحدة: ${t(ev(A.errorFormat))}.`, en: `Errors are returned in one shape: ${t(ev(A.errorFormat))}.` })
        : k.p(plan({ ar: `${reqIds("errorFormat").length ? reqLead(reqIds("errorFormat")).ar : ""}يُوصى بأن تُعاد كل الأخطاء بصيغة واحدة يستطيع العميل قراءتها وعرضها بجانب الحقل المعني، مثل:`, en: `${reqIds("errorFormat").length ? reqLead(reqIds("errorFormat")).en : ""}Recommended: return every error in one shape the client can read and show next to the field concerned, for example:` })),
      A.errorFormat ? "" : pre(JSON.stringify({ error: { code: "VALIDATION_FAILED", message: "Some fields are invalid", fields: { [Object.keys(body)[0] ?? "field"]: "This field is required" } } }, null, 2)),
      ...(post ? [
        k.sub({ ar: "مثال طلب ورد", en: "Request and response example" }),
        k.p({
          ar: `مثال لطلب ${L(`${post.method} ${post.path}`)} (${t(T(post))}) ورده، بـ${t(illustrative)}${tbl ? `. يحمل الطلب الحقول التي يرسلها العميل من الجدول ${L(tbl)}${serverCols.length ? `، أما الأعمدة التي يضبطها الخادم (${serverCols.map((c) => L(named(c[0]))).join("، ")}) فتظهر في الرد وحده` : ""}` : ""}.`,
          en: `An example of ${post.method} ${post.path} (${lcFirst(post.en)}) and its response, with ${t(illustrative)}${tbl ? `. The request carries the fields the client supplies from the ${tbl} table${serverCols.length ? `; the columns the server sets (${serverCols.map((c) => named(c[0])).join(", ")}) appear only in the response` : ""}` : ""}.`,
        }),
        pre(`${post.method} ${post.path} HTTP/1.1\n${authHeader}Content-Type: application/json\n\n${JSON.stringify(body, null, 2)}`),
        pre(`HTTP/1.1 201 Created\nContent-Type: application/json\n\n${JSON.stringify(response, null, 2)}`),
      ] : []),
      ] : []),

      ...(extComps.length || extActors.length ? [
        k.section({ ar: "الواجهات الخارجية", en: "External interfaces" }),
        k.p({
          ar: `يتكامل النظام مع ${extCount() === 1 ? "نظام خارجي واحد" : arN(extCount(), "نظام خارجي", "أنظمة خارجية", "نظامًا خارجيًا")}. ${t(extAdvice)}`,
          en: `The system integrates with ${extCount()} external system${extCount() > 1 ? "s" : ""}. ${t(extAdvice)}`,
        }),
        extComps.length ? D.fig("c7-external", D.graph({
          w: 800, h: 40 + extComps.length * 70,
          nodes: [{ id: "sys", x: 40, y: (40 + extComps.length * 70) / 2 - 40, w: 240, h: 80, title: P.name, icon: "server", color: "brand", bold: true },
            ...extComps.map((c, i) => ({ id: c.id, x: 520, y: 20 + i * 70, w: 240, h: 54, title: T(c), icon: c.icon, color: "lav", dash: true }))],
          edges: extComps.map((c) => { const l = links.find(([a, b]) => a === c.id || b === c.id); return { from: "sys", to: c.id, label: l?.[2] ? "\u2066" + l[2] + "\u2069" : "" }; }),
          mirror: true,
        }), { caption: { ar: "الأنظمة الخارجية المتكاملة مع النظام", en: "External systems integrated with the system" } }) : "",
        k.table({
          caption: { ar: "الواجهات الخارجية", en: "External interfaces" }, id: "c7-external-table", cls: "small", widths: ["26%", "18%", "56%"],
          head: [{ ar: "النظام الخارجي", en: "External system" }, { ar: "البروتوكول", en: "Protocol" }, { ar: "الغرض", en: "Purpose" }],
          rows: (extComps.length ? extComps : extActors).map((c) => {
            const l = links.find(([a, b]) => a === c.id || b === c.id); const act = extActors.find((a) => a.en.toLowerCase() === c.en.toLowerCase() || a.en.toLowerCase().includes(c.en.toLowerCase().split(" ")[0]));
            return [t(T(c)), l?.[2] ? cell(l[2]) : "—", act?.desc ? t(act.desc) : "—"];
          }),
        }),
      ] : []),
      chap(k, "16-security-ethics") ? k.note({ ar: `تُفصَّل ضوابط حماية الواجهة البرمجية، القائم منها والموصى به، في ${chap(k, "16-security-ethics")}.`, en: `The API protection controls, those in place and those recommended, are detailed in ${chap(k, "16-security-ethics")}.` }) : "",
    ];
  },
};
