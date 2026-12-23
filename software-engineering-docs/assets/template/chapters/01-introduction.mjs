// Chapter 1 — Introduction and system overview. Built from PROJECT, ACTORS, MODULES and the registry counts.
// Project-specific prose: PROJECT.context / problems / objectives / scope. Add a paragraph only where the project needs it.
// Profile-aware: the scope sentence, the readers table and the conventions are built from the chapters this document
// really contains (chapNo), so an SRS never claims to hold a schedule and a PM pack never lists test-case IDs.
import { makeDiag } from "../diag.mjs";
import * as M from "../data/model.mjs";
import { arN, arW, chap, chapNo, chaps, ids, join, joinIn, leadRole, T } from "./_lib.mjs";
const Dch = (await import("./D-glossary-formulas.mjs").catch(() => null))?.default;

const { ACTORS = [], API = [], FR = [], MODULES = [], NFR = [], PROJECT: P, SCREENS = [], TABLES = {}, TESTS = [], UC = [], N } = M;
const KIND = { primary: { ar: "أساسي", en: "Primary" }, secondary: { ar: "ثانوي", en: "Secondary" }, system: { ar: "نظام خارجي", en: "External system" } };

// What each chapter adds to the document, in the words of a scope sentence (only chapters present are named).
const PART = {
  "02-process-model": { ar: "نموذج عملية التطوير", en: "the development process model" },
  "03-requirements": { ar: "مواصفات المتطلبات", en: "the requirements specification" },
  "04-analysis-models": { ar: "نماذج التحليل", en: "the analysis models" },
  "05-architecture-design": { ar: "التصميم المعماري وتصميم النظام", en: "the architecture and system design" },
  "06-data-design": { ar: "تصميم البيانات", en: "the data design" },
  "07-interface-design": { ar: "تصميم الواجهات", en: "the interface design" },
  "08-estimation": { ar: "تقديرات الحجم والجهد", en: "the size and effort estimates" },
  "09-planning-scheduling": { ar: "خطة المشروع", en: "the project plan" },
  "10-risk-control": { ar: "إدارة المخاطر", en: "risk management" },
  "11-quality": { ar: "خطة الجودة", en: "the quality plan" },
  "12-testing": { ar: "خطة الاختبار", en: "the test plan" },
  "13-deployment-devops": { ar: "النشر والتشغيل", en: "deployment and operation" },
  "14-maintenance-scm": { ar: "الصيانة وإدارة الإعدادات", en: "maintenance and configuration management" },
  "15-reliability-metrics": { ar: "مقاييس الاعتمادية", en: "the reliability metrics" },
  "16-security-ethics": { ar: "الأمن وأخلاقيات المهنة", en: "security and professional ethics" },
};
const up = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Splits tiles into even rows of at most 4 (5 → 3 + 2, 6 → 3 + 3, 7 → 4 + 3), so no tile is left alone on a row. */
const tileRows = (items) => { const rows = Math.ceil(items.length / 4), per = Math.ceil(items.length / rows); return Array.from({ length: rows }, (_, i) => items.slice(i * per, i * per + per)).filter((r) => r.length); };

export default {
  title: { ar: "المقدمة ونظرة عامة على النظام", en: "Introduction and System Overview" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const name = t(P.name);
    const nm = k.lang === "ar" && /^[A-Za-z]/.test(name) ? k.ltr(name) : name;
    const nUsers = ACTORS.filter((a) => a.kind !== "system").length, nSys = ACTORS.filter((a) => a.kind === "system").length;
    const on = (stem) => !!chapNo(k, stem), any = (...stems) => stems.some(on);
    const final = k.config?.status === "final";
    // the person who leads the project (OWNERS[x].lead), never a hard-coded "project manager"; capitalised for a table cell
    const lead = leadRole(), leadCell = { ar: lead.ar, en: up(lead.en) };
    // a life-cycle document: requirements, design, plan, testing, deployment and maintenance all present
    const lifecycle = ["03-requirements", "05-architecture-design", "09-planning-scheduling", "12-testing", "13-deployment-devops", "14-maintenance-scm"].every(on);
    const parts = Object.keys(PART).filter(on).map((s) => PART[s]);
    const ops = any("13-deployment-devops", "14-maintenance-scm");
    const trace = on("A-traceability");

    // ---------------- readers: each row names only the topics of chapters that are in this document
    const topic08 = N?.cocomo?.cost ? { ar: "التكلفة", en: "cost" } : N?.cocomo ? { ar: "الجهد المقدّر", en: "estimated effort" } : { ar: "الحجم المقدّر", en: "estimated size" };
    const topic09 = N?.cpm ? { ar: "الجدول الزمني", en: "schedule" } : { ar: "خطة المشروع", en: "project plan" };
    const READERS = [
      [{ ar: "الإدارة والجهة المالكة", en: "Management and the owner" }, [
        ["01-introduction", P.objectives?.length ? { ar: "الأهداف والنطاق", en: "objectives and scope" } : { ar: "النطاق", en: "scope" }],
        ["08-estimation", topic08], ["09-planning-scheduling", topic09]]],
      [leadCell, [
        ["02-process-model", { ar: "نموذج العملية", en: "process model" }], ["08-estimation", { ar: "التقديرات", en: "estimates" }],
        ["09-planning-scheduling", topic09], ["10-risk-control", { ar: "المخاطر", en: "risks" }], ...(N?.ev ? [["10-risk-control", { ar: "متابعة الأداء", en: "performance tracking" }]] : [])]],
      [{ ar: "المطورون", en: "Developers" }, [
        ["03-requirements", { ar: "المتطلبات", en: "requirements" }], ["04-analysis-models", { ar: "نماذج التحليل", en: "analysis models" }],
        ["05-architecture-design", { ar: "المعمارية", en: "architecture" }], ["06-data-design", { ar: "البيانات", en: "data" }], ["07-interface-design", { ar: "الواجهات", en: "interfaces" }]]],
      [{ ar: "فريق الجودة والاختبار", en: "QA and test team" }, [
        ["03-requirements", { ar: "معايير القبول", en: "acceptance criteria" }], ["11-quality", { ar: "خطة الجودة", en: "quality plan" }],
        ["12-testing", { ar: "حالات الاختبار", en: "test cases" }], ["15-reliability-metrics", { ar: "المقاييس", en: "metrics" }], ["A-traceability", { ar: "مصفوفة التتبع", en: "traceability matrix" }]]],
      [{ ar: "فريق التشغيل والصيانة", en: "Operations and maintenance" }, [
        ["13-deployment-devops", { ar: "النشر", en: "deployment" }], ["14-maintenance-scm", { ar: "إدارة الإعدادات والصيانة", en: "configuration management and maintenance" }],
        ["16-security-ethics", { ar: "الأمن", en: "security" }]]],
    ].map(([who, list]) => [who, list.filter(([s]) => on(s))]).filter(([, list]) => list.length);
    const topics = (list) => { const s = join(k, [...new Map(list.map(([, x]) => [x.en, x])).values()]); return k.lang === "en" ? up(s) : s; };

    // ---------------- the system in numbers: only what this system has (no "0 screens")
    const nT = Object.keys(TABLES).length;
    const tiles = [
      { value: FR.length, label: { ar: arW(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا"), en: FR.length === 1 ? "functional requirement" : "functional requirements" } },
      { value: NFR.length, label: { ar: arW(NFR.length, "متطلب غير وظيفي", "متطلبات غير وظيفية", "متطلبًا غير وظيفي"), en: NFR.length === 1 ? "non-functional requirement" : "non-functional requirements" } },
      { value: UC.length, label: { ar: arW(UC.length, "حالة استخدام", "حالات استخدام", "حالةَ استخدام"), en: UC.length === 1 ? "use case" : "use cases" } },
      { value: SCREENS.length, label: { ar: arW(SCREENS.length, "شاشة", "شاشات", "شاشة"), en: SCREENS.length === 1 ? "screen" : "screens" } },
      { value: API.length, label: { ar: arW(API.length, "نقطة واجهة برمجية", "نقاط واجهة برمجية", "نقطةَ واجهة برمجية"), en: API.length === 1 ? "API endpoint" : "API endpoints" } },
      { value: nT, label: { ar: arW(nT, "جدول بيانات", "جداول بيانات", "جدولَ بيانات"), en: nT === 1 ? "database table" : "database tables" } },
    ].filter((x) => x.value > 0).map((x) => ({ ...x, value: String(x.value) }));

    // ---------------- conventions: only the identifiers and rules this document uses
    // each identifier type is listed only when a chapter that prints it is present
    const idTypes = [
      FR.length && any("02-process-model", "03-requirements", "04-analysis-models", "05-architecture-design", "07-interface-design", "11-quality", "12-testing", "A-traceability") && { ar: `المتطلبات الوظيفية ${k.ltr("FR-nn")}`, en: "functional requirements FR-nn" },
      NFR.length && any("03-requirements", "11-quality", "12-testing", "15-reliability-metrics", "16-security-ethics", "A-traceability") && { ar: `المتطلبات غير الوظيفية ${k.ltr("NFR-nn")}`, en: "non-functional requirements NFR-nn" },
      UC.length && any("03-requirements", "04-analysis-models", "05-architecture-design", "12-testing", "A-traceability") && { ar: `حالات الاستخدام ${k.ltr("UC-nn")}`, en: "use cases UC-nn" },
      any("03-requirements", "04-analysis-models", "11-quality", "12-testing", "A-traceability") && TESTS.length && { ar: `حالات الاختبار ${k.ltr("TC-nn")}`, en: "test cases TC-nn" },
    ].filter(Boolean);
    // the glossary also carries formulas only when a chapter that computes them is present with its numbers
    // Appendix D decides whether it prints a formula sheet (its title says so); the fallback mirrors its rule
    const formulas = Dch ? /formula/i.test(Dch.title?.en ?? "") : on("08-estimation") || (on("09-planning-scheduling") && N?.cpm) || (on("10-risk-control") && N?.ev) || (on("11-quality") && N?.quality?.DD != null) || (on("12-testing") && N?.vg) || (on("15-reliability-metrics") && N?.reliability);
    const apx = [
      trace && { ar: `${chap(k, "A-traceability")} مصفوفة التتبع`, en: `${chap(k, "A-traceability")} is the traceability matrix` },
      on("D-glossary-formulas") && { ar: `${chap(k, "D-glossary-formulas")} ${formulas ? "المسرد والمعادلات" : "المسرد"}`, en: `${chap(k, "D-glossary-formulas")} is the glossary${formulas ? " and formula sheet" : ""}` },
    ].filter(Boolean);

    const problems = P.problems ?? [], scopeIn = P.scopeIn ?? [], scopeOut = P.scopeOut ?? [];
    const future = chap(k, "17-conclusion") ? ` (${chap(k, "17-conclusion")})` : "";
    return [
      k.p(lifecycle ? {
        ar: `تقدّم هذه الوثيقة التوثيق الهندسي لـ${nm}، وهو ${t(P.kind)}، مرتبًا وفق دورة حياة هندسة البرمجيات من المتطلبات حتى التشغيل والصيانة. ${t(P.context)}`,
        en: `This document is the engineering record of ${nm}, a ${t(P.kind)}, organised along the software engineering life cycle from requirements to operation and maintenance. ${t(P.context)}`,
      } : {
        ar: `تتناول هذه الوثيقة ${nm}، وهو ${t(P.kind)}. ${t(P.context)}`,
        en: `This document covers ${nm}, a ${t(P.kind)}. ${t(P.context)}`,
      }),

      k.section({ ar: "الغرض من الوثيقة ونطاقها", en: "Purpose and scope of this document" }),
      k.p({
        ar: `الوثيقة ${final ? "هي المرجع المعتمد" : "هي المرجع"} لكل من يبني النظام${ops ? " أو يشغّله" : ""} أو يقيّمه${parts.length ? `، وتجمع ${join(k, parts)}` : ""}${trace ? `${parts.length ? "، مع" : "، وتضم"} مصفوفة تتبع تربط كل متطلب بما يحققه ويتحقق منه` : ""}.${final ? "" : " وهي في هذا الإصدار مسودة لم تُعتمد بعد."}`,
        en: `The document is ${final ? "the approved" : "the"} reference for anyone who builds${ops ? ", operates" : ""} or evaluates the system${parts.length ? `. It brings together ${join(k, parts)}` : ""}${trace ? `${parts.length ? ", with" : ", and contains"} a traceability matrix that links each requirement to the items that realise and verify it` : ""}.${final ? "" : " This version is a draft and has not been approved yet."}`,
      }),
      READERS.length ? k.table({
        caption: { ar: "الفئات المستهدفة بالوثيقة", en: "Intended readers" }, id: "c1-readers", widths: ["28%", "46%", "26%"],
        head: [{ ar: "الفئة", en: "Reader" }, { ar: "ما يستخدم الوثيقة من أجله", en: "What they use the document for" }, { ar: "الفصول الأساسية", en: "Key chapters" }],
        rows: READERS.map(([who, list]) => [t(who), topics(list), chaps(k, [...new Set(list.map(([s]) => s))])]),
      }) : "",

      k.section({ ar: "نظرة عامة على النظام", en: "System overview" }),
      k.p({
        ar: `يتكون النظام من ${arN(MODULES.length, "وحدة وظيفية رئيسية", "وحدات وظيفية رئيسية", "وحدةً وظيفية رئيسية")}، ويخدم ${arN(nUsers, "فئة من المستخدمين", "فئات من المستخدمين", "فئةً من المستخدمين")}${nSys ? `، ويتكامل مع ${arN(nSys, "نظام خارجي", "أنظمة خارجية", "نظامًا خارجيًا")}` : ""}.`,
        en: `The system consists of ${MODULES.length} main functional ${MODULES.length === 1 ? "module" : "modules"}${nSys ? "," : " and"} serves ${nUsers} ${nUsers === 1 ? "group" : "groups"} of users${nSys ? ` and integrates with ${nSys} external ${nSys === 1 ? "system" : "systems"}` : ""}.`,
      }),
      MODULES.length ? D.fig("c1-modules", D.cards(MODULES.map((m) => ({ icon: m.icon, title: T(m), text: m.desc })), { cols: Math.min(3, MODULES.length) }),
        { caption: { ar: "الوحدات الوظيفية الرئيسية", en: "Main functional modules" } }) : "",
      tiles.length ? D.fig("c1-tiles", tileRows(tiles).map((r) => D.tiles(r)).join(""), { caption: { ar: "النظام بالأرقام", en: "The system in numbers" } }) : "",

      ...(problems.length ? [
        k.section({ ar: "بيان المشكلة", en: "Problem statement" }),
        k.p({
          ar: `يعالج النظام ${arN(problems.length, "مشكلة رئيسية", "مشكلات رئيسية", "مشكلةً رئيسية")} في الوضع الحالي، ويقابل كل مشكلة جزء محدد من الحل:`,
          en: `The system addresses ${problems.length} main ${problems.length === 1 ? "problem" : "problems"} in the current situation; each one is answered by a specific part of the solution:`,
        }),
        D.fig("c1-problem", (() => {
          const n = problems.length, h = 18 + n * 66, mid = h / 2;
          const nodes = [{ id: "c", x: 300, y: mid - 43, w: 200, h: 86, title: P.name, text: P.kind, color: "brand", icon: "target", bold: true }];
          const edges = [];
          problems.forEach((p, i) => {
            nodes.push({ id: `p${i}`, x: 10, y: 10 + i * 66, w: 230, h: 56, title: T(p), color: "rose", icon: p.icon ?? "warn" });
            nodes.push({ id: `s${i}`, x: 560, y: 10 + i * 66, w: 230, h: 56, title: p.fix, color: "mint", icon: "check" });
            edges.push({ from: `p${i}`, to: "c" }, { from: "c", to: `s${i}` });
          });
          return D.graph({ w: 800, h, nodes, edges, mirror: true });
        })(), { caption: { ar: "من المشكلة إلى الحل", en: "From problem to solution" } }),
      ] : []),

      ...(P.objectives?.length ? [
        k.section({ ar: "أهداف المشروع", en: "Project objectives" }),
        k.p({
          ar: "صيغت الأهداف بصورة قابلة للقياس (SMART)، وربط كل هدف بمقياس التحقق منه عند القبول وبالمتطلبات التي تحققه.",
          en: "The objectives are stated in a measurable (SMART) form; each is linked to the measure that verifies it at acceptance and to the requirements that achieve it.",
        }),
        k.table({
          caption: { ar: "أهداف المشروع ومقاييس تحققها", en: "Project objectives and their measures" }, id: "c1-objectives", widths: ["11%", "37%", "32%", "20%"],
          head: [{ ar: "الرمز", en: "ID" }, { ar: "الهدف", en: "Objective" }, { ar: "مقياس التحقق", en: "Measure" }, { ar: "المتطلبات", en: "Requirements" }],
          rows: P.objectives.map((o) => [k.ltr(o.id), t(T(o)), t(o.measure), ids(k, o.fr) || "—"]),
        }),
      ] : []),

      ...(scopeIn.length || scopeOut.length || P.constraints?.length ? [
        k.section({ ar: "نطاق النظام", en: "System scope" }),
        scopeIn.length || scopeOut.length ? k.p({
          ar: `${scopeIn.length ? `يشمل نطاق هذا الإصدار: ${joinIn(k, scopeIn)}.` : ""}${scopeOut.length ? `${scopeIn.length ? " " : ""}ويقع خارج النطاق: ${joinIn(k, scopeOut)}؛ وتُعامل هذه البنود كتحسينات مستقبلية${future}.` : ""}`,
          en: `${scopeIn.length ? `This release covers ${joinIn(k, scopeIn)}.` : ""}${scopeOut.length ? `${scopeIn.length ? " " : ""}Out of scope: ${joinIn(k, scopeOut)}; these are treated as future enhancements${future}.` : ""}`,
        }) : "",
        P.constraints?.length ? k.p({ ar: `ويعمل المشروع ضمن القيود التالية: ${joinIn(k, P.constraints)}.`, en: `The project works within these constraints: ${joinIn(k, P.constraints)}.` }) : "",
      ] : []),

      k.section({ ar: "المستخدمون وأصحاب المصلحة", en: "Users and stakeholders" }),
      k.table({
        caption: { ar: "الفاعلون في النظام", en: "Actors of the system" }, id: "c1-actors", widths: ["12%", "22%", "18%", "48%"],
        head: [{ ar: "الرمز", en: "ID" }, { ar: "الفاعل", en: "Actor" }, { ar: "النوع", en: "Type" }, { ar: "الدور", en: "Role" }],
        rows: ACTORS.map((a) => [k.ltr(a.id), t(T(a)), t(KIND[a.kind] ?? { ar: a.kind, en: a.kind }), t(a.desc ?? "—")]),
      }),

      k.section({ ar: "مصطلحات الوثيقة واصطلاحاتها", en: "Document conventions" }),
      k.list([
        idTypes.length ? { ar: `الرموز: ${idTypes.map((x) => x.ar).join("، ")}؛ وتظل الأرقام ثابتة في كل الفصول.`, en: `Identifiers: ${idTypes.map((x) => x.en).join(", ")}; the numbers stay fixed across all chapters.` } : "",
        FR.length && any("02-process-model", "03-requirements", "A-traceability") ? { ar: "تُصنَّف أولوية المتطلبات بطريقة MoSCoW: يجب، ينبغي، يمكن، ليس في هذا الإصدار.", en: "Requirement priority follows MoSCoW: Must, Should, Could, Won't (this release)." } : "",
        { ar: "كل رقم محسوب في الوثيقة يُشتق من نموذج بيانات واحد للمشروع، وكل قيمة غير مقيسة تُعلَّم بأنها افتراض أو قيمة توضيحية.", en: "Every computed number in the document is derived from one project data model; every value that is not measured is marked as an assumption or an illustrative value." },
        apx.length ? { ar: `${apx.map((x) => x.ar).join("، و")}.`, en: `${apx.map((x) => x.en).join("; ")}.` } : "",
      ].filter(Boolean)),
    ];
  },
};
