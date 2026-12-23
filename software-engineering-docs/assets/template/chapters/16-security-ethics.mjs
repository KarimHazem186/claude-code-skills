// Chapter 16 — Security, privacy and professional ethics. Built from PROJECT.architecture (trust boundaries), API.auth
// (access levels), TABLES (asset and personal-data inventory, by column name), NFR (security / legal), TESTS (security tests),
// ACTORS and PROJECT.features (payments / AI / personal-data sections appear only when the project has them).
// As built: every control (password hashing, ownership checks, rate limits, input validation, audit log, HTTPS, privacy
// rights) is stated as in place only when PRACTICES holds its evidence; otherwise it is listed as recommended.
// A writer customises: the column-name word lists below if the schema uses other names, the STRIDE examples if the
// project has threats specific to its domain, and the licence checklist once the third-party components are known.
import { makeDiag } from "../diag.mjs";
import { ACTORS, API, NFR, PROJECT as P, SCREENS, TABLES, TESTS } from "../data/model.mjs";
import { arN, asBuilt, authOf, chap, evidenceOf, has, ids, lcFirst, NFRCAT, plan, T } from "./_lib.mjs";

// Column names are read as words (snake_case and camelCase split), so "capacity" never matches "city" and "passport"
// is not a password. secret: must never be readable (passwords and codes are hashed; tokens and keys are random and
// never returned); personal: identifies a person. A bare "name" is personal only in a person-like table.
const words = (c) => String(c).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const PASSWORD = ["password", "passwd", "pass", "pwd", "pin", "otp", "passcode"];
const TOKEN = ["token", "secret", "apikey"];
const PERSONAL = ["email", "phone", "mobile", "tel", "whatsapp", "address", "birth", "birthday", "birthdate", "dob", "national", "nid", "passport", "gender", "avatar", "photo", "location", "lat", "lng", "latitude", "longitude", "ip", "salary", "iban", "card"];
const CONTACT = ["email", "phone", "mobile", "birth", "birthday", "birthdate", "dob", "national", "passport"];
const isPassword = (c) => words(c).some((w) => PASSWORD.includes(w));
const isToken = (c) => !isPassword(c) && (words(c).some((w) => TOKEN.includes(w)) || /(^|_)(api|private|secret|access|refresh)_key$/.test(words(c).join("_")));
const isName = (c) => { const w = words(c); return w.includes("surname") || (w.at(-1) === "name" && (w.length === 1 || ["first", "last", "full", "user", "display", "middle", "given", "family"].includes(w[0]))); };
const PERSONISH = /user|member|customer|client|employee|staff|student|patient|person|people|profile|account|contact|guest|teacher|doctor|trainer|coach|driver|owner|subscriber/i;
const stem = (x) => String(x ?? "").toLowerCase().replace(/[^a-z]/g, "").replace(/ies$/, "y").replace(/s$/, "");
// a table that describes people: it holds contact or credential columns, its name is a person word, or it matches an actor
const personLike = (id, tb) => tb.cols.some((c) => isPassword(c[0]) || words(c[0]).some((w) => CONTACT.includes(w))) || PERSONISH.test(id)
  || ACTORS.some((a) => a.kind !== "system" && [a.id, a.en].some((x) => stem(x) && (stem(x) === stem(id) || stem(x) === stem(tb.en))));
const STATUS = { done: { ar: "قائم", en: "In place", cls: "lo" }, plan: { ar: "موصى به", en: "Recommended", cls: "md" } };
const LEVEL = {
  secret: { ar: "سري", en: "Secret", cls: "hi" }, personal: { ar: "شخصي", en: "Personal", cls: "md" }, internal: { ar: "داخلي", en: "Internal", cls: "lo" },
};
const OWASP = [
  ["A01", { ar: "كسر التحكم في الوصول", en: "Broken access control" }, [["ownershipChecks", { ar: "التحقق من ملكية السجل في الخادم عند كل طلب", en: "record ownership checked on the server for every request" }], [null, { ar: "فحص الصلاحية في الخادم لا في الواجهة وحدها", en: "permissions checked on the server, never only in the UI" }]]],
  ["A02", { ar: "إخفاقات التشفير", en: "Cryptographic failures" }, [["https", { ar: "اتصال مشفر بالكامل", en: "encryption in transit everywhere" }], ["passwordHashing", { ar: "تجزئة كلمات المرور بخوارزمية بطيئة مخصصة", en: "passwords hashed with a slow, dedicated algorithm" }]]],
  ["A03", { ar: "الحقن", en: "Injection" }, [["inputValidation", { ar: "التحقق من كل مُدخل في الخادم", en: "server-side validation of every input" }], [null, { ar: "استعلامات مُعلَّمة", en: "parameterised queries" }]]],
  ["A04", { ar: "التصميم غير الآمن", en: "Insecure design" }, [["rateLimit", { ar: "حدود لمعدل الطلبات", en: "request rate limits" }], [null, { ar: "نمذجة التهديدات أثناء التصميم", en: "threat modelling during design" }]]],
  ["A05", { ar: "سوء الإعداد الأمني", en: "Security misconfiguration" }, [[null, { ar: "إعدادات إنتاج مقفلة، وإخفاء تفاصيل الأخطاء، وترويسات أمان", en: "locked-down production settings, hidden error details, security headers" }]]],
  ["A06", { ar: "مكونات ضعيفة أو قديمة", en: "Vulnerable and outdated components" }, [[null, { ar: "فحص الاعتماديات آليًا وتحديثها بانتظام", en: "automated dependency scanning and regular updates" }]]],
  ["A07", { ar: "إخفاقات التعريف والمصادقة", en: "Identification and authentication failures" }, [["rateLimit.signin", { ar: "تقييد محاولات الدخول", en: "sign-in rate limits" }], [null, { ar: "جلسات منتهية الصلاحية", en: "expiring sessions" }]]],
  ["A08", { ar: "إخفاقات سلامة البرمجيات والبيانات", en: "Software and data integrity failures" }, [["ci", { ar: "خط نشر موثوق", en: "a trusted deployment pipeline" }], [null, { ar: "التحقق من توقيع أي بيانات واردة من طرف خارجي", en: "signature checks on data from external parties" }]]],
  ["A09", { ar: "إخفاقات التسجيل والمراقبة الأمنية", en: "Security logging and monitoring failures" }, [["auditLog", { ar: "سجل تدقيق لأحداث الدخول والصلاحيات", en: "an audit log of sign-in and permission events" }], ["monitoring", { ar: "التنبيه على الأنماط الشاذة", en: "alerts on anomalies" }]]],
  ["A10", { ar: "تزوير الطلبات من جهة الخادم", en: "Server-side request forgery" }, [[null, { ar: "قائمة سماح للعناوين التي يتصل بها الخادم", en: "an allow-list of addresses the server may call" }]]],
];
const ETHICS = [
  [{ ar: "الجمهور", en: "Public" }, { ar: "يعمل المهندس بما يتفق مع المصلحة العامة", en: "Act consistently with the public interest" }, { ar: "حماية بيانات المستخدمين وعدم إخفاء المخاطر المعروفة عنهم", en: "Protect users' data and do not hide known risks from them" }],
  [{ ar: "العميل وجهة العمل", en: "Client and employer" }, { ar: "خدمة مصلحة العميل بما لا يتعارض مع المصلحة العامة", en: "Serve the client's interest where it agrees with the public interest" }, { ar: "تقديرات صادقة وإبلاغ مبكر عن أي انحراف في الجدول أو النطاق", en: "Honest estimates and early notice of any schedule or scope deviation" }],
  [{ ar: "المنتج", en: "Product" }, { ar: "أعلى المعايير المهنية الممكنة للمنتج", en: "The highest professional standards for the product" }, { ar: "اختبار كل متطلب قبل التسليم وتوثيق القيود المعروفة", en: "Test every requirement before delivery and document known limitations" }],
  [{ ar: "الحكم المهني", en: "Judgement" }, { ar: "النزاهة والاستقلال في الحكم المهني", en: "Integrity and independence of professional judgement" }, { ar: "رفض اعتماد ما لم يُراجع أو يُختبر", en: "Refuse to sign off what was not reviewed or tested" }],
  [{ ar: "الإدارة", en: "Management" }, { ar: "إدارة أخلاقية لتطوير البرمجيات وصيانتها", en: "Ethical management of development and maintenance" }, { ar: "توزيع عادل للمهام وتقدير واقعي للجهد", en: "Fair task allocation and realistic effort planning" }],
  [{ ar: "المهنة", en: "Profession" }, { ar: "تعزيز نزاهة المهنة وسمعتها", en: "Advance the integrity and reputation of the profession" }, { ar: "نسبة كل عمل إلى صاحبه واحترام تراخيص المكونات", en: "Credit every contribution and respect component licences" }],
  [{ ar: "الزملاء", en: "Colleagues" }, { ar: "الإنصاف مع الزملاء ودعمهم", en: "Be fair to and supportive of colleagues" }, { ar: "مراجعة عمل الزملاء باحترام وتبادل المعرفة", en: "Respectful review of each other's work and shared knowledge" }],
  [{ ar: "الذات", en: "Self" }, { ar: "التعلم المستمر وممارسة المهنة بأخلاق", en: "Lifelong learning and ethical practice" }, { ar: "مواكبة الممارسات الأمنية وأدوات الاختبار الحديثة", en: "Keep up with security practice and modern test tools" }],
];

export default {
  title: { ar: "الأمن والخصوصية وأخلاقيات المهنة", en: "Security, Privacy and Professional Ethics" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const F = P.features ?? {};
    const pill = (lv) => `<span class="pill ${LEVEL[lv].cls}">${t(LEVEL[lv])}</span>`;
    const humans = ACTORS.filter((a) => a.kind !== "system"), systems = ACTORS.filter((a) => a.kind === "system");
    const secNfr = NFR.filter((n) => ["security", "legal"].includes(n.cat));
    const secTests = TESTS.filter((x) => x.technique === "SEC" || (x.nfr ?? []).some((id) => secNfr.some((n) => n.id === id)));
    const secTestIds = secTests.map((x) => x.id);
    // a test counts as run only with evidence or a result; planned tests (planned: true, status "planned", or nothing
    // recorded) are never written up as having verified anything
    const ran = (x) => !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result); // same rule as chapter 11
    const nRun = secTests.filter(ran).length, allRun = secTests.length > 0 && nRun === secTests.length;
    const ui = (SCREENS ?? []).length > 0 || !!P.features?.mobile;
    // the rate-limit evidence names what it covers: sign-in limits count as in place only when that evidence names sign-in
    const rlEv = evidenceOf("rateLimit");
    const signinLimited = has("rateLimit") && !!rlEv && /sign.?in|log.?in|login|password|otp|كلمة المرور|الدخول/i.test(`${rlEv.en ?? ""} ${rlEv.ar ?? ""}`);
    // access levels: auth may be one role or several (authOf); an endpoint with no role or "public" is public
    const rolesOf = (a) => { const r = authOf(a); return r.length ? r : ["public"]; };
    const isPublic = (a) => rolesOf(a).every((r) => /^public$/i.test(r));
    const levels = [...new Set(API.flatMap(rolesOf))];
    const priv = API.filter((a) => !isPublic(a));
    // the IDOR example needs a signed-in read that takes an id; without one the threat is described in general
    const readEp = priv.find((a) => a.method === "GET" && /\{|\/:\w|\[/.test(a.path));
    const roleLabel = (r) => {
      if (/^public$/i.test(r)) return t({ ar: "عام", en: "Public" });
      const a = ACTORS.find((x) => [x.id, x.en, x.ar].some((y) => String(y ?? "").toLowerCase() === String(r).toLowerCase()));
      return a ? `${t(T(a))} <span class="nw">${L(`(${r})`)}</span>` : `${t({ ar: "الدور", en: "Role" })} <span class="nw">${L(r)}</span>`;
    };
    const assets = Object.entries(TABLES).map(([id, tb]) => {
      const pl = personLike(id, tb);
      const pw = tb.cols.filter((c) => isPassword(c[0])).map((c) => c[0]), tok = tb.cols.filter((c) => isToken(c[0])).map((c) => c[0]);
      const personal = tb.cols.filter((c) => !isPassword(c[0]) && !isToken(c[0]) && (words(c[0]).some((w) => PERSONAL.includes(w)) || (pl && isName(c[0])))).map((c) => c[0]);
      const secret = [...pw, ...tok];
      return { id, tb, pw, tok, secret, personal, level: secret.length ? "secret" : personal.length ? "personal" : "internal" };
    });
    const ev = (key) => { const e = evidenceOf(key); if (!e) return { ar: "", en: "" }; return { ar: /[\u0600-\u06FF]/.test(e.ar) ? e.ar : L(e.ar), en: e.en }; };
    const evp = (key) => { const e = ev(key); return { ar: e.ar ? ` (${e.ar})` : "", en: e.en ? ` (${e.en})` : "" }; };
    const spill = (st) => `<span class="pill ${STATUS[st].cls}">${t(STATUS[st])}</span>`;
    const SEP = k.lang === "ar" ? "؛ " : "; ";
    // controls cell: [[key | null, {ar,en}], …] → "In place: …" (facts, with evidence) and "Recommended: …" (plan)
    const realKey = (key) => (key.startsWith("api.") ? key : key.split(".")[0]);
    const roleChecked = /\brole|\bauth\(/i.test(`${P.api?.auth?.en ?? P.api?.auth ?? ""}`);
    const hasK = (key) => !!key && (key === "rateLimit.signin" ? signinLimited : key === "api.roleCheck" ? roleChecked : key.startsWith("api.") ? !!P.api?.[key.slice(4)] : has(key));
    const controls = (items) => {
      const done = items.filter(([key]) => hasK(key)), todo = items.filter(([key]) => !hasK(key));
      const one = ([key, x]) => (key.startsWith("api.") ? t(x) : t(asBuilt(realKey(key), { ar: `${x.ar}${evp(realKey(key)).ar}`, en: `${x.en}${evp(realKey(key)).en}` })));
      const a = done.length ? `${t(STATUS.done)}: ${done.map(one).join(SEP)}` : "";
      const b = todo.length ? t(plan(`${t(STATUS.plan)}: ${todo.map(([, x]) => t(x)).join(SEP)}`)) : "";
      return [a, b].filter(Boolean).join("<br>");
    };
    // protection of a table's sensitive fields, by kind: only passwords are hashed; tokens stay random and hidden
    const protect = (a) => {
      const out = [];
      if (a.pw.length) out.push(t(asBuilt("passwordHashing", { ar: `كلمة المرور مجزأة باتجاه واحد${evp("passwordHashing").ar}`, en: `Password hashed one-way${evp("passwordHashing").en}` },
        { ar: "يُوصى بتجزئة كلمة المرور باتجاه واحد بخوارزمية بطيئة مخصصة", en: "Recommended: hash the password one-way with a slow, dedicated algorithm" })));
      if (a.tok.length) out.push(t({ ar: "الرموز والمفاتيح: قيمة عشوائية لا تُعاد في الاستجابات ولا تُسجَّل، وتُدوَّر أو تنتهي صلاحيتها", en: "Tokens and keys: random, never returned in responses or logged, rotated or expired" }));
      if (a.personal.length) {
        out.push(t(asBuilt("ownershipChecks", { ar: "فحص ملكية السجل عند الوصول", en: "Record ownership checked on access" }, { ar: "يُوصى بفحص ملكية السجل عند الوصول", en: "Ownership checks on access recommended" })));
        out.push(t(asBuilt("https", { ar: "تشفير أثناء النقل", en: "encrypted in transit" }, { ar: "يُوصى بالتشفير أثناء النقل", en: "encryption in transit recommended" })));
        out.push(t(plan({ ar: "يُوصى بإخفائها في السجلات", en: "masking in logs recommended" })));
      }
      if (!out.length) out.push(`${t({ ar: "صلاحيات الأدوار", en: "Role permissions" })}${has("backups") ? t({ ar: " والنسخ الاحتياطي", en: " and backups" }) : ` ${t(plan({ ar: "(ويُوصى بنسخ احتياطي)", en: "(backups recommended)" }))}`}`);
      return out.join(SEP);
    };
    const personalTables = assets.filter((a) => a.secret.length || a.personal.length);
    const privacyOn = F.personalData !== false && personalTables.length > 0;
    const tableName = (a) => `${t(T(a.tb))} <span class="nw">${L(a.id)}</span>`;
    const codes = (xs) => `<span class="ltrcell">${xs.map((c) => `<code>${k.esc(c)}</code>`).join(" ")}</span>`;
    const out = [];

    out.push(k.p({
      ar: "يحدد هذا الفصل كيف يحمي النظام بياناته ومستخدميه: أهداف الأمن ومتطلباته، والأصول وحدود الثقة، والمصادقة والتحكم في الوصول، ونموذج التهديدات، وضوابط المخاطر الشائعة في تطبيقات الويب، ثم حماية البيانات الشخصية والتحقق الأمني والاستجابة للحوادث، وأخيرًا المسؤولية المهنية والأخلاقية لفريق التطوير.",
      en: "This chapter sets out how the system protects its data and its users: security objectives and requirements, assets and trust boundaries, authentication and access control, the threat model, controls for the common web-application risks, then personal-data protection, security verification and incident response, and finally the professional and ethical responsibility of the development team.",
    }));

    // ---------------------------------------------------------------- Objectives and requirements
    out.push(k.section({ ar: "أهداف الأمن ومتطلباته", en: "Security objectives and requirements" }));
    out.push(k.p({
      ar: "تُبنى أهداف الأمن على ثلاثية السرية والسلامة والإتاحة (CIA)، تضاف إليها المساءلة: أن يُعرف من فعل ماذا ومتى.",
      en: "The security objectives build on the confidentiality–integrity–availability triad (CIA), plus accountability: knowing who did what and when.",
    }));
    out.push(D.fig("c16-cia", D.cards([
      { icon: "lock", color: "brand", title: { ar: "السرية", en: "Confidentiality" }, text: { ar: "لا يرى البيانات إلا من يحق له", en: "only those entitled see the data" } },
      { icon: "check", color: "mint", title: { ar: "السلامة", en: "Integrity" }, text: { ar: "لا تتغير البيانات إلا بعملية مصرح بها", en: "data changes only through authorised operations" } },
      { icon: "server", color: "sky", title: { ar: "الإتاحة", en: "Availability" }, text: { ar: "الخدمة تعمل حين يحتاجها المستخدم", en: "the service works when users need it" } },
      { icon: "eye", color: "sand", title: { ar: "المساءلة", en: "Accountability" }, text: { ar: "كل عملية حساسة مسجلة باسم منفذها", en: "every sensitive action is logged with its actor" } },
    ], { cols: 4, compact: true }), { caption: { ar: "أهداف الأمن", en: "Security objectives" } }));
    if (secNfr.length) out.push(k.table({
      caption: { ar: "متطلبات الأمن والامتثال وطريقة التحقق منها", en: "Security and compliance requirements and their verification" }, id: "c16-req", cls: "small", widths: ["12%", "26%", "40%", "22%"],
      head: [{ ar: "المتطلب", en: "Requirement" }, { ar: "الخاصية", en: "Characteristic" }, { ar: "المعيار", en: "Criterion" }, allRun ? { ar: "اختبار التحقق", en: "Verified by" } : { ar: "حالة الاختبار", en: "Test case" }],
      rows: secNfr.map((n) => [`<span class="nw">${n.id}</span>`, `${t(NFRCAT[n.cat])}: ${t(T(n))}`, t(n.measure), ids(k, TESTS.filter((x) => (x.nfr ?? []).includes(n.id)).map((x) => x.id)) || "—"]),
    }));
    else out.push(k.note({ ar: "لا يحتوي نموذج المشروع على متطلبات غير وظيفية من فئة الأمن؛ تُضاف قبل اعتماد الوثيقة لأن الضوابط أدناه تحتاج معيار قبول.", en: "The project model has no security non-functional requirements; add them before approval, since the controls below need acceptance criteria." }));

    // ---------------------------------------------------------------- Assets and trust boundaries
    out.push(k.section({ ar: "الأصول وحدود الثقة", en: "Assets and trust boundaries" }));
    const A = P.architecture ?? { components: [], links: [] };
    const hasExt = (A.components ?? []).some((c) => c.external) || systems.length > 0;
    out.push(k.p({
      ar: `حد الثقة هو كل نقطة تنتقل عندها البيانات بين طرفين بدرجتي ثقة مختلفتين؛ فكل ما يصل من ${ui ? "جهاز المستخدم" : "العميل الذي يستدعي الواجهة البرمجية"} غير موثوق حتى يتحقق منه الخادم${hasExt ? "، وكل ما يصل من خدمة خارجية يُتحقق من مصدره قبل استخدامه" : ""}.`,
      en: `A trust boundary is any point where data passes between parties of different trust. Everything arriving from ${ui ? "the user's device" : "a client calling the API"} is untrusted until the server validates it${hasExt ? ", and anything arriving from an external service is verified before use" : ""}.`,
    }));
    if (A.components?.length) {
      // the untrusted zone holds the components on the user's side (client: true, or a client-like id); the first component
      // is not assumed to be one. With none, a "Clients" node stands for the API's callers.
      const isClient = (c) => c.client ?? /^(web|client|clients|app|mobile|spa|frontend|browser|ui)$/i.test(c.id);
      const listed = A.components.filter((c) => !c.external);
      const virtual = listed.some(isClient) ? null : { id: "__clients", icon: "users", ar: ui ? "المستخدمون" : "العملاء", en: ui ? "Users" : "Clients" };
      const inner = virtual ? [virtual, ...listed] : [...listed.filter(isClient), ...listed.filter((c) => !isClient(c))];
      const ext = A.components.filter((c) => c.external);
      const nClient = virtual ? 1 : listed.filter(isClient).length;
      const client = inner.slice(0, nClient), server = inner.slice(nClient);
      const bw = 150, gap = 56, y0 = 40, bh = 62;
      const pos = {};
      inner.forEach((c, i) => { pos[c.id] = { x: 26 + i * (bw + gap) + (i ? 34 : 0), y: y0 }; });
      const lastX = inner.length ? pos[inner.at(-1).id].x : 26;
      ext.forEach((c, i) => { pos[c.id] = { x: Math.max(26, lastX - i * (bw + gap)), y: y0 + bh + 82 }; });
      const w = Math.max(800, lastX + bw + 40), h = ext.length ? y0 + 2 * bh + 112 : y0 + bh + 34;
      const frame = (cs, color) => {
        if (!cs.length) return null; const xs = cs.map((c) => pos[c.id].x), ys = cs.map((c) => pos[c.id].y);
        return { x: Math.min(...xs) - 14, y: Math.min(...ys) - 28, w: Math.max(...xs) - Math.min(...xs) + bw + 28, h: Math.max(...ys) - Math.min(...ys) + bh + 40, color };
      };
      const fc = frame(client, "rose"), fs = frame(server, "mint"), fe = frame(ext, "sand");
      const labels = [
        fc && { x: fc.x + fc.w / 2, y: fc.y + 15, text: { ar: "منطقة غير موثوقة", en: "untrusted zone" } },
        fs && { x: fs.x + fs.w / 2, y: fs.y + 15, text: { ar: "منطقة الخادم الموثوقة", en: "trusted server zone" } },
        fe && { x: fe.x + fe.w / 2, y: fe.y + 15, text: { ar: "خدمات طرف ثالث", en: "third-party services" } },
      ].filter(Boolean);
      out.push(D.fig("c16-trust", D.graph({
        w, h, frames: [fc, fs, fe].filter(Boolean), labels,
        nodes: [...inner, ...ext].map((c) => ({ id: c.id, x: pos[c.id].x, y: pos[c.id].y, w: bw, h: bh, title: T(c), icon: c.icon, color: c.external ? "sand" : client.includes(c) ? "rose" : "brand" })),
        edges: [...(virtual && server[0] ? [{ from: virtual.id, to: server[0].id, label: "HTTPS", head: "a", tail: "a" }] : []), ...(A.links ?? []).map(([a, b, proto]) => ({ from: a, to: b, label: proto ?? "", head: "a", tail: "a" }))],
      }), { caption: { ar: "مكونات النظام وحدود الثقة", en: "System components and trust boundaries" } }));
    }
    const shown = assets.slice(0, 30);
    out.push(k.table({
      caption: { ar: "الأصول المعلوماتية ودرجة حساسيتها", en: "Information assets and their sensitivity" }, id: "c16-assets", cls: "small", widths: ["24%", "13%", "33%", "30%"],
      head: [{ ar: "الجدول", en: "Table" }, { ar: "الحساسية", en: "Sensitivity" }, { ar: "الحقول الحساسة", en: "Sensitive fields" }, { ar: "الحماية الأساسية", en: "Main protection" }],
      rows: shown.map((a) => [tableName(a), pill(a.level), [...a.secret, ...a.personal].length ? codes([...a.secret, ...a.personal]) : "—", protect(a)]),
    }));
    if (assets.length > shown.length) out.push(k.note({ ar: `يعرض الجدول أول ${arN(shown.length, "جدول", "جداول", "جدولًا")} من ${assets.length}؛ وتُصنَّف البقية بالقاعدة نفسها.`, en: `The table shows the first ${shown.length} of ${assets.length} tables; the rest are classified by the same rule.` }));
    out.push(k.note({ ar: "صُنفت الحساسية آليًا من أسماء الأعمدة وسياق الجدول (فالاسم بيانات شخصية في جداول الأشخاص فقط)، وتُراجع يدويًا عند اعتماد الوثيقة.", en: "Sensitivity is classified automatically from column names and their table (a name is personal data only in a table about people) and reviewed by hand at approval." }));

    // ---------------------------------------------------------------- Access control
    out.push(k.section({ ar: "المصادقة والتحكم في الوصول", en: "Authentication and access control" }));
    const ownTxt = asBuilt("ownershipChecks",
      { ar: `، ويتحقق الخادم من ملكية السجل المطلوب لا من الدور وحده${evp("ownershipChecks").ar}`, en: `; the server also checks ownership of the record requested, not the role alone${evp("ownershipChecks").en}` },
      { ar: "، ويُوصى بأن يتحقق الخادم كذلك من ملكية السجل المطلوب لا من الدور وحده", en: "; it is recommended that the server also check ownership of the record requested, not the role alone" });
    out.push(k.p({
      ar: `يقوم التحكم في الوصول على مبدأ أقل صلاحية: تحدد كل نقطة واجهة برمجية مستوى الوصول المطلوب، ويجب أن يتحقق الخادم منه عند كل طلب${t(ownTxt)}. ${API.length ? ` ومن أصل ${arN(API.length, "نقطة واجهة", "نقاط واجهة")}، ${priv.length === API.length ? "تتطلب كلها تسجيل الدخول" : !priv.length ? "كلها عامة" : `تتطلب ${priv.length} تسجيل الدخول و${API.length - priv.length} عامة`}.` : ""}`,
      en: `Access control rests on least privilege: every API endpoint declares the access it requires, and the server must check it on every request${t(ownTxt)}. ${API.length ? ` Of ${API.length} endpoint${API.length === 1 ? "" : "s"}, ${priv.length === API.length ? "all require sign-in" : !priv.length ? "all are public" : `${priv.length} require${priv.length === 1 ? "s" : ""} sign-in and ${API.length - priv.length} ${API.length - priv.length === 1 ? "is" : "are"} public`}.` : ""}`,
    }));
    if (API.length) out.push(k.table({
      caption: { ar: "مستويات الوصول ونقاط الواجهة البرمجية", en: "Access levels and API endpoints" }, id: "c16-access", cls: "small", widths: ["20%", "10%", "70%"],
      head: [{ ar: "مستوى الوصول", en: "Access level" }, { ar: "العدد", en: "Count" }, { ar: "نقاط الواجهة", en: "Endpoints" }],
      rows: levels.map((lv) => { const eps = API.filter((a) => rolesOf(a).includes(lv)); return [roleLabel(lv), String(eps.length), `<span class="ltrcell">${eps.slice(0, 8).map((a) => `<code>${k.esc(`${a.method} ${a.path}`)}</code>`).join("<br>")}${eps.length > 8 ? " …" : ""}</span>`]; }),
    }));
    out.push(k.list([
      P.api?.auth ? { ar: `تُصادَق الطلبات بواسطة ${t(P.api.auth)}.`, en: `Requests are authenticated with ${lcFirst(t(P.api.auth))}.` } : "",
      asBuilt("passwordHashing", { ar: `تُجزَّأ كلمات المرور باتجاه واحد${evp("passwordHashing").ar}، ولا تُخزن أو تُرسل بنص صريح.`, en: `Passwords are hashed one-way${evp("passwordHashing").en}; they are never stored or sent in clear text.` },
        { ar: "يُوصى بتجزئة كلمات المرور بخوارزمية بطيئة مخصصة لذلك مع ملح فريد، وبألا تُخزن أو تُرسل بنص صريح.", en: "Recommended: hash passwords with a slow, purpose-built algorithm and a unique salt, and never store or send them in clear text." }),
      // stated only as far as the evidence goes: a limit on other endpoints is not a sign-in limit
      signinLimited ? asBuilt("rateLimit", { ar: `تُقيَّد محاولات الدخول وإعادة تعيين كلمة المرور${evp("rateLimit").ar}.`, en: `Sign-in and password-reset attempts are rate-limited${evp("rateLimit").en}.` })
        : has("rateLimit") ? asBuilt("rateLimit", { ar: `يُقيَّد معدل الطلبات${evp("rateLimit").ar}.`, en: `Request rates are limited${evp("rateLimit").en}.` }) : "",
      signinLimited ? "" : plan({ ar: "يُوصى بتقييد محاولات الدخول وإعادة تعيين كلمة المرور لكل حساب ولكل عنوان شبكة.", en: "Recommended: rate-limit sign-in and password-reset attempts per account and per network address." }),
      plan({ ar: "يُوصى بأن تكون للجلسة أو الرمز مدة صلاحية، وأن يُلغى عند تسجيل الخروج أو تغيير كلمة المرور.", en: "Recommended: sessions or tokens expire and are revoked on sign-out or password change." }),
      asBuilt("inputValidation", { ar: `يُتحقق من بيانات الطلب في الخادم${evp("inputValidation").ar}.`, en: `Request data is checked on the server${evp("inputValidation").en}.` },
        { ar: "يُوصى بالتحقق من كل بيانات الطلب في الخادم.", en: "Recommended: check every request's data on the server." }),
      { ar: "لا يجوز أن يُؤخذ المالك أو الدور أو السعر من بيانات الطلب؛ تُقرأ هذه القيم من الجلسة وقاعدة البيانات فقط.", en: "The owner, role or price must never be taken from request data; these values come from the session and the database only." },
    ].filter(Boolean)));

    // ---------------------------------------------------------------- STRIDE
    out.push(k.section({ ar: "نموذج التهديدات (STRIDE)", en: "Threat model (STRIDE)" }));
    out.push(k.p({
      ar: "يصنف نموذج STRIDE التهديدات في ست فئات تقابل كل منها خاصية أمنية: انتحال الهوية (المصادقة)، والتلاعب (السلامة)، والإنكار (المساءلة)، وكشف المعلومات (السرية)، وتعطيل الخدمة (الإتاحة)، ورفع الصلاحية (التفويض).",
      en: "STRIDE groups threats into six categories, each against one security property: spoofing (authentication), tampering (integrity), repudiation (accountability), information disclosure (confidentiality), denial of service (availability) and elevation of privilege (authorisation).",
    }));
    const h0 = humans[0] ? T(humans[0]) : { ar: "مستخدم", en: "user" };
    const h0en = lcFirst(h0.en), art = /^[aeiou]/i.test(h0en) ? "an" : "a";
    const epTxt = readEp ? `<span class="ltrcell"><code>${k.esc(`${readEp.method} ${readEp.path}`)}</code></span>` : "";
    const sys0 = systems[0] ? T(systems[0]) : null;
    // elevation of privilege, from the access levels the API actually has
    const roleNm = (r) => { const a = ACTORS.find((x) => [x.id, x.en, x.ar].some((y) => String(y ?? "").toLowerCase() === String(r).toLowerCase())); return a ? T(a) : { ar: L(r), en: r }; };
    const roles = levels.filter((r) => !/^public$/i.test(r));
    const adminRole = roles.find((r) => /admin/i.test(r));
    const eThreat = adminRole && roles.length > 1
      ? (() => { const lo = roleNm(roles.find((r) => r !== adminRole)), hi = roleNm(adminRole); return { ar: `وصول ${lo.ar} إلى عمليات مخصصة لـ${hi.ar}`, en: `A ${lcFirst(lo.en)} reaching operations reserved for the ${lcFirst(hi.en)}` }; })()
      : roles.length > 1
        ? (() => { const a = roleNm(roles[0]), b = roleNm(roles[1]); return { ar: `مستخدم بدور ${a.ar} يستدعي نقطة مخصصة لدور ${b.ar}`, en: `A signed-in ${lcFirst(a.en)} calling an endpoint reserved for the ${lcFirst(b.en)} role` }; })()
        : roles.length === 1 ? { ar: "طلب دون تسجيل دخول يصل إلى نقطة محمية", en: "A request without sign-in reaching a protected endpoint" }
          : { ar: "وصول مستخدم عادي إلى عمليات الإدارة", en: "An ordinary user reaching administrative operations" };
    // each row lists only the security tests whose description is about that threat
    const nfrText = (x) => (x.nfr ?? []).map((id) => NFR.find((n) => n.id === id)).filter(Boolean).map((n) => `${n.en ?? ""} ${n.ar ?? ""} ${n.measure?.en ?? ""} ${n.measure?.ar ?? ""}`).join(" ");
    const testsFor = (re) => { const xs = secTests.filter((x) => re.test(`${x.en ?? ""} ${x.ar ?? ""} ${nfrText(x)}`)).map((x) => x.id); return xs.length ? ids(k, xs) : "—"; };
    out.push(k.table({
      caption: { ar: "تحليل التهديدات وفق STRIDE", en: "STRIDE threat analysis" }, id: "c16-stride", cls: "small", widths: ["18%", "32%", "34%", "16%"],
      head: [{ ar: "الفئة", en: "Category" }, { ar: "التهديد في هذا النظام", en: "Threat in this system" }, { ar: "الضابط", en: "Control" }, allRun ? { ar: "التحقق", en: "Verified by" } : { ar: "حالة الاختبار", en: "Test case" }],
      rows: [
        [{ ar: "انتحال الهوية (S)", en: "Spoofing (S)" }, { ar: `دخول مهاجم بحساب ${h0.ar} بعد تخمين كلمة المرور`, en: `An attacker signs in as ${art} ${h0en} by guessing the password` },
          controls([["passwordHashing", { ar: "تجزئة قوية لكلمات المرور", en: "strong password hashing" }], ["rateLimit.signin", { ar: "تقييد محاولات الدخول", en: "sign-in rate limits" }], [null, { ar: "جلسات منتهية الصلاحية", en: "expiring sessions" }]]),
          testsFor(/password|sign.?in|log.?in|brute|credential|lock.?out|كلمة المرور|الدخول/i)],
        [{ ar: "التلاعب (T)", en: "Tampering (T)" }, { ar: "تعديل قيم في الطلب لتغيير سجل لا يملكه المستخدم", en: "Changing request values to modify a record the user does not own" },
          controls([["ownershipChecks", { ar: "التحقق من الملكية في الخادم", en: "server-side ownership checks" }], ["inputValidation", { ar: "التحقق من المدخلات في الخادم", en: "server-side input validation" }]]),
          testsFor(/tamper|another user|another member|owner|ownership|forg|price|المالك|تلاعب/i)],
        [{ ar: "الإنكار (R)", en: "Repudiation (R)" }, { ar: "إنكار مستخدم أو موظف لعملية حساسة قام بها", en: "A user or staff member denies a sensitive action" },
          controls([["auditLog", { ar: "سجل تدقيق غير قابل للتعديل بالمنفذ والوقت", en: "an append-only audit log with actor and time" }]]),
          testsFor(/audit|repudiat|تدقيق/i)],
        [{ ar: "كشف المعلومات (I)", en: "Information disclosure (I)" }, readEp ? { ar: `تغيير المعرّف في ${epTxt} لقراءة بيانات مستخدم آخر`, en: `Changing the id in ${epTxt} to read another user's data` } : { ar: "قراءة بيانات مستخدم آخر بتغيير المعرّف في الطلب", en: "Reading another user's data by changing an id in the request" },
          controls([["ownershipChecks", { ar: "تصفية كل استعلام بمالك السجل", en: "every query filtered by the record owner" }], [null, { ar: "إخفاء تفاصيل الأخطاء", en: "error details hidden" }]]),
          testsFor(/another user|another member|other (?:user|member)|own data|idor|disclos|leak|expos|personal data|minimi[sz]|تسرب|البيانات الشخصية/i)],
        [{ ar: "تعطيل الخدمة (D)", en: "Denial of service (D)" }, (API.length ? { ar: "إغراق نقاط الواجهة البرمجية العامة أو نقاط الدخول بطلبات متتالية", en: "Flooding public or sign-in endpoints with requests" } : { ar: "إغراق النظام بطلبات متتالية", en: "Flooding the system with requests" }),
          controls([["rateLimit", { ar: "حدود لمعدل الطلبات", en: "request rate limits" }], ["api.pagination", { ar: "قوائم مقسمة إلى صفحات", en: "paginated lists" }], [null, { ar: "مهلة للاستعلامات", en: "query timeouts" }]]),
          testsFor(/\brate|flood|denial|throttl|too many|requests per|تقييد|إغراق/i)],
        [{ ar: "رفع الصلاحية (E)", en: "Elevation of privilege (E)" }, eThreat,
          controls([["api.roleCheck", { ar: `فحص الدور في الخادم لكل نقطة محمية${P.api?.auth ? " (انظر المصادقة أعلاه)" : ""}`, en: `a server-side role check on every protected endpoint${P.api?.auth ? " (see authentication above)" : ""}` }]]),
          testsFor(/role|permission|privilege|admin|forbidden|\b403\b|الدور|صلاحي/i)],
        ...(sys0 ? [[{ ar: "التلاعب بتكامل خارجي", en: "Integration tampering" }, { ar: `بيانات مزورة تُنسب إلى ${sys0.ar}`, en: `Forged data claiming to come from the ${lcFirst(sys0.en)}` },
          controls([[null, { ar: "التحقق من التوقيع أو المفتاح وقائمة سماح بالمصادر", en: "signature or key verification and a source allow-list" }]]),
          testsFor(/signature|webhook|callback|hmac|توقيع/i)]] : []),
      ],
    }));

    // ---------------------------------------------------------------- OWASP
    out.push(k.section({ ar: "ضوابط مخاطر OWASP العشرة", en: "OWASP Top 10 controls" }));
    out.push(k.p({
      ar: "قائمة OWASP Top 10 مرجع معتمد لأكثر مخاطر تطبيقات الويب شيوعًا، ويبين الجدول لكل فئة الضوابط القائمة في هذا النظام والضوابط الموصى بها.",
      en: "The OWASP Top 10 is the recognised reference for the most common web-application risks; for each category the table gives the controls in place in this system and those recommended.",
    }));
    out.push(k.table({
      caption: { ar: "فئات OWASP Top 10 (2021) والضوابط المقابلة", en: "OWASP Top 10 (2021) categories and controls" }, id: "c16-owasp", cls: "small", widths: ["9%", "33%", "58%"],
      head: [{ ar: "الرمز", en: "Code" }, { ar: "الفئة", en: "Category" }, { ar: "الضوابط: القائم والموصى به", en: "Controls: in place and recommended" }],
      rows: OWASP.map(([c, n, items]) => [`<span class="nw">${c}</span>`, t(n), controls(items)]),
    }));

    // ---------------------------------------------------------------- Payments (only with payments)
    if (F.payments) {
      out.push(k.section({ ar: "أمن المدفوعات", en: "Payment security" }));
      out.push(k.p({
        ar: "لا يستقبل النظام بيانات البطاقات ولا يخزنها؛ يدخلها العميل في صفحة مزود الدفع مباشرة، ولا يعتمد النظام نجاح الدفع إلا من إشعار المزود الموقّع.",
        en: "The system neither receives nor stores card data: the customer enters it on the payment provider's page, and the system accepts a payment as successful only from the provider's signed notification.",
      }));
      out.push(D.fig("c16-payseq", D.seq({
        parts: [{ id: "c", title: { ar: "العميل", en: "Customer" } }, { id: "a", title: { ar: "الخادم", en: "Server" } }, { id: "p", title: { ar: "مزود الدفع", en: "Payment provider" }, color: "sand" }],
        msgs: [
          { from: "c", to: "a", text: { ar: "تأكيد الطلب", en: "confirm order" } },
          { from: "a", to: "a", text: { ar: "حساب الإجمالي من قاعدة البيانات", en: "compute total from the database" } },
          { from: "a", to: "p", text: { ar: "إنشاء عملية دفع بالمبلغ", en: "create payment for the amount" } },
          { from: "p", to: "c", text: { ar: "صفحة الدفع الآمنة", en: "secure payment page" }, ret: true },
          { from: "p", to: "a", text: { ar: "إشعار موقّع بنتيجة الدفع", en: "signed payment notification" } },
          { from: "a", to: "a", text: { ar: "التحقق من التوقيع والمبلغ مرة واحدة", en: "verify signature and amount, once" } },
          { from: "a", to: "c", text: { ar: "الطلب مدفوع", en: "order paid" }, ret: true },
        ],
      }), { caption: { ar: "تسلسل الدفع الآمن", en: "Secure payment sequence" } }));
      out.push(k.table({
        caption: { ar: "ضوابط أمن المدفوعات", en: "Payment security controls" }, id: "c16-pay", cls: "small", widths: ["30%", "70%"],
        head: [{ ar: "الضابط", en: "Control" }, { ar: "التطبيق", en: "How it is applied" }],
        rows: [
          [{ ar: "الإجمالي من الخادم", en: "Server-side totals" }, { ar: "يُحسب المبلغ من الأسعار في قاعدة البيانات، ولا يُقبل من الطلب", en: "The amount is computed from database prices, never accepted from the request" }],
          [{ ar: "التحقق من الإشعار", en: "Notification verification" }, { ar: "التحقق من توقيع المزود قبل أي تغيير في حالة الطلب", en: "Verify the provider's signature before any order-state change" }],
          [{ ar: "منع التكرار", en: "Idempotency" }, { ar: "معالجة كل إشعار مرة واحدة حتى لو وصل أكثر من مرة", en: "Process each notification once even if it arrives twice" }],
          [{ ar: "عدم تخزين البطاقات", en: "No stored card data" }, { ar: "صفحة دفع المزود أو رموز بديلة فقط", en: "Provider-hosted page or tokens only" }],
          [{ ar: "المطابقة", en: "Reconciliation" }, { ar: "مطابقة يومية بين تقرير المزود وسجل الطلبات", en: "Daily reconciliation of the provider report against orders" }],
          [{ ar: "فصل المفاتيح", en: "Key separation" }, { ar: "مفاتيح الاختبار والإنتاج منفصلة ولا تظهر في الكود", en: "Test and live keys kept apart and out of the code" }],
        ],
      }));
    }

    // ---------------------------------------------------------------- AI (only with ai)
    if (F.ai) {
      out.push(k.section({ ar: "أمن مكونات الذكاء الاصطناعي", en: "AI security and safety" }));
      out.push(k.p({
        ar: "تضيف مكونات الذكاء الاصطناعي مخاطر لا تغطيها الضوابط التقليدية، لأن مدخلاتها نص حر ومخرجاتها غير حتمية؛ ويلخص الجدول هذه المخاطر وضوابطها.",
        en: "AI components add risks that conventional controls do not cover, because their input is free text and their output is not deterministic; the table lists these risks and their controls.",
      }));
      out.push(k.table({
        caption: { ar: "مخاطر الذكاء الاصطناعي وضوابطها", en: "AI risks and controls" }, id: "c16-ai", cls: "small", widths: ["26%", "40%", "34%"],
        head: [{ ar: "الخطر", en: "Risk" }, { ar: "الوصف", en: "Description" }, { ar: "الضابط", en: "Control" }],
        rows: [
          [{ ar: "حقن التعليمات", en: "Prompt injection" }, { ar: "نص من المستخدم أو من مستند يغيّر سلوك النموذج", en: "Text from the user or a document changes the model's behaviour" }, { ar: "فصل التعليمات عن البيانات وتقييد الأدوات", en: "Separate instructions from data; restrict tools" }],
          [{ ar: "تسرب البيانات", en: "Data leakage" }, { ar: "ظهور بيانات مستخدم في إجابة مستخدم آخر", en: "One user's data appears in another user's answer" }, { ar: "تصفية الاسترجاع بهوية المستخدم في الخادم", en: "Filter retrieval by the user's identity on the server" }],
          [{ ar: "الإجابات المختلقة", en: "Fabricated answers" }, { ar: "إجابة واثقة غير صحيحة", en: "A confident but wrong answer" }, { ar: "الإجابة من مصادر النظام مع الإحالة إليها", en: "Answer from system sources and cite them" }],
          [{ ar: "إساءة الاستهلاك", en: "Cost abuse" }, { ar: "استهلاك مكثف يرفع التكلفة", en: "Heavy use that drives up cost" }, { ar: "حدود لكل مستخدم وسقف للإنفاق", en: "Per-user limits and a spend cap" }],
          [{ ar: "عرض مخرجات غير آمنة", en: "Unsafe output rendering" }, { ar: "مخرجات تحتوي شيفرة تُنفذ في المتصفح", en: "Output containing code that runs in the browser" }, { ar: "عرض المخرجات كنص آمن", en: "Render output as safe text" }],
          [{ ar: "كشف المفاتيح", en: "Key exposure" }, { ar: "ظهور مفتاح المزود في الواجهة", en: "The provider key appears in the client" }, { ar: "الاستدعاء من الخادم فقط", en: "Call the model from the server only" }],
        ],
      }));
    }

    // ---------------------------------------------------------------- Privacy (only with personal data)
    if (privacyOn) {
      out.push(k.section({ ar: "الخصوصية وحماية البيانات الشخصية", en: "Privacy and personal-data protection" }));
      out.push(k.p({
        ar: "يعالج النظام بيانات شخصية، فعليه الالتزام بالمبادئ المشتركة في قوانين حماية البيانات الشخصية المطبقة على مستخدميه: مشروعية المعالجة وشفافيتها، وتحديد الغرض، وتقليل البيانات إلى الضروري، ودقتها، وتحديد مدة الاحتفاظ، وتأمينها، وتمكين صاحب البيانات من حقوقه.",
        en: "The system processes personal data and so must follow the principles common to the personal-data protection laws that apply to its users: lawful and transparent processing, purpose limitation, data minimisation, accuracy, limited retention, security, and the data subject's rights.",
      }));
      out.push(k.p(asBuilt("privacyPolicy",
        { ar: `وللنظام سياسة خصوصية منشورة${evp("privacyPolicy").ar}.`, en: `The system has a published privacy policy${evp("privacyPolicy").en}.` },
        { ar: "لا توجد سياسة خصوصية منشورة بعد؛ ويُوصى بنشر سياسة تبين ما يُجمع ولماذا ومدة الاحتفاظ به وكيف يمارس صاحب البيانات حقوقه.", en: "No privacy policy is published yet. Recommended: publish one that says what is collected, why, for how long, and how people exercise their rights." })));
      out.push(k.table({
        caption: { ar: "سجل البيانات الشخصية", en: "Personal-data inventory" }, id: "c16-pdi", cls: "small", widths: ["26%", "44%", "30%"],
        head: [{ ar: "الجدول", en: "Table" }, { ar: "الحقول الشخصية", en: "Personal fields" }, { ar: "الحماية", en: "Protection" }],
        rows: personalTables.slice(0, 25).map((a) => [tableName(a), codes([...a.personal, ...a.secret]), protect(a)]),
      }));
      out.push(k.table({
        caption: { ar: "حقوق صاحب البيانات وكيف يدعمها النظام", en: "Data-subject rights and how the system supports them" }, id: "c16-rights", cls: "small", widths: ["20%", "64%", "16%"],
        head: [{ ar: "الحق", en: "Right" }, { ar: "الدعم في النظام", en: "Support in the system" }, { ar: "الحالة", en: "Status" }],
        rows: [
          // [right, PRACTICES key, in place, recommended]; there is no key for access, so it follows the account page
          [{ ar: "حق الاطلاع", en: "Access" }, "accountEdit", { ar: `يطّلع المستخدم على بيانات حسابه في الصفحة التي يعدّلها منها${evp("accountEdit").ar}`, en: `Users see their account data on the page where they edit it${evp("accountEdit").en}` }, ui ? { ar: "يُوصى بصفحة يعرض فيها المستخدم بيانات حسابه وسجله", en: "Recommended: a page where users view their own account data and history" } : { ar: "يُوصى بطريقة يطّلع بها صاحب البيانات على بياناته، عبر الواجهة البرمجية أو بطلب موثق", en: "Recommended: a way for data subjects to see their data, through the API or by a recorded request" }],
          [{ ar: "حق التصحيح", en: "Rectification" }, "accountEdit", { ar: `تعديل البيانات الشخصية من صفحة الحساب${evp("accountEdit").ar}`, en: `Personal data edited from the account page${evp("accountEdit").en}` }, ui ? { ar: "يُوصى بتمكين المستخدم من تعديل بياناته الشخصية من صفحة الحساب", en: "Recommended: let users edit their personal data from an account page" } : { ar: "يُوصى بطريقة يصحح بها صاحب البيانات بياناته الشخصية، عبر الواجهة البرمجية أو بطلب موثق", en: "Recommended: a way for data subjects to correct their personal data, through the API or by a recorded request" }],
          [{ ar: "حق الحذف", en: "Erasure" }, "accountDeletion", { ar: `حذف الحساب عند الطلب${evp("accountDeletion").ar}، مع إخفاء هوية ما يلزم الاحتفاظ به قانونًا`, en: `Account deletion on request${evp("accountDeletion").en}, anonymising records that must be kept by law` }, { ar: "يُوصى بحذف الحساب عند الطلب، مع إخفاء هوية ما يلزم الاحتفاظ به قانونًا", en: "Recommended: account deletion on request, anonymising records that must be kept by law" }],
          [{ ar: "حق نقل البيانات", en: "Portability" }, "dataExport", { ar: `تصدير بيانات المستخدم بصيغة مقروءة آليًا${evp("dataExport").ar}`, en: `Export of the user's data in a machine-readable format${evp("dataExport").en}` }, { ar: "يُوصى بتصدير بيانات المستخدم بصيغة مقروءة آليًا", en: "Recommended: export of the user's data in a machine-readable format" }],
          [{ ar: "حق الاعتراض", en: "Objection" }, "marketingConsent", { ar: `رسائل تسويقية بموافقة فقط، مع إيقافها في أي وقت${evp("marketingConsent").ar}`, en: `Marketing messages only with consent, with opt-out at any time${evp("marketingConsent").en}` }, { ar: "يُوصى بألا تُرسل رسائل تسويقية إلا بموافقة، مع إمكان إيقافها في أي وقت", en: "Recommended: marketing messages only with consent, with opt-out at any time" }],
        ].map(([right, key, done, rec]) => (has(key) ? [t(right), t(asBuilt(key, done)), spill("done")] : [t(right), t(plan(rec)), spill("plan")])),
      }));
    }

    // ---------------------------------------------------------------- Verification and incident response
    out.push(k.section({ ar: "التحقق الأمني والاستجابة للحوادث", en: "Security verification and incident response" }));
    const tst = chap(k, "12-testing");
    const scanTxt = plan({ ar: "ويُوصى بفحص آلي للاعتماديات في كل بناء، وبمراجعة أمنية قبل كل إصدار رئيسي.", en: "Recommended: automated dependency scanning on every build and a security review before each major release." });
    out.push(k.p({
      ar: `${!secTests.length ? "لا تضم خطة الاختبار بعد اختبارات أمنية؛ ويُوصى بإضافة اختبار لكل ضابط في هذا الفصل." : allRun ? `يُتحقق من الضوابط باختبارات أمنية ضمن خطة الاختبار${tst ? ` (${tst})` : ""}.` : nRun ? `يُتحقق من الضوابط باختبارات أمنية ضمن خطة الاختبار${tst ? ` (${tst})` : ""}: نُفِّذ منها ${nRun} من ${secTests.length}، والباقي مخطط لم يُنفَّذ بعد.` : `سيُتحقق من الضوابط باختبارات أمنية مخطط لها ضمن خطة الاختبار${tst ? ` (${tst})` : ""}، ولم يُنفَّذ أي منها بعد.`} ${t(scanTxt)}`,
      en: `${!secTests.length ? "The test plan has no security tests yet; a test for each control in this chapter is recommended." : allRun ? `Controls are verified by the security tests in the test plan${tst ? ` (${tst})` : ""}.` : nRun ? `Controls are verified by the security tests in the test plan${tst ? ` (${tst})` : ""}: ${nRun} of ${secTests.length} ${nRun === 1 ? "has" : "have"} been run; ${secTests.length - nRun === 1 ? "the other is" : "the others are"} planned and not run yet.` : `Controls are to be verified by security tests planned in the test plan${tst ? ` (${tst})` : ""}; none has been run yet.`} ${t(scanTxt)}`,
    }));
    if (secTests.length) out.push(k.table({
      caption: { ar: "حالات الاختبار الأمنية", en: "Security test cases" }, id: "c16-tests", cls: "small", widths: ["12%", "62%", "26%"],
      head: [{ ar: "الحالة", en: "Case" }, { ar: "الوصف", en: "Description" }, allRun ? { ar: "تتحقق من", en: "Verifies" } : nRun ? { ar: "المتطلبات", en: "Requirements" } : { ar: "ستتحقق من", en: "Will verify" }],
      rows: secTests.map((x) => [`<span class="nw">${x.id}</span>${nRun && !ran(x) ? ` ${t({ ar: "(مخطط)", en: "(planned)" })}` : ""}`, t(T(x)), ids(k, [...(x.fr ?? []), ...(x.nfr ?? [])])]),
    }));
    out.push(D.fig("c16-incident", D.flow([
      { icon: "shield", title: { ar: "الاستعداد", en: "Prepare" }, text: { ar: "أدوار وخطة وجهات اتصال", en: "roles, plan, contacts" } },
      { icon: "eye", title: { ar: "الاكتشاف", en: "Detect" }, text: { ar: "تنبيه أو بلاغ", en: "alert or report" } },
      { icon: "lock", title: { ar: "الاحتواء", en: "Contain" }, text: { ar: "إيقاف الضرر وتغيير المفاتيح", en: "stop the damage, rotate keys" } },
      { icon: "wrench", title: { ar: "المعالجة والاستعادة", en: "Recover" }, text: { ar: "إصلاح السبب واستعادة الخدمة", en: "fix the cause, restore service" } },
      { icon: "doc", title: { ar: "الدروس المستفادة", en: "Learn" }, text: { ar: "تقرير وتحسين الضوابط", en: "report, improve controls" } },
    ], { boxH: 84, loop: true, loopLabel: { ar: "تحسين الضوابط", en: "improve controls" } }), { caption: { ar: "دورة الاستجابة للحوادث الأمنية", en: "Security incident-response cycle" } }));
    if (privacyOn) out.push(k.important({
      ar: "عند تسرب بيانات شخصية يُقيَّم الحادث فورًا، وتُبلَّغ الجهة المختصة والمتأثرون في المهلة التي يحددها القانون المطبق، ويُوثَّق كل إجراء.",
      en: "If personal data leaks, the incident is assessed at once, the competent authority and the people affected are notified within the period the applicable law sets, and every action is recorded.",
    }));

    // ---------------------------------------------------------------- Ethics
    out.push(k.section({ ar: "أخلاقيات المهنة والمسؤولية", en: "Professional ethics and responsibility" }));
    out.push(k.p({
      ar: "تضع مدونة أخلاقيات هندسة البرمجيات المشتركة بين ACM وIEEE ثمانية مبادئ لسلوك المهندس، ويبين الجدول ما يعنيه كل مبدأ لهذا المشروع.",
      en: "The joint ACM/IEEE Software Engineering Code of Ethics sets eight principles for an engineer's conduct; the table shows what each means for this project.",
    }));
    out.push(k.table({
      caption: { ar: "مبادئ مدونة ACM/IEEE لأخلاقيات هندسة البرمجيات وتطبيقها", en: "ACM/IEEE Software Engineering Code of Ethics principles and their application" }, id: "c16-ethics", cls: "small", widths: ["18%", "38%", "44%"],
      head: [{ ar: "المبدأ", en: "Principle" }, { ar: "المضمون", en: "What it asks" }, { ar: "التطبيق في المشروع", en: "Application in the project" }],
      rows: ETHICS,
    }));
    out.push(k.sub({ ar: "تراخيص المكونات الخارجية", en: "Third-party licences" }));
    out.push(k.p({
      ar: `يعتمد النظام على مكونات مفتوحة المصدر${hasExt ? " وخدمات خارجية" : ""}${P.stack?.length ? `، منها ${P.stack.map((s) => L(s.tech)).join("، ")}` : ""}، ولكل منها ترخيص يحدد شروط الاستخدام والتوزيع.`,
      en: `The system relies on open-source components${hasExt ? " and external services" : ""}${P.stack?.length ? `, including ${P.stack.map((s) => s.tech).join(", ")}` : ""}; each carries a licence that sets the terms of use and distribution.`,
    }));
    out.push(k.checklist([
      { ar: "تسجيل ترخيص كل اعتمادية مباشرة في سجل المكونات", en: "Record the licence of every direct dependency in the component register" },
      { ar: "التأكد من توافق التراخيص مع طريقة توزيع النظام", en: "Check licence compatibility with how the system is distributed" },
      { ar: "الإبقاء على إشعارات حقوق النشر المطلوبة", en: "Keep the required copyright notices" },
      ...(hasExt ? [{ ar: "مراجعة شروط الخدمات الخارجية قبل إرسال بيانات المستخدمين إليها", en: "Review the terms of external services before sending them user data" }] : []),
    ], { caption: { ar: "قائمة مراجعة التراخيص", en: "Licence checklist" } }));
    return out;
  },
};
