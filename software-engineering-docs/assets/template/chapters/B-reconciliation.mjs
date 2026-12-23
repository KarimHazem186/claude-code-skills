// Appendix B — Source reconciliation. Include it only when the document is rebuilt from an earlier report (a graduation
// report, an old SRS) whose parts disagree with each other or with the code. Built from RECON in data/model.mjs:
//   { id: "RC-01", kind: "conflict" | "gap" | "excluded", source: { ar, en } (where in the source), page: "45" or "12, 45"
//     (PRINTED page numbers of the source; a Markdown or text source has none, so give its section, e.g. "§3.2",
//     which is printed as given), conflict: { ar, en } (what disagrees or is missing), decision: { ar, en } }
// and the optional PROJECT.source = { title: { ar, en }, pageOffset: 6 } (PDF page = printed page + pageOffset).
// A writer customises: the PRECEDENCE order if the project's sources rank differently.
import { makeDiag } from "../diag.mjs";
import { PROJECT as P, RECON } from "../data/model.mjs";
import { arN } from "./_lib.mjs";

// Which source wins when two disagree, strongest first.
const PRECEDENCE = [
  { icon: "code", title: { ar: "النظام كما بُني", en: "The system as built" }, text: { ar: "الكود وقاعدة البيانات", en: "code and database" } },
  { icon: "doc", title: { ar: "الفصول التفصيلية", en: "Detailed chapters" }, text: { ar: "التصميم والتنفيذ في المصدر", en: "design and implementation in the source" } },
  { icon: "layers", title: { ar: "الملخصات والخطط", en: "Summaries and plans" }, text: { ar: "المقدمة والجداول الزمنية", en: "introduction and schedules" } },
  { icon: "chat", title: { ar: "المقابلات والافتراضات", en: "Interviews and assumptions" }, text: { ar: "ما لم يُنفذ بعد", en: "what was not built" } },
];

export default {
  appendix: true,
  title: { ar: "مطابقة المصدر وحل التعارضات", en: "Source Reconciliation" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const L = k.ltr;
    const src = P.source?.title ? t(P.source.title) : t({ ar: "التقرير الأصلي للمشروع", en: "the original project report" });
    const off = P.source?.pageOffset;
    const rows = RECON ?? [];
    const byKind = (kind) => rows.filter((r) => (r.kind ?? "conflict") === kind);
    const pg = (p) => (p === undefined || p === "" ? "—" : `<span class="ltrcell nw">${k.esc(String(p))}</span>`);
    const reg = (list, caption, id) => k.table({
      caption, id, cls: "small", widths: ["10%", "20%", "9%", "31%", "30%"],
      head: [{ ar: "الرمز", en: "ID" }, { ar: "الموضع في المصدر", en: "Where in the source" }, secs && !pages ? { ar: "القسم", en: "Section" } : { ar: "الصفحة", en: "Page" }, { ar: "التعارض أو الفجوة", en: "Conflict or gap" }, { ar: "القرار في هذه الوثيقة", en: "Decision in this document" }],
      rows: list.map((r) => [`<b class="nw">${r.id}</b>`, t(r.source ?? "—"), pg(r.page), t(r.conflict ?? "—"), t(r.decision ?? "—")]),
    });
    // printed page numbers are digits ("12", "12, 45", "12–14"); anything else (§3.2, a heading) is a section reference
    const isPage = (p) => /^[\d\s,–-]+$/.test(String(p));
    const given = rows.map((r) => r.page).filter((p) => p !== undefined && p !== null && p !== "");
    const pages = given.filter(isPage).length, secs = given.length - pages;
    const out = [];

    // no recorded source and an empty register: no earlier report is claimed as the source
    if (!P.source?.title && !rows.length) {
      out.push(k.p({
        ar: "يسجل هذا الملحق عادةً مواضع التعارض بين تقرير سابق للمشروع والنظام كما بُني. ولم يُسجَّل تقرير سابق مصدرًا لهذه الوثيقة، فلا توجد تعارضات مصدر تُدرج هنا.",
        en: "This appendix normally records where an earlier report of the project disagrees with the system as built. No earlier report is recorded as a source of this document, so there are no source contradictions to list.",
      }));
      return out;
    }

    out.push(k.p({
      ar: `بُنيت هذه الوثيقة على ${src}، ومقارنته بالنظام كما بُني. ويسجل هذا الملحق كل موضع تعارضت فيه أجزاء المصدر أو خالفت النظام، أو نقصت فيه معلومة لازمة، مع القرار المتخذ في هذه الوثيقة، حتى يستطيع القارئ تتبع أي اختلاف بينهما.`,
      en: `This document was built from ${src}, compared with the system as built. This appendix records every place where parts of the source disagreed with each other or with the system, or where a needed fact was missing, together with the decision taken here, so a reader can trace any difference between the two.`,
    }));
    const pageNote = { ar: `أرقام الصفحات هي أرقام الصفحات المطبوعة في المصدر، لا ترتيب الصفحة في ملف PDF${off ? `؛ ورقم الصفحة في الملف يساوي الرقم المطبوع مضافًا إليه ${L(String(off))}` : ""}`, en: `page numbers are the numbers printed in the source, not the page's position in the PDF file${off ? `; the PDF page is the printed number plus ${off}` : ""}` };
    const secNote = { ar: `ما ليس رقمًا في عمود الصفحة إحالة إلى قسم في المصدر (مثل §) تُطبع كما وردت${pages ? "" : "، لأن المصدر نص بلا صفحات مطبوعة"}`, en: `a value in the Page column that is not a number refers to a section of the source (such as §) and is printed as given${pages ? "" : ", because the source has no printed pages"}` };
    if (!given.length) { /* no page or section column values: no note */ }
    else if (pages || !secs) out.push(k.note({ ar: `في هذا الملحق، ${pageNote.ar}${secs ? `؛ و${secNote.ar}` : ""}.`, en: `In this appendix, ${pageNote.en}${secs ? `; ${secNote.en}` : ""}.` }));
    else out.push(k.note({ ar: `في هذا الملحق، ${secNote.ar}.`, en: `In this appendix, ${secNote.en}.` }));

    out.push(k.section({ ar: "قاعدة الترجيح", en: "Precedence rule" }));
    out.push(k.p({
      ar: "حين يختلف موضعان في المصدر يُرجَّح الأقرب إلى النظام الفعلي: ما بُني فعلًا يتقدم على ما وُصف، والوصف التفصيلي يتقدم على الملخص، وكلاهما يتقدم على ما ورد في المقابلات أو الافتراضات.",
      en: "When two places in the source disagree, the one closer to the real system wins: what was built prevails over what was described, detailed description prevails over summary, and both prevail over interviews and assumptions.",
    }));
    out.push(D.fig("apB-precedence", D.flow(PRECEDENCE, { boxH: 80 }), { caption: { ar: "ترتيب الترجيح بين المصادر", en: "Precedence between sources" } }));

    out.push(k.section({ ar: "سجل التعارضات", en: "Register of contradictions" }));
    const conf = byKind("conflict");
    out.push(conf.length ? reg(conf, { ar: "التعارضات في المصدر وقرارات حلها", en: "Contradictions in the source and how they were resolved" }, "apB-register")
      : k.p({ ar: "لم تُرصد تعارضات بين أجزاء المصدر أو بينه وبين النظام.", en: "No contradictions were found within the source or between it and the system." }));

    const gaps = byKind("gap");
    if (gaps.length) {
      out.push(k.section({ ar: "فجوات استكملتها هذه الوثيقة", en: "Gaps completed by this document" }));
      out.push(reg(gaps, { ar: "عناصر لم ترد في المصدر وأضافتها هذه الوثيقة", en: "Elements absent from the source and added by this document" }, "apB-gaps"));
    }
    const exc = byKind("excluded");
    if (exc.length) {
      out.push(k.section({ ar: "محتوى مستبعد", en: "Excluded content" }));
      out.push(reg(exc, { ar: "محتوى في المصدر لم يُنقل إلى هذه الوثيقة", en: "Content in the source not carried into this document" }, "apB-excluded"));
    }
    if (rows.length) out.push(k.p({
      ar: `المجموع: ${arN(conf.length, "تعارض", "تعارضات", "تعارضًا")} و${arN(gaps.length, "فجوة", "فجوات")} و${arN(exc.length, "عنصر مستبعد", "عناصر مستبعدة", "عنصرًا مستبعدًا")}.`,
      en: `In total: ${conf.length} contradiction${conf.length === 1 ? "" : "s"}, ${gaps.length} gap${gaps.length === 1 ? "" : "s"} and ${exc.length} excluded item${exc.length === 1 ? "" : "s"}.`,
    }));
    return out;
  },
};
