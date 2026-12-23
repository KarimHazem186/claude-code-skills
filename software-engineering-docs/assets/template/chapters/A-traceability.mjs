// Appendix A — Traceability matrix. Built entirely from the registries: FR (uc / screens / api links), NFR, UC, STORIES,
// TESTS, SCREENS, API, MODULES, and N.trace. Nothing to write by hand: fix the links in data/model.mjs and the matrix,
// coverage figures and orphan check follow. One table per module keeps each matrix short enough to read.
// Shape-aware: a column, legend row, tile or orphan check exists only for a registry that has rows (no screens → no
// Screens column). A test counts as run only with evidence (TESTS[].evidence or .result) and without planned: true or
// status: "planned"; a link to a planned test is "has a test case", never "tested".
import { makeDiag } from "../diag.mjs";
import { API, FR, MODULES, NFR, SCREENS, STORIES, TESTS, UC } from "../data/model.mjs";
import { arN, ids, PRI } from "./_lib.mjs";

const PCLS = { M: "must", S: "should", C: "could", W: "wont" };
const ran = (x) => !x.planned && x.status !== "planned" && !!(x.evidence ?? x.result);

export default {
  appendix: true,
  title: { ar: "مصفوفة التتبع", en: "Traceability Matrix" },
  body: (k) => {
    const D = makeDiag(k); const t = k.t; const ar = k.lang === "ar";
    const pri = (p) => `<span class="pill ${PCLS[p] ?? "could"}">${t(PRI[p] ?? { ar: p, en: p })}</span>`;
    const eps = (a) => (a?.length ? `<span class="ltrcell">${a.map((x) => `<code>${k.esc(x)}</code>`).join("<br>")}</span>` : "—");
    const idc = (a) => (a?.length ? ids(k, a) : "—");
    const usOf = (id) => STORIES.filter((s) => (s.fr ?? []).includes(id)).map((s) => s.id);
    const testsOf = (id) => TESTS.filter((x) => [...(x.fr ?? []), ...(x.nfr ?? [])].includes(id));
    const tcOf = (id) => testsOf(id).map((x) => x.id);
    const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
    const hasScr = SCREENS.length > 0, hasApi = API.length > 0, hasUS = STORIES.length > 0, hasUC = UC.length > 0, hasTC = TESTS.length > 0;
    const nRun = TESTS.filter(ran).length, anyRun = nRun > 0;
    // run tests in bold when some have been run, so a reader can tell verified links from planned ones
    const tcCell = (id) => { const xs = testsOf(id); if (!xs.length) return "—"; if (!anyRun) return ids(k, xs.map((x) => x.id)); return xs.map((x) => `<span class="nw">${ran(x) ? `<b>${k.ltr(x.id)}</b>` : k.ltr(x.id)}</span>`).join(ar ? "، " : ", "); };

    // ---- coverage and orphans
    const frT = FR.filter((f) => tcOf(f.id).length).length, frUC = FR.filter((f) => (f.uc ?? []).length).length, frUS = FR.filter((f) => usOf(f.id).length).length;
    const nfrT = NFR.filter((n) => tcOf(n.id).length).length;
    const reqRun = [...FR, ...NFR].filter((r) => testsOf(r.id).some(ran)).length;
    const reqIds = new Set([...FR, ...NFR].map((r) => r.id));
    const apiKey = (a) => `${a.method} ${a.path}`;
    const usedApi = new Set(FR.flatMap((f) => f.api ?? [])), usedScr = new Set(FR.flatMap((f) => f.screens ?? []));
    const orphans = [
      [{ ar: "متطلبات وظيفية بلا حالة اختبار", en: "Functional requirements without a test case" }, FR.filter((f) => !tcOf(f.id).length).map((f) => f.id), { ar: "تُضاف حالة اختبار لكل متطلب قبل الاعتماد", en: "Add a test case for each before approval" }, true],
      [{ ar: "متطلبات غير وظيفية بلا حالة اختبار", en: "Non-functional requirements without a test case" }, NFR.filter((n) => !tcOf(n.id).length).map((n) => n.id), { ar: "يُحدد اختبار أو فحص لكل منها", en: "Define a test or inspection for each" }, NFR.length > 0],
      [{ ar: "متطلبات وظيفية بلا حالة استخدام", en: "Functional requirements without a use case" }, FR.filter((f) => !(f.uc ?? []).length).map((f) => f.id), { ar: "تُربط بحالة استخدام أو يُبرَّر استقلالها", en: "Link to a use case or justify why none applies" }, hasUC],
      [{ ar: "حالات استخدام بلا متطلبات", en: "Use cases without requirements" }, UC.filter((u) => !FR.some((f) => (f.uc ?? []).includes(u.id))).map((u) => u.id), { ar: "تُشتق منها متطلبات أو تُحذف", en: "Derive requirements from them or remove them" }, hasUC],
      [{ ar: "قصص مستخدم بلا متطلب", en: "User stories without a requirement" }, STORIES.filter((s) => !(s.fr ?? []).length).map((s) => s.id), { ar: "تُربط بمتطلب", en: "Link each to a requirement" }, hasUS],
      [{ ar: "حالات اختبار لا تتحقق من متطلب", en: "Test cases verifying no requirement" }, TESTS.filter((x) => ![...(x.fr ?? []), ...(x.nfr ?? [])].some((id) => reqIds.has(id))).map((x) => x.id), { ar: "تُربط بمتطلب أو تُحذف", en: "Link to a requirement or remove" }, hasTC],
      [{ ar: "شاشات لا يشير إليها متطلب", en: "Screens no requirement refers to" }, SCREENS.filter((s) => !usedScr.has(s.id)).map((s) => s.id), { ar: "يُراجع سبب وجودها", en: "Review why they exist" }, hasScr],
      [{ ar: "نقاط واجهة لا يشير إليها متطلب", en: "Endpoints no requirement refers to" }, API.filter((a) => !usedApi.has(apiKey(a))).map(apiKey), { ar: "يُضاف المتطلب المقابل أو تُحذف", en: "Add the matching requirement or remove them" }, hasApi],
      [{ ar: "روابط إلى عناصر غير موجودة", en: "Links to items that do not exist" }, [
        ...FR.flatMap((f) => (f.uc ?? []).filter((u) => !UC.some((x) => x.id === u)).map((u) => `${f.id}→${u}`)),
        ...FR.flatMap((f) => (f.screens ?? []).filter((s) => !SCREENS.some((x) => x.id === s)).map((s) => `${f.id}→${s}`)),
        ...FR.flatMap((f) => (f.api ?? []).filter((a) => !API.some((x) => apiKey(x) === a)).map((a) => `${f.id}→${a}`)),
      ], { ar: "يُصحح الرابط في نموذج المشروع", en: "Correct the link in the project model" }, true],
    ].filter((o) => o[3]);
    const clean = orphans.every((o) => !o[1].length);

    // ---- the links this project has, in trace order (backward: use case; design: screens, endpoints; forward: stories, tests)
    const LINKS = [
      hasUC && { key: "uc", ar: "حالة الاستخدام التي ينشأ منها", en: "the use case it comes from" },
      hasScr && { key: "scr", ar: "الشاشات التي تنفذه", en: "the screens that implement it" },
      hasApi && { key: "api", ar: "نقاط الواجهة البرمجية التي يستدعيها", en: "the API endpoints it calls" },
      hasUS && { key: "us", ar: "قصص المستخدم التي تسلّمه", en: "the user stories that deliver it" },
      hasTC && { key: "tc", ar: "حالات الاختبار التي تتحقق منه", en: "the test cases that verify it" },
    ].filter(Boolean);
    const linkList = (lang) => { const xs = LINKS.map((x) => x[lang]); return xs.length < 2 ? xs.join("") : lang === "ar" ? `${xs.slice(0, -1).join("، ")}، و${xs.at(-1)}` : `${xs.slice(0, -1).join(", ")}${xs.length > 2 ? "," : ""} and ${xs.at(-1)}`; };
    const design = [hasScr && { ar: "الشاشات", en: "Screens" }, hasApi && { ar: "نقاط الواجهة", en: "endpoints" }].filter(Boolean);
    const fwd = [hasUS && { ar: "القصص", en: "Stories" }, hasTC && { ar: "الاختبارات", en: "tests" }].filter(Boolean);
    const cap = (xs) => (xs.length === 2 ? { ar: `${xs[0].ar} و${xs[1].ar}`, en: `${xs[0].en} and ${xs[1].en}` } : { ar: xs[0].ar, en: xs[0].en.replace(/^./, (c) => c.toUpperCase()) });

    const out = [];
    out.push(k.p({
      ar: `يربط هذا الملحق كل متطلب وظيفي ب${linkList("ar")}؛ فيمكن ${hasTC ? "تتبع أي متطلب للأمام حتى اختباره" : "تتبع أي متطلب للأمام حتى تنفيذه"}${hasUC ? " وللخلف حتى مصدره" : ""}، ومعرفة أثر أي تغيير قبل تنفيذه.`,
      en: `This appendix links every functional requirement to ${linkList("en")}. Any requirement can be traced forward to ${hasTC ? "its tests" : "its implementation"}${hasUC ? " and back to its origin" : ""}, and the impact of a change can be seen before it is made.`,
    }));
    out.push(k.table({
      caption: { ar: "دليل قراءة المصفوفة", en: "How to read the matrix" }, id: "apA-legend", cls: "small", widths: ["24%", "76%"],
      head: [{ ar: "العمود", en: "Column" }, { ar: "المعنى", en: "Meaning" }],
      rows: [
        [{ ar: "المتطلب", en: "Requirement" }, { ar: `رمز المتطلب الوظيفي ${k.ltr("FR-nn")}`, en: "Functional requirement ID (FR-nn)" }],
        [{ ar: "الأولوية", en: "Priority" }, { ar: "تصنيف MoSCoW: يجب، ينبغي، يمكن، ليس الآن", en: "MoSCoW: Must, Should, Could, Won't (now)" }],
        hasUC && [{ ar: "حالة الاستخدام", en: "Use case" }, { ar: "حالة الاستخدام التي ينشأ منها المتطلب (تتبع للخلف)", en: "The use case the requirement comes from (backward trace)" }],
        design.length && [cap(design), { ar: "عناصر التصميم التي تنفذ المتطلب", en: "Design elements that implement the requirement" }],
        fwd.length && [cap(fwd), hasUS && hasTC ? { ar: `قصص المستخدم التي تسلّمه وحالات الاختبار التي تتحقق منه (تتبع للأمام)${anyRun ? "؛ والحالات المنفذة بخط عريض" : ""}`, en: `User stories that deliver it and test cases that verify it (forward trace)${anyRun ? "; test cases that have been run are in bold" : ""}` }
          : hasTC ? { ar: `حالات الاختبار التي تتحقق منه (تتبع للأمام)${anyRun ? "؛ والحالات المنفذة بخط عريض" : ""}`, en: `Test cases that verify it (forward trace)${anyRun ? "; test cases that have been run are in bold" : ""}` }
          : { ar: "قصص المستخدم التي تسلّمه (تتبع للأمام)", en: "User stories that deliver it (forward trace)" }],
      ].filter(Boolean),
    }));

    // ---- FR matrix, one table per module; columns only for the registries this project has
    out.push(k.section({ ar: "تتبع المتطلبات الوظيفية", en: "Functional requirement traceability" }));
    const COLS = [
      { h: { ar: "المتطلب", en: "Req." }, w: 10, cell: (f) => `<b class="nw">${f.id}</b>` },
      { h: { ar: "الأولوية", en: "Priority" }, w: 10, cell: (f) => pri(f.pri) },
      hasUC && { h: { ar: "حالة الاستخدام", en: "Use case" }, w: 11, cell: (f) => idc(f.uc) },
      hasScr && { h: { ar: "الشاشات", en: "Screens" }, w: 10, cell: (f) => idc(f.screens) },
      hasApi && { h: { ar: "نقاط الواجهة", en: "Endpoints" }, w: 31, cell: (f) => eps(f.api) },
      hasUS && { h: { ar: "القصص", en: "Stories" }, w: 11, cell: (f) => idc(usOf(f.id)) },
      hasTC && { h: { ar: "الاختبارات", en: "Tests" }, w: 17, cell: (f) => tcCell(f.id) },
    ].filter(Boolean);
    const sumW = COLS.reduce((s, c) => s + c.w, 0);
    const widths = COLS.map((c, i) => (i === COLS.length - 1 ? 100 - COLS.slice(0, -1).reduce((s, x) => s + Math.round((x.w / sumW) * 100), 0) : Math.round((c.w / sumW) * 100))).map((w) => `${w}%`);
    const head = COLS.map((c) => c.h);
    const mods = [...MODULES, { id: "__none", ar: "متطلبات بلا وحدة", en: "Requirements without a module" }];
    mods.forEach((m) => {
      const rows = FR.filter((f) => (m.id === "__none" ? !MODULES.some((x) => x.id === f.module) : f.module === m.id));
      if (!rows.length) return;
      out.push(k.table({ caption: { ar: `مصفوفة التتبع: ${m.ar}`, en: `Traceability matrix: ${m.en}` }, id: `apA-fr-${m.id.replace(/[^A-Za-z0-9]/g, "")}`, cls: "xs", widths, head, rows: rows.map((f) => COLS.map((c) => c.cell(f))) }));
    });
    if (hasTC && !anyRun) out.push(k.note({
      ar: "كل حالات الاختبار في هذه الوثيقة مخططة ولم يُنفَّذ أي منها بعد؛ فارتباط متطلب بحالة اختبار يعني أن له حالة مخططة، لا أنه تحقق.",
      en: "Every test case in this document is planned and none has been run yet, so a link from a requirement to a test case means it has a planned test case, not that it has been verified.",
    }));

    // ---- NFR
    if (NFR.length) {
      out.push(k.section({ ar: "تتبع المتطلبات غير الوظيفية", en: "Non-functional requirement traceability" }));
      out.push(k.table({
        caption: { ar: "المتطلبات غير الوظيفية وحالات اختبارها", en: "Non-functional requirements and their test cases" }, id: "apA-nfr", cls: "small", widths: hasTC ? ["12%", "26%", "44%", "18%"] : ["12%", "30%", "58%"],
        head: [{ ar: "المتطلب", en: "Req." }, { ar: "الاسم", en: "Name" }, { ar: "المعيار", en: "Criterion" }, ...(hasTC ? [{ ar: "الاختبارات", en: "Tests" }] : [])],
        rows: NFR.map((n) => [`<b class="nw">${n.id}</b>`, t({ ar: n.ar, en: n.en }), n.measure ? t(n.measure) : "—", ...(hasTC ? [tcCell(n.id)] : [])]),
      }));
    }

    // ---- UC
    if (hasUC) {
      out.push(k.section({ ar: "تتبع حالات الاستخدام", en: "Use-case traceability" }));
      out.push(k.table({
        caption: { ar: "حالات الاستخدام والمتطلبات المشتقة منها", en: "Use cases and the requirements derived from them" }, id: "apA-uc", cls: "small", widths: ["12%", "34%", "16%", "38%"],
        head: [{ ar: "الحالة", en: "Use case" }, { ar: "الاسم", en: "Name" }, { ar: "الفاعلون", en: "Actors" }, { ar: "المتطلبات", en: "Requirements" }],
        rows: UC.map((u) => [`<b class="nw">${u.id}</b>`, t({ ar: u.ar, en: u.en }), idc(u.actors), idc(FR.filter((f) => (f.uc ?? []).includes(u.id)).map((f) => f.id))]),
      }));
    }

    // ---- Coverage
    out.push(k.section({ ar: "ملخص التغطية", en: "Coverage summary" }));
    const tiles = [
      hasTC && { value: pct(frT, FR.length), label: { ar: "متطلبات وظيفية<br>لها حالة اختبار", en: "functional requirements<br>with a test case" }, color: frT === FR.length ? "mint" : "sand" },
      hasTC && NFR.length && { value: pct(nfrT, NFR.length), label: { ar: "متطلبات غير وظيفية<br>لها حالة اختبار", en: "non-functional requirements<br>with a test case" }, color: nfrT === NFR.length ? "mint" : "sand" },
      anyRun && { value: pct(reqRun, FR.length + NFR.length), label: { ar: "متطلبات تحققت<br>باختبار منفذ", en: "requirements verified<br>by a test that was run" }, color: "mint" },
      hasUC && { value: pct(frUC, FR.length), label: { ar: "متطلبات مرتبطة<br>بحالة استخدام", en: "requirements linked<br>to a use case" }, color: "sky" },
      hasUS && { value: pct(frUS, FR.length), label: { ar: "متطلبات مرتبطة<br>بقصة مستخدم", en: "requirements linked<br>to a story" }, color: "lav" },
    ].filter(Boolean).slice(0, 4);
    if (tiles.length) out.push(D.fig("apA-coverage", D.tiles(tiles), { caption: { ar: "مؤشرات تغطية التتبع", en: "Traceability coverage indicators" } }));
    if (hasTC) out.push(k.p({
      ar: `من أصل ${arN(FR.length, "متطلب وظيفي", "متطلبات وظيفية", "متطلبًا وظيفيًا")} لـ${frT} منها حالة اختبار واحدة على الأقل${NFR.length ? `، ومن أصل ${arN(NFR.length, "متطلب غير وظيفي", "متطلبات غير وظيفية", "متطلبًا غير وظيفي")} لـ${nfrT} منها اختبار أو فحص` : ""}. ${anyRun ? `ونُفذت ${arN(nRun, "حالة", "حالات", "حالة")} من ${TESTS.length} بأدلة مسجلة، وتحقق بها ${reqRun} من المتطلبات.` : "وكل هذه الحالات مخططة ولم يُنفَّذ أي منها بعد."}`,
      en: `Of ${FR.length} functional requirements, ${frT} have at least one test case${NFR.length ? `; of ${NFR.length} non-functional requirements, ${nfrT} have a test or inspection` : ""}. ${anyRun ? `${nRun} of the ${TESTS.length} test cases have been run with recorded evidence, verifying ${reqRun} requirements.` : "All of these test cases are planned; none has been run yet."}`,
    }));
    else out.push(k.p({ ar: "لا تتضمن هذه الوثيقة حالات اختبار بعد، فلا يُقاس التتبع إلى الأمام حتى الاختبار.", en: "This document holds no test cases yet, so the forward trace to tests is not measured." }));

    // ---- Orphans
    out.push(k.section({ ar: "فحص العناصر اليتيمة", en: "Orphan check" }));
    out.push(k.p({
      ar: `العنصر اليتيم عنصر لا يرتبط بما قبله أو بعده في سلسلة التتبع: متطلب بلا حالة اختبار${hasScr ? "، أو شاشة لا يطلبها متطلب" : hasApi ? "، أو نقطة واجهة لا يطلبها متطلب" : ""}${hasTC ? "، أو اختبار لا يتحقق من شيء" : ""}. ويُجرى هذا الفحص آليًا عند كل بناء للوثيقة.`,
      en: `An orphan is an item with no link before or after it in the trace chain: a requirement with no test case${hasScr ? ", a screen no requirement asks for" : hasApi ? ", an endpoint no requirement asks for" : ""}${hasTC ? ", a test that verifies nothing" : ""}. The check runs automatically on every build of the document.`,
    }));
    out.push(k.table({
      caption: { ar: "نتيجة فحص العناصر اليتيمة", en: "Orphan check results" }, id: "apA-orphans", cls: "small", widths: ["32%", "36%", "32%"],
      head: [{ ar: "الفحص", en: "Check" }, { ar: "النتيجة", en: "Result" }, { ar: "الإجراء", en: "Action" }],
      rows: orphans.map(([c, list, act]) => [t(c), list.length ? `<span class="ltrcell">${list.map((x) => `<span class="nw">${k.esc(x)}</span>`).join(", ")}</span>` : t({ ar: "لا يوجد", en: "None" }), list.length ? t(act) : "—"]),
    }));
    if (clean) out.push(k.note({
      ar: `لا توجد عناصر يتيمة: لكل متطلب حالة اختبار${hasUC ? " وهو مرتبط بمصدره" : ""}، وكل عنصر ${design.length ? "تصميم واختبار" : "اختبار"} مرتبط بمتطلب.`,
      en: `There are no orphans: every requirement has a test case${hasUC ? " and traces to its origin" : ""}, and every ${design.length ? "design and test" : "test"} item traces to a requirement.`,
    }));
    return out;
  },
};
