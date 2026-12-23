// Appendix C — Syllabus coverage. Include it only when the user gives a syllabus, handbook or course outline the document
// must cover (a graduation project, a course assignment). It maps every syllabus topic to the chapter or section that
// applies it, resolved against the built table of contents, so section numbers are never typed by hand.
//
// A writer customises: replace SYLLABUS with the user's syllabus, in your own words (never copy its text). A ref is
//   "12-testing"     the whole chapter (file stem; appendices too: "D-glossary-formulas")
//   "12-testing:3"   section 3 of that chapter (shown with its real number and title)
// A topic whose chapter is not in the document, or whose section does not exist, is reported by the build
// (unresolved) and lowers the coverage figure: the final build refuses it until the mapping or the document is fixed.
// Topic names are the syllabus's words (theory()), not claims about the project: "continuous integration" as a topic
// does not mean the project has it.
import { makeDiag } from "../diag.mjs";
import { arW, chapNo, theory } from "./_lib.mjs";

// Sample syllabus: the usual units of an undergraduate software engineering course.
export const SYLLABUS = [
  { ar: "أساسيات هندسة البرمجيات", en: "Software engineering foundations", rows: [
    [{ ar: "تعريف هندسة البرمجيات وخصائص المنتج البرمجي", en: "What software engineering is; characteristics of software" }, ["01-introduction:1"]],
    [{ ar: "بيان المشكلة والأهداف القابلة للقياس", en: "Problem statement and measurable objectives" }, ["01-introduction"]], // whole chapter: its problem and objectives sections exist only when the model has them
  ] },
  { ar: "نماذج العملية", en: "Process models", rows: [
    [{ ar: "دورة حياة التطوير والنماذج التقليدية", en: "SDLC and plan-driven models" }, ["02-process-model"]],
    [{ ar: "التطوير الرشيق وسكرم", en: "Agile development and Scrum" }, ["02-process-model"]],
  ] },
  { ar: "المتطلبات والتحليل", en: "Requirements and analysis", rows: [
    [{ ar: "المتطلبات الوظيفية وغير الوظيفية", en: "Functional and non-functional requirements" }, ["03-requirements"]],
    [{ ar: "نماذج التحليل: حالات الاستخدام وتدفق البيانات", en: "Analysis models: use cases and data flow" }, ["04-analysis-models"]],
  ] },
  { ar: "التصميم", en: "Design", rows: [
    [{ ar: "المعمارية ومبادئ التصميم", en: "Architecture and design principles" }, ["05-architecture-design"]],
    [{ ar: "تصميم البيانات والواجهات", en: "Data and interface design" }, ["06-data-design", "07-interface-design"]],
  ] },
  { ar: "إدارة المشروع", en: "Project management", rows: [
    [{ ar: "تقدير الحجم والجهد والتكلفة", en: "Size, effort and cost estimation" }, ["08-estimation"]],
    [{ ar: "الجدولة والمسار الحرج والقيمة المكتسبة", en: "Scheduling, critical path and earned value" }, ["09-planning-scheduling"]],
    [{ ar: "إدارة المخاطر", en: "Risk management" }, ["10-risk-control"]],
  ] },
  { ar: "الجودة والاختبار", en: "Quality and testing", rows: [
    [{ ar: "ضمان الجودة والمراجعات", en: "Quality assurance and reviews" }, ["11-quality"]],
    [{ ar: "تقنيات الاختبار ومستوياته", en: "Test techniques and levels" }, ["12-testing"]],
    [{ ar: "الاعتمادية ومقاييس البرمجيات", en: "Reliability and software metrics" }, ["15-reliability-metrics:1", "15-reliability-metrics:2"]],
  ] },
  { ar: "التشغيل والتطور", en: "Operation and evolution", rows: [
    [{ ar: "النشر والتكامل المستمر", en: "Deployment and continuous integration" }, ["13-deployment-devops"]],
    [{ ar: "الصيانة وإدارة الإعدادات", en: "Maintenance and configuration management" }, ["14-maintenance-scm"]],
    [{ ar: "الأمن وأخلاقيات المهنة", en: "Security and professional ethics" }, ["16-security-ethics"]],
    [{ ar: "التتبع والمصطلحات", en: "Traceability and terminology" }, ["A-traceability", "D-glossary-formulas"]],
  ] },
];

// The previous render's table of contents (the build renders at least twice): lets this appendix name sections of
// chapters that come after it, which the current render has not reached yet.
let prevToc = null;

export default {
  appendix: true,
  title: { ar: "تغطية موضوعات المنهج", en: "Syllabus Coverage" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const st = k.state;
    const toc = () => [...st.toc, ...(prevToc ?? []).filter((e) => !st.toc.some((x) => x.no === e.no && x.level === e.level))];
    const missing = [];
    // → { html, ok }
    const resolve = (ref, topic) => {
      const [stem, sec] = ref.split(":");
      const no = chapNo(k, stem);
      if (!no) { missing.push(`Appendix C: "${topic.en}" → chapter ${stem} is not in this document`); return { html: `<span class="pill hi">${t({ ar: "غير مشمول", en: "not covered" })}</span>`, ok: false }; }
      const want = sec ? `${no}.${sec}` : no, level = sec ? 2 : 1;
      const hit = toc().find((e) => e.level === level && e.no === want);
      if (hit) return { html: `<a class="xref" href="#${hit.id}"><bdi dir="ltr" class="nw">${hit.no}</bdi></a> ${k.esc(hit.title)}`, ok: true };
      const reached = st.toc.some((e) => e.level === 1 && e.no === no) || prevToc;
      if (reached) { missing.push(`Appendix C: "${topic.en}" → section ${want} (${ref}) does not exist`); return { html: `<bdi dir="ltr" class="nw">${want}</bdi> <span class="pill hi">${t({ ar: "غير موجود", en: "missing" })}</span>`, ok: false }; }
      return { html: `<bdi dir="ltr" class="nw">${want}</bdi>`, ok: true }; // first render, chapter not reached yet
    };
    const groups = SYLLABUS.map((g) => ({ ...g, rows: g.rows.map(([topic, refs]) => { const rs = refs.map((r) => resolve(r, topic)); return { topic, html: rs.map((r) => r.html).join("<br>"), ok: rs.every((r) => r.ok) }; }) }));
    const topics = groups.reduce((s, g) => s + g.rows.length, 0), covered = groups.reduce((s, g) => s + g.rows.filter((r) => r.ok).length, 0);
    const pct = topics ? Math.round((covered / topics) * 100) : 0;
    st.unresolved.push(...missing);
    prevToc = st.toc;

    const out = [];
    out.push(k.p({
      ar: "يربط هذا الملحق كل موضوع من موضوعات المنهج المعتمد للمشروع بالفصل أو القسم الذي طُبق فيه على النظام، ليتحقق المراجع من اكتمال التغطية. وتُقرأ أرقام الأقسام وعناوينها آليًا من جدول المحتويات عند بناء الوثيقة، ويُبلَّغ عن أي موضوع لا يقابله قسم موجود.",
      en: "This appendix links every topic of the syllabus adopted for the project to the chapter or section where it is applied to the system, so a reviewer can verify complete coverage. Section numbers and titles are read from the table of contents when the document is built, and any topic without an existing section is reported.",
    }));
    out.push(D.fig("apC-tiles", D.tiles([
      { value: String(SYLLABUS.length), label: { ar: `${arW(SYLLABUS.length, "وحدة", "وحدات")} في المنهج`, en: "syllabus units" }, color: "brand" },
      { value: String(topics), label: { ar: arW(topics, "موضوع مرتبط", "موضوعات مرتبطة", "موضوعًا مرتبطًا"), en: "topics mapped" }, color: "sky" },
      { value: `${pct}%`, label: { ar: "نسبة التغطية", en: "coverage" }, color: pct === 100 ? "mint" : "rose" },
    ]), { caption: { ar: "ملخص تغطية موضوعات المنهج", en: "Syllabus coverage summary" } }));
    out.push(k.section({ ar: "خريطة التغطية", en: "Coverage map" }));
    // Split the map into tables of about 22 rows so no table runs over several pages unbroken.
    const chunks = []; let cur = [];
    groups.forEach((g) => { if (cur.length && cur.reduce((s, x) => s + x.rows.length, 0) + g.rows.length > 22) { chunks.push(cur); cur = []; } cur.push(g); });
    if (cur.length) chunks.push(cur);
    chunks.forEach((ch, i) => out.push(k.table({
      caption: chunks.length > 1 ? { ar: `خريطة تغطية المنهج (${i + 1} من ${chunks.length})`, en: `Syllabus coverage map (${i + 1} of ${chunks.length})` } : { ar: "خريطة تغطية المنهج", en: "Syllabus coverage map" },
      id: `apC-map-${i + 1}`, cls: "small", widths: ["22%", "38%", "40%"],
      head: [{ ar: "الوحدة", en: "Unit" }, { ar: "الموضوع", en: "Topic" }, { ar: "موضع التطبيق في هذه الوثيقة", en: "Where it is applied in this document" }],
      rows: ch.flatMap((g) => g.rows.map((r, j) => [j === 0 ? theory(`<b>${t(g)}</b>`) : "", theory(t(r.topic)), r.html])),
    })));
    if (pct < 100) out.push(k.caution({
      ar: `${topics - covered} من الموضوعات بلا قسم مقابل؛ يُضاف القسم أو يُصحح الربط قبل اعتماد الوثيقة.`,
      en: `${topics - covered} topic${topics - covered === 1 ? " has" : "s have"} no matching section; add the section or correct the mapping before approval.`,
    }));
    return out;
  },
};
