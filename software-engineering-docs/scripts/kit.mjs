// Building blocks for a formal manual. Every function returns an HTML string; the kit numbers
// chapters, sections, figures and tables and collects the table of contents.
//
//   k.t({ ar, en })              pick the text for the document language (a plain string passes through)
//   k.section(title)             numbered heading 3.2 (in the TOC)      k.sub(title)  numbered 3.2.1 (not in the TOC)
//   k.p(html)  k.list(items, { ordered })  k.pageBreak()
//   k.ui("حفظ")                  a UI label exactly as on screen («حفظ» in Arabic, bold in English)
//   k.path("Sales", "New sale")  a menu path  «Sales» → «New sale»
//   k.key("Ctrl+K")  k.code("DATABASE_URL")   a keyboard key / a technical value (kept left-to-right)
//   k.ltr("9:00–17:00")          keeps a range, time, version or phone format left-to-right inside Arabic text
//   k.procedure({ title, who, prerequisites: [], steps: [], result })      numbered task steps
//   k.figure(name, { caption, callouts: [[n, text]], size: "full"|"wide"|"half"|"phone" })
//   k.table({ caption, head: [], rows: [[]], widths: ["30%", …], id })   numbered table
//   k.fields([[label, required(bool), description]], { caption })        form field table
//   k.messages([[message, cause, action]], { caption })                  messages exactly as shown + what to do
//   k.troubleshoot([[problem, cause, solution]], { caption })            FAQ / troubleshooting table
//   k.checklist([item, …], { caption })                                  ☐ checklist (routine tasks, handover, training)
//   k.signatures([role, …], { caption })                                 empty name / title / date / signature rows
//   k.note(html)  k.tip(html)  k.important(html)  k.caution(html)
//   k.roles({ roles: [], rows: [[task, …cells]] })   permission matrix ("✓" / "—" / text)
//   k.glossary([[term, definition]])
//   k.ref.figure(name) / k.ref.table(id)   "الشكل 3-2" / "Figure 3-2" as a link, for in-text references
//   k.tbd(text)                  marks an unconfirmed fact; the build and check report it
import { readFileSync, existsSync } from "node:fs";

const L = {
  ar: {
    figure: "الشكل", table: "الجدول", note: "ملاحظة", tip: "إرشاد", important: "مهم", caution: "تنبيه",
    contents: "جدول المحتويات", figures: "قائمة الأشكال", tables: "قائمة الجداول", control: "بيانات الوثيقة",
    revisions: "سجل الإصدارات", version: "الإصدار", date: "التاريخ", author: "المُعِد", name: "الاسم", jobTitle: "الصفة",
    change: "وصف التغيير", preparedBy: "إعداد", reviewedBy: "مراجعة", approvedBy: "اعتماد", signature: "التوقيع",
    classification: "درجة التصنيف", status: "حالة الوثيقة", draft: "مسودة", final: "معتمدة", chapter: "الفصل", appendix: "الملحق",
    approvals: "الاعتماد", team: "فريق المشروع والإشراف", member: "الاسم", memberRole: "الدور", distribution: "قائمة التوزيع", copy: "رقم النسخة", holder: "الجهة / الصفة", references: "الوثائق ذات الصلة",
    audience: "الفئة المستهدفة", who: "المسؤول عن التنفيذ", prerequisites: "المتطلبات المسبقة", steps: "الخطوات",
    result: "النتيجة المتوقعة", procedure: "الإجراء", missing: "صورة غير متوفرة", docTitle: "عنوان الوثيقة",
    docNumber: "رقم الوثيقة", organization: "الجهة", product: "النظام", field: "الحقل", required: "إلزامي",
    description: "الوصف", yes: "نعم", no: "لا", term: "المصطلح", definition: "التعريف", task: "المهمة",
    callout: "الرقم", element: "العنصر", page: "صفحة", of: "من", tbd: "يحتاج تأكيد",
    message: "الرسالة", cause: "السبب", action: "الإجراء المطلوب", problem: "المشكلة", solution: "الحل", item: "البند", done: "تم",
  },
  en: {
    figure: "Figure", table: "Table", note: "Note", tip: "Tip", important: "Important", caution: "Caution",
    contents: "Contents", figures: "List of Figures", tables: "List of Tables", control: "Document Control",
    revisions: "Revision History", version: "Version", date: "Date", author: "Author", name: "Name", jobTitle: "Title",
    change: "Description of change", preparedBy: "Prepared by", reviewedBy: "Reviewed by", approvedBy: "Approved by", signature: "Signature",
    classification: "Classification", status: "Document status", draft: "Draft", final: "Approved", chapter: "Chapter", appendix: "Appendix",
    approvals: "Approval", team: "Project Team and Supervision", member: "Name", memberRole: "Role", distribution: "Distribution List", copy: "Copy no.", holder: "Holder", references: "Related Documents",
    audience: "Audience", who: "Performed by", prerequisites: "Before you begin", steps: "Steps",
    result: "Expected result", procedure: "Procedure", missing: "Screenshot not available", docTitle: "Document title",
    docNumber: "Document number", organization: "Organization", product: "System", field: "Field", required: "Required",
    description: "Description", yes: "Yes", no: "No", term: "Term", definition: "Definition", task: "Task",
    callout: "No.", element: "Element", page: "Page", of: "of", tbd: "To be confirmed",
    message: "Message", cause: "Cause", action: "What to do", problem: "Problem", solution: "Solution", item: "Item", done: "Done",
  },
};
const APPENDIX = {
  ar: ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي", "ك", "ل", "م", "ن"],
  en: "ABCDEFGHIJKLMN".split(""),
};

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;
// Arabic list entries: isolate each Latin run (with inner spaces, dashes, = and balanced brackets) so it keeps its order.
const bidiAr = (h) => h.replace(/[A-Za-z0-9][A-Za-z0-9()._\-\/:+&;#=–×' ]*[A-Za-z0-9)]/g, (m) => {
  let run = m; let tail = "";
  const bal = (x) => (x.match(/\(/g) || []).length - (x.match(/\)/g) || []).length;
  while (run.endsWith(")") && bal(run) < 0) { tail = ")" + tail; run = run.slice(0, -1); }
  return /[A-Za-z]/.test(run) ? `<bdi dir="ltr">${run}</bdi>${tail}` : m;
});
// Rules the kit's own markup needs, injected before style.css (which can override them), so a project whose
// style.css predates them still renders correctly: captions in the table header row, unbreakable short runs.
const BASE_CSS = `<style>table.tbl thead th.tcap{background:none!important;color:var(--muted,#5d6576);font-weight:400;font-size:9.5pt;padding:0 0 1.5mm;border:none;text-align:start}table.tbl thead th.tcap b{color:var(--ink,#1f2430);font-weight:700}.nw{white-space:nowrap}</style>`;
const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, "");
/** ASCII ids only: they become PDF named destinations, which the build reads back to find each heading's page. */
const safeId = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
export const isDraft = (config) => (config.status ?? "draft") !== "final";

export function createKit({ config, root, pages = {}, known = { figs: {}, tabs: {} } }) {
  const lang = config.lang === "en" ? "en" : "ar";
  const lb = L[lang];
  const shotsDir = new URL("shots/", root);
  const st = { n: 0, ch: 0, appx: 0, label: "", sec: 0, subsec: 0, fig: 0, tab: 0, toc: [], figs: {}, tabs: {},
    figList: [], tabList: [], missing: [], tbd: [], unresolved: [], appendix: false };

  const t = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v[lang] ?? v.ar ?? v.en ?? "" : v ?? "");
  const pageOf = (id) => pages[id] ?? "";
  // "2-1" after Arabic text is displayed "1-2" by the bidi rules; an LTR isolate keeps figure/table numbers readable.
  const num = (no) => (lang === "ar" && /^\d/.test(no) ? `<bdi dir="ltr">${no}</bdi>` : no);

  const k = {
    lang, labels: lb, config, t, esc, state: st,
    ui: (s) => `<span class="ui">${lang === "ar" ? `«${t(s)}»` : t(s)}</span>`,
    path: (...parts) => parts.map((x) => k.ui(x)).join(`<span class="arrow">${lang === "ar" ? " ← " : " → "}</span>`),
    key: (s) => `<kbd>${esc(t(s))}</kbd>`,
    code: (s) => `<code>${esc(t(s))}</code>`,
    ltr: (s) => { const v = t(s); return `<bdi dir="ltr"${strip(v).length <= 24 ? ' class="nw"' : ""}>${v}</bdi>`; }, // short runs never break across lines
    p: (s) => `<p>${t(s)}</p>`,
    list: (items, { ordered = false } = {}) => `<${ordered ? "ol" : "ul"} class="list">${items.map((x) => `<li>${t(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`,
    pageBreak: () => `<div class="pb"></div>`,
    tbd: (s) => { st.tbd.push(`${st.label}: ${strip(t(s))}`); return `<span class="tbd">[[TBD: ${t(s)}]]</span>`; },

    section(title) {
      st.sec += 1; st.subsec = 0;
      const no = `${st.label}.${st.sec}`; const id = `S${st.n}-${st.sec}`;
      st.toc.push({ level: 2, no, title: strip(t(title)), id });
      return `<h2 id="${id}" data-no="${no}"><span class="no">${no}</span> ${t(title)}</h2>`;
    },
    sub(title) {
      st.subsec += 1;
      return `<h3><span class="no">${st.label}.${st.sec}.${st.subsec}</span> ${t(title)}</h3>`;
    },

    admonition(kind, s) { return `<div class="adm ${kind}"><div class="adm-h">${lb[kind]}</div><div>${t(s)}</div></div>`; },
    note: (s) => k.admonition("note", s), tip: (s) => k.admonition("tip", s),
    important: (s) => k.admonition("important", s), caution: (s) => k.admonition("caution", s),

    procedure({ title = "", who = "", prerequisites = [], steps = [], result = "" } = {}) {
      const pre = prerequisites.length ? `<div class="pr-row"><b>${lb.prerequisites}:</b><ul>${prerequisites.map((x) => `<li>${t(x)}</li>`).join("")}</ul></div>` : "";
      const w = who ? `<div class="pr-row"><b>${lb.who}:</b> ${t(who)}</div>` : "";
      const st2 = `<ol class="steps">${steps.map((s, i) => `<li><span class="sn">${i + 1}</span><div>${t(s)}</div></li>`).join("")}</ol>`;
      const r = result ? `<div class="pr-result"><b>${lb.result}:</b> ${t(result)}</div>` : "";
      return `<div class="procedure"><div class="pr-h">${lb.procedure}${title ? `: ${t(title)}` : ""}</div>${w}${pre}<div class="pr-steps-h">${lb.steps}</div>${st2}${r}</div>`;
    },

    figure(name, { caption = "", callouts = [], size = "full" } = {}) {
      st.fig += 1; const no = `${st.label}-${st.fig}`; st.figs[name] = no;
      const id = `F-${safeId(name)}`;
      st.figList.push({ no, title: strip(t(caption)), id });
      const metaUrl = new URL(`${name}.json`, shotsDir);
      const cap = `<figcaption><b>${lb.figure} ${num(no)}:</b> ${t(caption)}</figcaption>`;
      if (!existsSync(metaUrl) || !existsSync(new URL(`${name}.jpg`, shotsDir))) {
        st.missing.push(name);
        return `<figure class="fig ${size}" id="${id}"><div class="missing">${lb.missing} [[MISSING: ${esc(name)}]]</div>${cap}</figure>`;
      }
      const m = JSON.parse(readFileSync(metaUrl, "utf8"));
      const R = 16; // keeps the whole badge inside the image
      const marks = (m.marks ?? []).map((q) => {
        // The box is the element plus 3 px, kept inside the image (an element at the edge of the crop would overflow it).
        const x0 = Math.max(q.x - 3, 1), y0 = Math.max(q.y - 3, 1), x1 = Math.min(q.x + q.w + 3, m.w - 1), y1 = Math.min(q.y + q.h + 3, m.h - 1);
        const box = `<div class="mk-box" style="left:${pct(x0, m.w)};top:${pct(y0, m.h)};width:${pct(x1 - x0, m.w)};height:${pct(y1 - y0, m.h)}"></div>`;
        // The badge sits on the box's top corner at the END of the reading direction (top-right in English,
        // top-left in Arabic): fields and buttons are usually empty there, so it hides no label or typed text.
        const corner = q.corner ?? "end";
        const atRight = (lang === "ar") === (corner === "start");
        const cx = atRight ? x1 : x0;
        const bx = Math.min(Math.max(cx, R), m.w - R), by = Math.min(Math.max(y0, R), m.h - R);
        return `${box}<div class="mk-n" style="left:${pct(bx, m.w)};top:${pct(by, m.h)}">${q.n}</div>`;
      }).join("");
      const legend = callouts.length
        ? `<table class="legend"><thead><tr><th>${lb.callout}</th><th>${lb.element}</th></tr></thead><tbody>${callouts.map(([n, s]) => `<tr><td><span class="mk-dot">${n}</span></td><td>${t(s)}</td></tr>`).join("")}</tbody></table>`
        : "";
      const onImage = new Set((m.marks ?? []).map((q) => q.n)), inLegend = new Set(callouts.map(([n]) => n));
      const odd = [...onImage].filter((n) => !inLegend.has(n)).concat([...inLegend].filter((n) => !onImage.has(n)));
      if (callouts.length && odd.length) st.unresolved.push(`figure "${name}": callout ${odd.join(", ")} is on the image or in the legend, not both`);
      return `<div class="fig-wrap"><figure class="fig ${size}" id="${id}"><div class="frame"><img src="shots/${encodeURIComponent(name)}.jpg" alt="${esc(strip(t(caption)))}">${marks}</div>${cap}</figure>${legend}</div>`;
    },

    table({ caption = "", head = [], rows = [], widths = [], id = "", numbered = true, cls = "" } = {}) {
      let capHtml = "", anchor = "";
      if (numbered) {
        st.tab += 1; const no = `${st.label}-${st.tab}`; if (id) st.tabs[id] = no;
        anchor = `T-${safeId(id || `${st.n}-${st.tab}`)}`;
        if (caption) st.tabList.push({ no, title: strip(t(caption)), id: anchor });
        capHtml = caption ? `<tr class="caprow"><th class="tcap" colspan="${Math.max(1, head.length)}"><b>${lb.table} ${num(no)}:</b> ${t(caption)}</th></tr>` : "";
      } else if (caption) capHtml = `<tr class="caprow"><th class="tcap" colspan="${Math.max(1, head.length)}">${t(caption)}</th></tr>`;
      const cols = widths.length ? `<colgroup>${widths.map((w) => `<col style="width:${w}">`).join("")}</colgroup>` : "";
      // Short tables stay on one page with their caption; long ones break between rows and repeat the header row.
      const keep = rows.length <= 8 ? " keep" : "";
      return `<table class="tbl ${cls}${keep}"${anchor ? ` id="${anchor}"` : ""}>${cols}
        <thead>${capHtml}<tr>${head.map((h) => `<th>${t(h)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${t(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    },
    fields: (rows, { caption = "", id = "" } = {}) => k.table({ caption, id, head: [lb.field, lb.required, lb.description], widths: ["28%", "12%", "60%"],
      rows: rows.map(([f, req, d]) => [k.ui(f), req ? lb.yes : lb.no, d]) }),
    messages: (rows, { caption = "", id = "" } = {}) => k.table({ caption, id, head: [lb.message, lb.cause, lb.action], widths: ["36%", "28%", "36%"],
      rows: rows.map(([m, c, a]) => [`<span class="msg">${t(m)}</span>`, c, a]) }),
    troubleshoot: (rows, { caption = "", id = "" } = {}) => k.table({ caption, id, head: [lb.problem, lb.cause, lb.solution], widths: ["32%", "30%", "38%"], rows }),
    checklist: (items, { caption = "", id = "" } = {}) => k.table({ caption, id, cls: "check", head: [lb.item, lb.done], widths: ["88%", "12%"],
      rows: items.map((x) => [x, `<span class="box"></span>`]) }),
    signatures: (roles, { caption = "", id = "" } = {}) => k.table({ caption, id, cls: "sign", head: ["", lb.name, lb.jobTitle, lb.date, lb.signature],
      widths: ["22%", "26%", "20%", "14%", "18%"], rows: roles.map((r) => [`<b>${t(r)}</b>`, "", "", "", ""]) }),
    roles: ({ roles, rows, caption = "", id = "" }) => k.table({ caption, id, head: [lb.task, ...roles], rows: rows.map((r) => r.map((c, i) => (i === 0 ? c : `<span class="cell-c">${t(c)}</span>`))) }),
    glossary: (rows, { caption = "", id = "" } = {}) => k.table({ caption, id, head: [lb.term, lb.definition], widths: ["28%", "72%"], rows: rows.map(([a, b]) => [`<b>${t(a)}</b>`, b]) }),

    ref: {
      figure: (name) => {
        const no = st.figs[name] ?? known.figs[name];
        if (!no) st.unresolved.push(`k.ref.figure("${name}"): no figure with this name`);
        return `<a class="xref" href="#F-${safeId(name)}">${lb.figure} ${no ? num(no) : "?"}</a>`;
      },
      table: (id) => {
        const no = st.tabs[id] ?? known.tabs[id];
        if (!no) st.unresolved.push(`k.ref.table("${id}"): no table with this id`);
        return `<a class="xref" href="#T-${safeId(id)}">${lb.table} ${no ? num(no) : "?"}</a>`;
      },
    },

    /** Renders one chapter module: { title, summary, audience, appendix, body(k) }. */
    renderChapter(mod) {
      const appendix = !!mod.appendix;
      if (appendix) { st.appx += 1; st.label = APPENDIX[lang][st.appx - 1]; } else { st.ch += 1; st.label = String(st.ch); }
      st.sec = 0; st.fig = 0; st.tab = 0; st.appendix = appendix; st.n += 1;
      const id = `C${st.n}`;
      const kind = appendix ? lb.appendix : lb.chapter;
      st.toc.push({ level: 1, no: st.label, kind, title: strip(t(mod.title)), id });
      const body = [].concat(mod.body ? mod.body(k) : []).join("\n");
      // The h1 holds the title only: Chromium builds the PDF bookmark from the heading's laid-out text, and an Arabic
      // "الفصل 3" styled differently inside the h1 comes out duplicated or reordered (tested on Chromium 159).
      return `<section class="chapter" id="${id}" data-no="${st.label}">
        <header class="ch-head"><div class="ch-kind">${kind} ${st.label}</div><h1>${t(mod.title)}</h1>
        ${mod.summary ? `<p class="ch-sum">${t(mod.summary)}</p>` : ""}
        ${mod.audience ? `<p class="ch-aud"><b>${lb.audience}:</b> ${t(mod.audience)}</p>` : ""}</header>
        ${body}</section>`;
    },

    cover() {
      const c = config;
      const meta = [[lb.version, c.version], [lb.date, c.date], [lb.docNumber, c.docNumber], [lb.classification, t(c.classification)],
        [lb.status, isDraft(c) ? lb.draft : lb.final]].filter(([, v]) => v);
      // The cover title is not a heading, so the PDF bookmarks start with the document control page.
      return `<section class="cover"><div class="cv-band"></div>
        ${c.logo && existsSync(new URL(c.logo, root)) ? `<div class="cv-logo"><img src="${esc(c.logo)}" alt=""></div>` : ""}
        <div class="cv-org">${t(c.organization)}</div>
        <div class="cv-title">${t(c.title)}</div>
        ${c.subtitle ? `<div class="cv-sub">${t(c.subtitle)}</div>` : ""}
        ${c.coverExtra ? t(c.coverExtra) : ""}
        <table class="cv-meta">${meta.map(([a, b]) => `<tr><th>${a}</th><td>${esc(t(b))}</td></tr>`).join("")}</table>
        ${c.coverNote ? `<div class="cv-note">${t(c.coverNote)}</div>` : ""}</section>`;
    },

    docControl() {
      const c = config; const a = c.approvals ?? {};
      const plain = (o) => k.table({ ...o, numbered: false });
      const info = plain({ head: [lb.docTitle, t(c.title)], widths: ["32%", "68%"], rows: [
        [lb.product, t(c.product ?? c.subtitle ?? "")], [lb.organization, t(c.organization)], [lb.docNumber, c.docNumber ?? "—"],
        [lb.version, c.version ?? "—"], [lb.date, c.date ?? "—"], [lb.classification, t(c.classification) || "—"],
        [lb.status, isDraft(c) ? lb.draft : lb.final]] });
      const people = [["preparedBy", a.preparedBy], ["reviewedBy", a.reviewedBy], ["approvedBy", a.approvedBy]];
      const sign = `<table class="tbl sign"><colgroup><col style="width:16%"><col style="width:28%"><col style="width:22%"><col style="width:14%"><col style="width:20%"></colgroup>
        <thead><tr><th></th><th>${lb.name}</th><th>${lb.jobTitle}</th><th>${lb.date}</th><th>${lb.signature}</th></tr></thead><tbody>
        ${people.map(([key, v]) => `<tr><th>${lb[key]}</th><td>${esc(t(v?.name ?? (typeof v === "string" ? v : "")))}</td><td>${esc(t(v?.role ?? ""))}</td><td>${esc(v?.date ?? "")}</td><td></td></tr>`).join("")}</tbody></table>`;
      const team = (c.team ?? []).length
        ? plain({ head: ["#", lb.member, lb.memberRole], widths: ["8%", "52%", "40%"], rows: c.team.map((m, i) => [String(i + 1), esc(t(m.name)), esc(t(m.role))]) }) : "";
      const rev = (c.revisions ?? []).length
        ? plain({ head: [lb.version, lb.date, lb.author, lb.change], widths: ["12%", "18%", "22%", "48%"],
          rows: c.revisions.map((r) => [esc(r.version), esc(r.date), esc(t(r.author)), t(r.change)]) }) : "";
      const dist = (c.distribution ?? []).length
        ? plain({ head: [lb.copy, lb.name, lb.holder], widths: ["14%", "40%", "46%"],
          rows: c.distribution.map((d, i) => [esc(d.copy ?? i + 1), esc(t(d.name)), esc(t(d.holder ?? d.role ?? ""))]) }) : "";
      const refs = (c.references ?? []).length
        ? plain({ head: [lb.docNumber, lb.docTitle], widths: ["30%", "70%"], rows: c.references.map((r) => [esc(r.number ?? ""), t(r.title)]) }) : "";
      return `<section class="control"><h1 class="plain-h">${lb.control}</h1>${info}
        <h2 class="plain-h2">${lb.approvals}</h2>${sign}
        ${team ? `<h2 class="plain-h2">${lb.team}</h2>${team}` : ""}
        ${rev ? `<h2 class="plain-h2">${lb.revisions}</h2>${rev}` : ""}
        ${dist ? `<h2 class="plain-h2">${lb.distribution}</h2>${dist}` : ""}
        ${refs ? `<h2 class="plain-h2">${lb.references}</h2>${refs}` : ""}</section>`;
    },

    toc() {
      const row = (cls, no, title, id) => `<li class="${cls}"><a href="#${id}"><span class="no">${no}</span><span class="tt">${lang === "ar" ? bidiAr(esc(title)) : esc(title)}</span><span class="dots"></span><span class="pg">${pageOf(id)}</span></a></li>`;
      const rows = st.toc.map((e) => (e.level === 1 ? row("l1", `${e.kind} ${e.no}`, e.title, e.id) : row("l2", e.no, e.title, e.id))).join("");
      const want = config.lists === true ? ["figures", "tables"] : [].concat(config.lists || []);
      const list = (kind, items, label) => (want.includes(kind) && items.length
        ? `<section class="toc lof"><h1 class="plain-h">${lb[kind]}</h1><ol>${items.map((e) => row("l2 wide", `${label} ${num(e.no)}`, e.title, e.id)).join("")}</ol></section>` : "");
      return `<section class="toc"><h1 class="plain-h">${lb.contents}</h1><ol>${rows}</ol></section>`
        + list("figures", st.figList, lb.figure) + list("tables", st.tabList, lb.table);
    },

    page(body) {
      const fontsUrl = new URL("fonts.css", root);
      const fonts = existsSync(fontsUrl) ? `<link rel="stylesheet" href="fonts.css">` : "";
      const accent = config.accent || config.accent2 ? `<style>:root{${config.accent ? `--accent:${esc(config.accent)};` : ""}${config.accent2 ? `--accent2:${esc(config.accent2)};` : ""}}</style>` : "";
      const q = (s) => JSON.stringify(strip(s).replace(/\n/g, " ")); // a CSS string
      const start = lang === "ar" ? "right" : "left", end = lang === "ar" ? "left" : "right";
      // Page margin boxes do not inherit the body font: pass the app font (fonts.css) or the fallback stack.
      const fontCss = existsSync(fontsUrl) ? readFileSync(fontsUrl, "utf8") : "";
      const family = /--doc-font:\s*([^;]+);/.exec(fontCss)?.[1] ?? `"Segoe UI", "Noto Sans Arabic", "Noto Naskh Arabic", Tahoma, "Geeza Pro", Arial, sans-serif`;
      const box = `font-family: ${family}; font-size: 8pt; color: #6b7280;`;
      const draft = isDraft(config);
      const right = `${t(config.title)}${config.version ? ` — ${lb.version} ${config.version}` : ""}${draft ? ` — ${lb.draft}` : ""}`;
      const left = [config.docNumber, t(config.classification)].filter(Boolean).join("  |  ");
      const running = `<style>@page {
        @top-${start} { ${box} content: ${q(t(config.organization))}; }
        @top-${end} { ${box} content: ${q(right)}; }
        @bottom-${start} { ${box} content: ${q(left)}; }
        @bottom-${end} { ${box} content: ${q(lb.page + " ")} counter(page) ${q(` ${lb.of} `)} counter(pages); }
      }
      @page :first { @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } }</style>`;
      // position: fixed repeats on every printed page in Chromium. The word is extractable text; check.mjs ignores it.
      const wm = draft ? `<div class="wm" aria-hidden="true">${lb.draft}</div>` : "";
      return `<!doctype html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8">
        <title>${esc(strip(t(config.title)))}</title>${fonts}${BASE_CSS}<link rel="stylesheet" href="style.css">${accent}${running}</head><body>${wm}${body}</body></html>`;
    },
  };
  return k;
}
