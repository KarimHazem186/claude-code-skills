// Chapter 9 — Project planning and scheduling. Built from PROJECT (charter, process), ACTIVITIES / DEPS / OWNERS (WBS, network,
// RACI), N.cpm (critical path, dates), N.pert, SPRINTS / STORIES and ASSUMPTIONS. A writer customises the plan in data/model.mjs:
// activity durations, wbs codes, owners, optional o / p three-point estimates, PROJECT.wbs names for the top-level work packages.
import { makeDiag, PAL } from "../diag.mjs";
import { ACTIVITIES, DEPS, FR, MODULES, N, OWNERS, PROJECT as P, RISKS, SPRINTS, STORIES } from "../data/model.mjs";
import { arW, chap, fmt, ids, lcFirst, leadKey, T } from "./_lib.mjs";

// Default names of top-level WBS packages by their first code digit (PROJECT.wbs overrides).
const PHASE = {
  1: { ar: "البدء والتخطيط", en: "Initiation and planning" }, 2: { ar: "المتطلبات والتحليل", en: "Requirements and analysis" },
  3: { ar: "التصميم", en: "Design" }, 4: { ar: "التنفيذ", en: "Construction" }, 5: { ar: "الاختبار", en: "Testing" },
  6: { ar: "النشر والتسليم", en: "Deployment and handover" }, 7: { ar: "التشغيل والدعم", en: "Operation and support" }, 8: { ar: "إغلاق المشروع", en: "Project closure" },
};
const PROC = {
  waterfall: { ar: "الشلال", en: "Waterfall" }, "v-model": { ar: "النموذج V", en: "V-model" }, incremental: { ar: "التزايدي", en: "Incremental" },
  spiral: { ar: "الحلزوني", en: "Spiral" }, prototyping: { ar: "النماذج الأولية", en: "Prototyping" }, scrum: { ar: "سكرم (Scrum)", en: "Scrum" },
  kanban: { ar: "كانبان (Kanban)", en: "Kanban" }, hybrid: { ar: "الهجين", en: "Hybrid" },
};
const AGILE = new Set(["scrum", "kanban", "hybrid"]);

export default {
  title: { ar: "تخطيط المشروع وجدولته", en: "Project Planning and Scheduling" },
  body: (k) => {
    // no plan in the model (an SRS/SDD project, or ACTIVITIES / projectStart missing): say what is missing, nothing else
    if (!N?.cpm) return [k.p(k.tbd({ ar: "أضف خطة المشروع إلى النموذج (ACTIVITIES وDEPS وASSUMPTIONS.projectStart) ثم شغّل compute.mjs، أو احذف هذا الفصل من الملف التعريفي.", en: "Add the project plan to the model (ACTIVITIES, DEPS, ASSUMPTIONS.projectStart) and run compute.mjs, or drop this chapter from the config." }))];
    const D = makeDiag(k); const t = k.t; const L = k.ltr; const ar = k.lang === "ar";
    const cpm = Object.fromEntries(N.cpm.rows.map((r) => [r.id, r]));
    const PRED = (id) => cpm[id]?.pred ?? [];
    const typed = !!N.cpm.hasLinkTypes;
    const linkOf = (from, to) => (cpm[to]?.links ?? []).find((x) => x === from || x.startsWith(`${from} `)) ?? from;
    const act = (id) => ACTIVITIES.find((a) => a.id === id);
    const unit = N.cpm.unit === "calendar" ? { ar: "يوم تقويمي", en: "calendar days" } : { ar: "يوم عمل", en: "working days" };
    const HOT = PAL.brand2[1];
    const pm = leadKey();
    const role = (key) => t(OWNERS[key] ?? { ar: key, en: key });
    const proc = P.process?.model ?? "waterfall", agile = AGILE.has(proc);
    const dt = (s) => new Date(`${s}T00:00:00Z`);
    const sep = ar ? "، " : ", ";

    // ---------- WBS groups (top-level code)
    const groups = [];
    ACTIVITIES.forEach((a) => {
      const code = String(a.wbs ?? a.id).split(".")[0];
      let g = groups.find((x) => x.code === code);
      if (!g) { g = { code, name: P.wbs?.[code] ?? PHASE[code] ?? { ar: `حزمة العمل ${code}`, en: `Work package ${code}` }, items: [] }; groups.push(g); }
      g.items.push(a);
    });
    groups.forEach((g) => { g.endAct = [...g.items].sort((a, b) => (cpm[a.id].end < cpm[b.id].end ? -1 : 1)).at(-1); g.end = cpm[g.endAct.id].end; });

    // ---------- AON network: columns = longest-path level, bands of up to 6 levels
    const level = {};
    const lv = (id) => level[id] ?? (level[id] = Math.max(-1, ...PRED(id).map(lv)) + 1);
    ACTIVITIES.forEach((a) => lv(a.id));
    const nLev = Math.max(...Object.values(level)) + 1, bands = Math.ceil(nLev / 6), PER = Math.ceil(nLev / bands); // balanced bands of at most 6 levels
    const W = 800, colW = (W - 40) / PER, NW = Math.min(150, colW - 26), NH = 56, GAP = 14;
    const byLev = Array.from({ length: nLev }, (_, i) => ACTIVITIES.filter((a) => level[a.id] === i).map((a) => a.id));
    const bandRows = Array.from({ length: bands }, (_, b) => Math.max(...byLev.slice(b * PER, b * PER + PER).map((x) => x.length)));
    const bandY = bandRows.reduce((acc, r, i) => [...acc, acc[i] + r * (NH + GAP) + 30], [0]);
    const pos = {};
    byLev.forEach((list, l) => {
      const b = Math.floor(l / PER), c = l % PER, rows = bandRows[b];
      list.forEach((id, r) => { pos[id] = { x: 20 + c * colW + (colW - NW) / 2, y: bandY[b] + 6 + (r + (rows - list.length) / 2) * (NH + GAP), band: b }; });
    });
    const netNodes = ACTIVITIES.map((a) => {
      const c = cpm[a.id], crit = c.TF === 0;
      return { id: a.id, x: pos[a.id].x, y: pos[a.id].y, w: NW, h: NH, color: crit ? "rose" : "sky", bold: crit, fs: 11.5,
        title: `${a.id} · ${a.d} d`, text: `ES ${c.ES} · EF ${c.EF}<br>LS ${c.LS} · LF ${c.LF}` };
    });
    // edges that cross to the next band go through numbered connectors: one per source activity, stacked at each target
    const netEdges = [], connOf = {}, inConn = {};
    const onPath = (p, s) => (N.cpm.criticalPaths ?? [N.cpm.critical]).some((cp) => cp.some((x, i) => x === p && cp[i + 1] === s));
    ACTIVITIES.forEach((a) => PRED(a.id).forEach((p) => {
      const crit = onPath(p, a.id);
      const lab = linkOf(p, a.id); const typeLabel = lab === p ? null : lab.slice(p.length + 1);
      const st = { ...(crit ? { color: HOT, wd: 2.3 } : {}), ...(typeLabel ? { label: typeLabel, dash: true } : {}) };
      if (pos[p].band === pos[a.id].band) { netEdges.push({ from: p, to: a.id, ...st }); return; }
      delete st.label; // too short to label across rows: the activities table gives the type
      if (!connOf[p]) {
        connOf[p] = Object.keys(connOf).length + 1;
        netNodes.push({ id: `k${connOf[p]}a`, x: W - 24, y: pos[p].y + NH / 2 - 11, w: 22, h: 22, shape: "circle", color: "grey", title: String(connOf[p]), fs: 10 });
      }
      netEdges.push({ from: p, to: `k${connOf[p]}a`, ...st });
      (inConn[a.id] ??= []).push({ n: connOf[p], st });
    }));
    Object.entries(inConn).forEach(([id, list]) => list.forEach(({ n, st }, i) => {
      const cid = `k${n}b${id}`;
      netNodes.push({ id: cid, x: 2, y: pos[id].y + NH / 2 - 11 + (i - (list.length - 1) / 2) * 25, w: 22, h: 22, shape: "circle", color: "grey", title: String(n), fs: 10 });
      netEdges.push({ from: cid, to: id, ...st });
    }));
    const netH = bandY[bands] - 20;

    // ---------- RACI: R = activity owner, A = project manager, C = owners of predecessors, I = owners of successors
    const roles = Object.keys(OWNERS);
    const raci = ACTIVITIES.map((a) => {
      const preds = new Set(PRED(a.id).map((p) => act(p)?.owner));
      const succs = new Set(ACTIVITIES.filter((x) => PRED(x.id).includes(a.id)).map((x) => x.owner));
      return [L(a.id), t(T(a)), ...roles.map((r) => {
        const c = []; if (r === a.owner) c.push("R"); if (r === pm) c.push("A");
        if (!c.length && preds.has(r)) c.push("C"); if (!c.length && succs.has(r)) c.push("I");
        return c.join("/") || "—";
      })];
    });

    // ---------- sprints, risks, compression candidates
    const sp = (SPRINTS ?? []).map((s) => { const us = (STORIES ?? []).filter((u) => s.stories.includes(u.id)); return { ...s, pts: us.reduce((x, u) => x + (u.pts ?? 0), 0), fr: [...new Set(us.flatMap((u) => u.fr ?? []))] }; });
    const velocity = sp.length ? sp.reduce((s, x) => s + x.pts, 0) / sp.length : 0;
    const topRisks = [...(RISKS ?? [])].sort((a, b) => b.p * b.i - a.p * a.i).slice(0, 3);
    const paths = N.cpm.criticalPaths?.length ? N.cpm.criticalPaths : [N.cpm.critical];
    const crit = paths[0];
    const critIds = N.cpm.criticalIds ?? crit;
    const longestCrit = [...critIds].sort((a, b) => act(b).d - act(a).d).slice(0, 2);
    const fastTrack = crit.slice(1).filter((id) => PRED(id).length === 1 && linkOf(PRED(id)[0], id) === PRED(id)[0]).slice(0, 2);
    const pathsText = (lang) => paths.map((p) => (lang === "ar" ? L(p.join(" → ")) : p.join(" → "))).join(lang === "ar" ? (paths.length === 2 ? " و" : "، و") : paths.length === 2 ? " and " : "; ");

    return [
      k.p({
        ar: "يحدد هذا الفصل كيف خُطِّط المشروع وجُدول: عناصر إدارة المشروع البرمجي، وميثاق المشروع، وهيكل تجزئة العمل، وقائمة الأنشطة وعلاقات الاعتماد بينها، ثم يُحلَّل الجدول بطريقة المسار الحرج (CPM) وأسلوب تقييم البرامج ومراجعتها (PERT)، وتُعرض المعالم ومصفوفة المسؤوليات وخطة التواصل.",
        en: "This chapter sets out how the project is planned and scheduled: the elements of software project management, the project charter, the work breakdown structure, the activity list and its dependencies. The schedule is then analysed with the Critical Path Method (CPM) and the Program Evaluation and Review Technique (PERT), followed by the milestones, the responsibility matrix and the communication plan.",
      }),

      k.section({ ar: "عناصر إدارة المشروع البرمجي", en: "Software project management elements" }),
      k.p({
        ar: "تقوم إدارة المشروع البرمجي على أربعة عناصر متداخلة (4P): الأفراد الذين ينفذون العمل، والمنتج المطلوب بناؤه، والعملية التي تنظم العمل، والمشروع بوصفه خطة زمنية ومالية تُتابَع حتى الإغلاق.",
        en: "Software project management rests on four interlocking elements (the 4 Ps): the people who do the work, the product to be built, the process that organises the work, and the project as a time and cost plan tracked to closure.",
      }),
      D.fig("c9-spm", D.cards([
        { icon: "users", title: { ar: "الأفراد", en: "People" }, text: N.staffing ? { ar: `${N.staffing.team} أفراد في ${roles.length} أدوار`, en: `${N.staffing.team} people in ${roles.length} roles` } : { ar: `${roles.length} أدوار`, en: `${roles.length} roles` } },
        { icon: "cube", title: { ar: "المنتج", en: "Product" }, text: { ar: `${MODULES.length} وحدات و${FR.length} متطلبًا وظيفيًا`, en: `${MODULES.length} modules, ${FR.length} functional requirements` } },
        { icon: "loop", title: { ar: "العملية", en: "Process" }, text: { ar: `نموذج ${t(PROC[proc] ?? { ar: proc, en: proc })}`, en: `${t(PROC[proc] ?? { ar: proc, en: proc })} model` } },
        { icon: "calendar", title: { ar: "المشروع", en: "Project" }, text: { ar: `${ACTIVITIES.length} نشاطًا في ${N.cpm.duration} ${t(unit)}`, en: `${ACTIVITIES.length} activities over ${N.cpm.duration} ${t(unit)}` } },
      ], { cols: 4, compact: true }), { caption: { ar: "عناصر إدارة المشروع البرمجي في هذا المشروع", en: "Software project management elements in this project" } }),
      k.table({
        caption: { ar: "أنشطة التخطيط ومواضعها في الوثيقة", en: "Planning activities and where they are documented" }, id: "c9-planning", cls: "small", widths: ["28%", "47%", "25%"],
        head: [{ ar: "النشاط", en: "Activity" }, { ar: "الغرض", en: "Purpose" }, { ar: "الموضع", en: "Where" }],
        rows: [
          [{ ar: "تحديد النطاق", en: "Scope definition" }, { ar: "ما يدخل في الإصدار وما يخرج منه", en: "What is in and out of the release" }, chap(k, "01-introduction", "—")],
          [{ ar: "التقدير", en: "Estimation" }, { ar: "الحجم والجهد والتكلفة", en: "Size, effort and cost" }, chap(k, "08-estimation", "—")],
          [{ ar: "الجدولة", en: "Scheduling" }, { ar: "الأنشطة والاعتماديات والمسار الحرج", en: "Activities, dependencies and the critical path" }, { ar: "هذا الفصل", en: "This chapter" }],
          [{ ar: "إدارة المخاطر", en: "Risk management" }, { ar: "تحديد المخاطر وتحليلها والاستجابة لها", en: "Identify, analyse and respond to risks" }, chap(k, "10-risk-control", "—")],
          [{ ar: "تخطيط الجودة", en: "Quality planning" }, { ar: "المعايير والمراجعات والمقاييس", en: "Standards, reviews and metrics" }, chap(k, "11-quality", "—")],
          [{ ar: "إدارة الإعدادات", en: "Configuration management" }, { ar: "التحكم في الإصدارات والتغييرات", en: "Control of versions and changes" }, chap(k, "14-maintenance-scm", "—")],
        ],
      }),

      k.section({ ar: "ميثاق المشروع", en: "Project charter" }),
      k.p({
        ar: "يجمع الميثاق في صفحة واحدة ما اتُّفق عليه عند بدء المشروع، ويُرجَع إليه عند أي خلاف على النطاق أو الأهداف.",
        en: "The charter records on one page what was agreed when the project started; it is the reference for any dispute about scope or objectives.",
      }),
      k.table({
        caption: { ar: "ميثاق المشروع", en: "Project charter" }, id: "c9-charter", cls: "small", widths: ["26%", "74%"],
        head: [{ ar: "البند", en: "Item" }, { ar: "المحتوى", en: "Content" }],
        rows: [
          [{ ar: "اسم المشروع", en: "Project name" }, t(P.name)],
          [{ ar: "الجهة", en: "Organization" }, t(k.config.organization ?? "—")],
          [{ ar: "الغرض", en: "Purpose" }, t(P.context)],
          [{ ar: "الأهداف", en: "Objectives" }, P.objectives.map((o) => `${L(o.id)} ${t(T(o))}`).join("<br>")],
          [{ ar: "داخل النطاق", en: "In scope" }, P.scopeIn.map((x) => t(x)).join(sep)],
          [{ ar: "خارج النطاق", en: "Out of scope" }, (P.scopeOut ?? []).map((x) => t(x)).join(sep) || "—"],
          [{ ar: "البداية والنهاية المخططتان", en: "Planned start and finish" }, L(`${N.cpm.start} – ${N.cpm.end}`)],
          [{ ar: "المدة", en: "Duration" }, `${N.cpm.duration} ${t(unit)}`],
          [{ ar: "الفريق", en: "Team" }, N.staffing ? { ar: `${N.staffing.team} أفراد: ${roles.map(role).join(sep)}`, en: `${N.staffing.team} people: ${roles.map(role).join(sep)}` } : roles.map(role).join(sep)],
          [{ ar: "التكلفة التقديرية", en: "Estimated cost" }, `${L(`${fmt(N.cocomo.cost.intermediate)} ${N.cocomo.currency}`)}${chap(k, "08-estimation") ? ` (${chap(k, "08-estimation")})` : ""}`],
          [{ ar: "القيود", en: "Constraints" }, (P.constraints ?? []).map((x) => t(x)).join(sep) || "—"],
          [{ ar: "أهم المخاطر", en: "Key risks" }, topRisks.map((r) => `${L(r.id)} ${t(T(r))}`).join("<br>") || "—"],
        ],
      }),

      k.section({ ar: "هيكل تجزئة العمل", en: "Work breakdown structure" }),
      k.p({
        ar: `يقسّم هيكل تجزئة العمل (WBS) المشروع إلى ${groups.length} حزم عمل رئيسية و${ACTIVITIES.length} نشاطًا قابلًا للتقدير والإسناد والمتابعة؛ ويغطي الهيكل كل العمل المطلوب ولا شيء غيره (قاعدة 100%).`,
        en: `The work breakdown structure (WBS) divides the project into ${groups.length} top-level work packages and ${ACTIVITIES.length} activities that can each be estimated, assigned and tracked; it covers all of the required work and nothing else (the 100% rule).`,
      }),
      D.fig("c9-wbs", D.mind({ center: P.name, icon: "layers", fs: 11, bw: 300,
        branches: groups.map((g) => ({ title: { ar: `${g.code}. ${g.name.ar}`, en: `${g.code}. ${g.name.en}` }, items: g.items.map((a) => ({ ar: `${a.wbs ?? a.id} ${a.ar}`, en: `${a.wbs ?? a.id} ${a.en}` })) })) }),
        { caption: { ar: "هيكل تجزئة العمل", en: "Work breakdown structure" } }),
      k.table({
        caption: { ar: "قاموس هيكل تجزئة العمل", en: "WBS dictionary" }, id: "c9-wbsdict", cls: ACTIVITIES.length > 14 ? "xs" : "small", widths: ["11%", "9%", "40%", "26%", "14%"],
        head: [{ ar: "الرمز", en: "WBS" }, { ar: "النشاط", en: "Act." }, { ar: "حزمة العمل", en: "Work package" }, { ar: "المسؤول", en: "Owner" }, { ar: "المدة", en: "Duration" }],
        rows: ACTIVITIES.map((a) => [L(a.wbs ?? "—"), L(a.id), t(T(a)), role(a.owner), String(a.d)]),
      }),

      k.section({ ar: "قائمة الأنشطة وعلاقات الاعتماد", en: "Activity list and dependencies" }),
      k.p({
        ar: typed
          ? `تربط علاقات الاعتماد الأنشطة بعلاقة «انتهاء ثم بدء» (FS) ما لم يُذكر غير ذلك؛ ويعني ${L("SS+n")} أن النشاط يبدأ بعد بدء سلفه بـ n، و${L("FF+n")} أنه ينتهي بعد انتهاء سلفه بـ n. والمدد بوحدة «${t(unit)}»، وتُحوَّل إلى تواريخ ابتداءً من ${L(N.cpm.start)}.`
          : `تربط علاقات الاعتماد الأنشطة بعلاقة «انتهاء ثم بدء» (FS)؛ فلا يبدأ النشاط قبل انتهاء كل أسلافه. والمدد بوحدة «${t(unit)}»، وتُحوَّل إلى تواريخ ابتداءً من ${L(N.cpm.start)}.`,
        en: typed
          ? `Dependencies are finish-to-start (FS) unless marked otherwise: SS+n means the activity starts n after its predecessor starts, FF+n that it finishes n after its predecessor finishes. Durations are in ${t(unit)} and are converted to dates from ${N.cpm.start}.`
          : `Dependencies link the activities finish-to-start (FS): an activity starts only when all its predecessors have finished. Durations are in ${t(unit)} and are converted to dates from ${N.cpm.start}.`,
      }),
      k.table({
        caption: { ar: "الأنشطة والمدد والأسلاف", en: "Activities, durations and predecessors" }, id: "c9-activities", cls: ACTIVITIES.length > 14 ? "xs" : "small", widths: ["9%", "45%", "12%", "16%", "18%"],
        head: [{ ar: "النشاط", en: "Act." }, { ar: "الوصف", en: "Description" }, { ar: "المدة", en: "Duration" }, { ar: "الأسلاف", en: "Predecessors" }, { ar: "المسؤول", en: "Owner" }],
        rows: ACTIVITIES.map((a) => [L(a.id), t(T(a)), String(a.d), PRED(a.id).length ? ids(k, cpm[a.id].links ?? PRED(a.id)) : "—", role(a.owner)]),
      }),

      k.section({ ar: "مخطط الشبكة وتحليل المسار الحرج", en: "Network diagram and critical path analysis" }),
      k.p({
        ar: `يُرسم الجدول شبكةَ «النشاط على العقدة» (AON)، ثم يحسب المرور الأمامي أبكر بداية (ES) وأبكر نهاية (EF)، ويحسب المرور الخلفي أحدث بداية (LS) وأحدث نهاية (LF). والفائض الكلي ${L("TF = LS − ES")} هو ما يمكن أن يتأخره النشاط دون تأخير المشروع، والفائض الحر ${L("FF = min(ES of successors) − EF")} هو ما يتأخره دون تأخير أي نشاط لاحق. والمسار الحرج سلسلة الأنشطة التي فائضها صفر، وطوله مدة المشروع.`,
        en: "The schedule is drawn as an activity-on-node (AON) network. The forward pass computes the earliest start (ES) and finish (EF); the backward pass computes the latest start (LS) and finish (LF). Total float TF = LS − ES is how long an activity can slip without delaying the project; free float FF = min(ES of successors) − EF is how long it can slip without delaying any successor. The critical path is the chain of zero-float activities; its length is the project duration.",
      }),
      D.fig("c9-network", D.graph({ w: W, h: netH, nodes: netNodes, edges: netEdges, maxH: 210 }), {
        caption: { ar: "شبكة الأنشطة (AON) والمسار الحرج", en: "Activity network (AON) and critical path" },
        note: bands > 1
          ? { ar: `الخط الملوّن العريض: المسار الحرج. الدوائر المرقمة روابط تكمل الشبكة في الصف التالي.${typed ? " الخط المتقطع: علاقة غير «انتهاء ثم بدء» (نوعها في جدول الأنشطة)." : ""}`, en: `Thick coloured line: critical path. Numbered circles continue the network on the next row.${typed ? " Dashed line: a link other than finish-to-start (its type is in the activities table)." : ""}` }
          : { ar: `الخط الملوّن العريض: المسار الحرج.${typed ? " الخط المتقطع: علاقة غير «انتهاء ثم بدء» (نوعها في جدول الأنشطة)." : ""}`, en: `Thick coloured line: critical path.${typed ? " Dashed line: a link other than finish-to-start (its type is in the activities table)." : ""}` },
      }),
      k.table({
        caption: { ar: "حسابات المسار الحرج والفائض", en: "Critical path and float calculations" }, id: "c9-cpm", cls: "xs", widths: ["10%", "9%", "9%", "9%", "9%", "9%", "9%", "9%", "9%", "18%"],
        head: [{ ar: "النشاط", en: "Act." }, "d", "ES", "EF", "LS", "LF", "TF", "FF", "IF", { ar: "حرج؟", en: "Critical?" }],
        rows: N.cpm.rows.map((r) => [L(r.id), String(r.d), String(r.ES), String(r.EF), String(r.LS), String(r.LF), String(r.TF), String(r.FF), String(r.IF), r.critical ? `<span class="pill hi">${t({ ar: "نعم", en: "Yes" })}</span>` : "—"]),
      }),
      k.p({
        ar: `الفائض المستقل (IF) هو ما يمكن أن يتأخره النشاط حتى لو انتهى أسلافه في أحدث موعد وبدأ لاحقوه في أبكر موعد. ${paths.length > 1 ? `وفي الشبكة ${paths.length === 2 ? "مساران حرجان" : `${paths.length} مسارات حرجة`} ${paths.length === 2 ? "متساويان" : "متساوية"} في الطول: ${pathsText("ar")}؛ ${paths.length === 2 ? "وطول كل منهما" : "وطول كل منها"}` : `والمسار الحرج ${L(crit.join(" → "))} بطول`} ${N.cpm.duration} ${t(unit)}، مقابل ${N.cpm.sumDurations} لو نُفِّذت الأنشطة كلها متتابعة.`,
        en: `Independent float (IF) is how long an activity can slip even if its predecessors finish as late as possible and its successors start as early as possible. ${paths.length > 1 ? `The network has ${paths.length} critical paths of equal length, ${pathsText("en")}; each is` : `The critical path ${crit.join(" → ")} is`} ${N.cpm.duration} ${t(unit)} long, against ${N.cpm.sumDurations} if all activities ran one after another.`,
      }),
      D.fig("c9-cpm-tiles", D.tiles([
        { value: String(N.cpm.duration), label: { ar: `مدة المشروع (${t(unit)})`, en: `project duration (${t(unit)})` }, color: "brand" },
        { value: String(critIds.length), label: { ar: arW(critIds.length, "نشاط حرج", "أنشطة حرجة", "نشاطًا حرجًا"), en: critIds.length === 1 ? "critical activity" : "critical activities" }, color: "rose" },
        { value: String(ACTIVITIES.length - critIds.length), label: { ar: arW(ACTIVITIES.length - critIds.length, "نشاط له فائض", "أنشطة لها فائض", "نشاطًا له فائض"), en: ACTIVITIES.length - critIds.length === 1 ? "activity with float" : "activities with float" }, color: "mint" },
        { value: N.cpm.end, label: { ar: "تاريخ الانتهاء المخطط", en: "planned finish" }, color: "sand" },
      ]), { caption: { ar: "نتائج تحليل المسار الحرج", en: "Critical path results" } }),
      k.p({
        ar: "إذا لزم تقصير الجدول فهناك أسلوبان: الضغط (Crashing) بإضافة موارد إلى أنشطة المسار الحرج مقابل تكلفة أعلى، والتسريع بالتوازي (Fast-tracking) بتنفيذ أنشطة متتابعة جزئيًا في وقت واحد مقابل مخاطرة أعلى.",
        en: "If the schedule must be shortened there are two techniques: crashing, which adds resources to critical activities at extra cost, and fast-tracking, which overlaps sequential activities at extra risk.",
      }),
      k.table({
        caption: { ar: "خيارات ضغط الجدول", en: "Schedule compression options" }, id: "c9-compress", cls: "small", widths: ["20%", "40%", "40%"],
        head: [{ ar: "الأسلوب", en: "Technique" }, { ar: "المرشحون في هذا المشروع", en: "Candidates in this project" }, { ar: "الأثر", en: "Effect" }],
        rows: [
          [{ ar: "الضغط", en: "Crashing" }, longestCrit.map((id) => `${L(id)} ${t(T(act(id)))}`).join("<br>"), { ar: "أطول الأنشطة الحرجة؛ كل يوم يُختصر منها يختصر المشروع ما دام المسار حرجًا", en: "The longest critical activities; each day cut shortens the project while the path stays critical" }],
          [{ ar: "التسريع بالتوازي", en: "Fast-tracking" }, fastTrack.map((id) => `${L(`${PRED(id)[0]} ∥ ${id}`)}`).join("<br>") || "—", { ar: "بدء النشاط قبل اكتمال سلفه بالكامل، مع خطر إعادة العمل", en: "Start an activity before its predecessor is fully done, at the risk of rework" }],
        ],
      }),

      k.sub({ ar: "النشاط على العقدة مقابل النشاط على السهم والأنشطة الوهمية", en: "AON versus AOA and dummy activities" }),
      k.p({
        ar: "في شبكة «النشاط على السهم» (AOA) تمثل الأسهم الأنشطة وتمثل العقد الأحداث. وعندما يعتمد نشاط على سلفين بينما يعتمد نشاط آخر على أحدهما فقط، لا يمكن التعبير عن ذلك بأسهم حقيقية وحدها، فيُضاف نشاط وهمي (Dummy) مدته صفر ولا يستهلك موارد. أما شبكة AON المستخدمة في هذا الفصل فلا تحتاج أنشطة وهمية.",
        en: "In an activity-on-arrow (AOA) network the arrows are activities and the nodes are events. When one activity depends on two predecessors while another depends on only one of them, real arrows alone cannot express it, so a dummy activity of zero duration and no resources is added. The AON network used in this chapter needs no dummies.",
      }),
      D.fig("c9-aoa", D.graph({ w: 800, h: 150, maxH: 60,
        nodes: [
          { id: "1", x: 60, y: 53, w: 44, h: 44, shape: "circle", color: "grey", title: "1" }, { id: "2", x: 330, y: 6, w: 44, h: 44, shape: "circle", color: "grey", title: "2" },
          { id: "3", x: 330, y: 100, w: 44, h: 44, shape: "circle", color: "grey", title: "3" }, { id: "4", x: 620, y: 6, w: 44, h: 44, shape: "circle", color: "grey", title: "4" },
          { id: "5", x: 620, y: 100, w: 44, h: 44, shape: "circle", color: "grey", title: "5" },
        ],
        edges: [{ from: "1", to: "2", label: "P", dy: -6 }, { from: "1", to: "3", label: "Q", dy: 14 }, { from: "2", to: "4", label: "R", dy: -6 }, { from: "3", to: "5", label: "S", dy: -6 }, { from: "2", to: "3", dash: true, label: "dummy", dx: 34 }],
      }), { caption: { ar: "شبكة AOA بنشاط وهمي: R يعتمد على P، وS يعتمد على P وQ", en: "AOA network with a dummy: R depends on P, S depends on P and Q" } }),
      k.table({
        caption: { ar: "مقارنة AON وAOA", en: "AON compared with AOA" }, id: "c9-aon-aoa", cls: "small", widths: ["26%", "37%", "37%"],
        head: [{ ar: "الجانب", en: "Aspect" }, "AON", "AOA"],
        rows: [
          [{ ar: "ما تمثله العقدة", en: "What a node is" }, { ar: "النشاط", en: "The activity" }, { ar: "حدث (بداية أو نهاية)", en: "An event (start or finish)" }],
          [{ ar: "ما يمثله السهم", en: "What an arrow is" }, { ar: "علاقة اعتماد", en: "A dependency" }, { ar: "النشاط نفسه", en: "The activity itself" }],
          [{ ar: "الأنشطة الوهمية", en: "Dummy activities" }, { ar: "غير مطلوبة", en: "Not needed" }, { ar: "مطلوبة أحيانًا", en: "Sometimes required" }],
          [{ ar: "الاستخدام الشائع", en: "Typical use" }, { ar: "أدوات الجدولة الحديثة (طريقة المخطط الأسبقي)", en: "Modern scheduling tools (precedence diagramming)" }, { ar: "المراجع الكلاسيكية لطريقتي PERT وCPM", en: "Classic PERT/CPM texts" }],
        ],
      }),

      k.section({ ar: "مخطط جانت", en: "Gantt chart" }),
      k.p({
        ar: `يعرض مخطط جانت التواريخ المخططة لكل نشاط من ${L(N.cpm.start)} إلى ${L(N.cpm.end)}، مع تمييز الأنشطة الحرجة ومعالم نهاية حزم العمل.`,
        en: `The Gantt chart shows the planned dates of every activity from ${N.cpm.start} to ${N.cpm.end}, highlighting critical activities and the milestones that close each work package.`,
      }),
      D.fig("c9-gantt", `<div dir="ltr">${D.gantt([
        ...N.cpm.rows.map((r) => ({ id: r.id, name: T(act(r.id)), start: dt(r.start), end: dt(r.end), critical: r.critical })),
        ...groups.map((g, i) => ({ id: `MS${i + 1}`, name: g.name, start: dt(g.end), milestone: true })),
      ], { from: new Date(+dt(N.cpm.start) - 3 * 864e5), to: new Date(+dt(N.cpm.end) + 7 * 864e5), labelW: 230, w: 800, rowH: 18 })}</div>`, {
        caption: { ar: "مخطط جانت للتواريخ المخططة مع المعالم", en: "Gantt chart of planned dates with milestones" },
        note: { ar: "اللون الثانوي الداكن: نشاط حرج؛ اللون الأساسي: نشاط له فائض؛ المعيّن: معلم.", en: "Dark secondary colour: critical activity; main colour: activity with float; diamond: milestone." },
      }),

      k.section({ ar: "تحليل PERT", en: "PERT analysis" }),
      k.p({
        ar: "يعامل أسلوب PERT مدة كل نشاط كمتغير عشوائي بثلاثة تقديرات: متفائل (to) وأكثر احتمالًا (tm) ومتشائم (tp)، ويحسب المدة المتوقعة والتباين، ثم يقدّر احتمال إنهاء المشروع في موعد معين بافتراض توزيع طبيعي لمدة المسار الحرج.",
        en: "PERT treats each activity duration as a random variable with three estimates: optimistic (to), most likely (tm) and pessimistic (tp). It computes the expected duration and variance, then estimates the probability of finishing by a given date assuming the critical-path duration is normally distributed.",
      }),
      D.fig("c9-pert-f", D.formula("t<sub>e</sub> = (t<sub>o</sub> + 4 t<sub>m</sub> + t<sub>p</sub>) / 6 &nbsp;·&nbsp; σ² = ((t<sub>p</sub> − t<sub>o</sub>) / 6)² &nbsp;·&nbsp; Z = (T − T<sub>e</sub>) / σ"),
        { caption: { ar: "معادلات PERT", en: "PERT formulas" } }),
      k.table({
        caption: { ar: "التقديرات الثلاثية والمدة المتوقعة والتباين", en: "Three-point estimates, expected duration and variance" }, id: "c9-pert", cls: "xs", widths: ["12%", "12%", "12%", "12%", "14%", "14%", "24%"],
        head: [{ ar: "النشاط", en: "Act." }, "to", "tm", "tp", "te", "σ²", { ar: "الأساس", en: "Basis" }],
        rows: N.pert.rows.map((r) => [L(r.id), String(r.to), String(r.tm), String(r.tp), String(r.te), String(r.var), N.pert.assumedThreePoint.includes(r.id) ? { ar: `افتراض: ${L("0.75 tm")} و${L("1.5 tm")}`, en: "assumed: 0.75 tm and 1.5 tm" } : { ar: "تقدير الفريق", en: "team estimate" }]),
      }),
      k.p({
        ar: `المسار الحرج وفق PERT هو ${L(N.pert.critical.join(" → "))} بمدة متوقعة ${L(String(N.pert.duration))} ${t(unit)} وتباين ${L(String(N.pert.variance))} وانحراف معياري <span class="nw">${L(`σ = ${N.pert.sigma}`)}</span>. ويعرض الجدول احتمال الانتهاء في مواعيد مختلفة.`,
        en: `The PERT critical path is ${N.pert.critical.join(" → ")} with an expected duration of ${N.pert.duration} ${t(unit)}, variance ${N.pert.variance} and standard deviation σ = ${N.pert.sigma}. The table gives the probability of finishing by different targets.`,
      }),
      k.table({
        caption: { ar: "احتمال الانتهاء في الموعد المستهدف", en: "Probability of finishing by the target" }, id: "c9-prob", widths: ["34%", "33%", "33%"],
        head: [{ ar: `الموعد المستهدف (${t(unit)})`, en: `Target (${t(unit)})` }, "Z", { ar: "الاحتمال", en: "Probability" }],
        rows: N.pert.targets.map((x) => [String(x.T), L(String(x.z)), L(`${x.p}%`)]),
      }),
      k.table({
        caption: { ar: "مقارنة CPM وPERT", en: "CPM compared with PERT" }, id: "c9-cpmvspert", cls: "small", widths: ["26%", "37%", "37%"],
        head: [{ ar: "الجانب", en: "Aspect" }, "CPM", "PERT"],
        rows: [
          [{ ar: "طبيعة المدد", en: "Durations" }, { ar: "قيمة واحدة محددة", en: "One deterministic value" }, { ar: "ثلاثة تقديرات احتمالية", en: "Three probabilistic estimates" }],
          [{ ar: "التركيز", en: "Focus" }, { ar: "الفائض والمفاضلة بين الزمن والتكلفة", en: "Float and time–cost trade-off" }, { ar: "عدم اليقين واحتمال الإنجاز", en: "Uncertainty and probability of completion" }],
          [{ ar: "يناسب", en: "Suits" }, { ar: "أعمالًا متكررة معروفة المدة", en: "Repeated work with known durations" }, { ar: "أعمالًا جديدة غير مؤكدة", en: "New, uncertain work" }],
          [{ ar: "النتيجة هنا", en: "Result here" }, `${N.cpm.duration} ${t(unit)}`, L(`${N.pert.duration} ± ${N.pert.sigma}`)],
        ],
      }),

      k.section({ ar: agile && sp.length ? "المعالم وخطة التكرارات" : "المعالم", en: agile && sp.length ? "Milestones and sprint plan" : "Milestones" }),
      k.table({
        caption: { ar: "معالم المشروع", en: "Project milestones" }, id: "c9-milestones", cls: "small", widths: ["11%", "44%", "20%", "25%"],
        head: [{ ar: "المعلم", en: "Milestone" }, { ar: "الوصف", en: "Description" }, { ar: "التاريخ", en: "Date" }, { ar: "يتحقق عند", en: "Reached at" }],
        rows: groups.map((g, i) => [L(`MS${i + 1}`), { ar: `اكتمال ${g.name.ar}`, en: `${g.name.en} complete` }, L(g.end), { ar: `نهاية النشاط ${L(g.endAct.id)}`, en: `end of activity ${g.endAct.id}` }]),
      }),
      ...(agile && sp.length ? [
        k.p({
          ar: `يُسلَّم العمل في ${sp.length} تكرارات (Sprints) مدة كل منها ${P.process?.sprintWeeks ?? 2} أسبوع، ويُختار محتوى كل تكرار من قائمة المنتج المرتبة حسب الأولوية. ومتوسط السرعة المخططة ${L(fmt(velocity, 1))} نقطة قصة لكل تكرار (تقدير الفريق).`,
          en: `Work is delivered in ${sp.length} sprints of ${P.process?.sprintWeeks ?? 2} weeks each; each sprint takes its content from the prioritised product backlog. The planned average velocity is ${fmt(velocity, 1)} story points per sprint (team estimate).`,
        }),
        D.fig("c9-sprints", D.flow(sp.map((s) => ({ title: { ar: `${s.ar}`, en: `${s.en}` }, text: { ar: `${s.id} · ${s.pts} نقطة`, en: `${s.id} · ${s.pts} points` }, icon: "loop" })), { perRow: Math.min(4, sp.length), boxH: 66 }),
          { caption: { ar: "تسلسل التكرارات", en: "Sprint sequence" } }),
        k.table({
          caption: { ar: "خطة التكرارات", en: "Sprint plan" }, id: "c9-sprintplan", cls: "small", widths: ["11%", "29%", "24%", "12%", "24%"],
          head: [{ ar: "التكرار", en: "Sprint" }, { ar: "الهدف", en: "Goal" }, { ar: "قصص المستخدم", en: "User stories" }, { ar: "النقاط", en: "Points" }, { ar: "المتطلبات", en: "Requirements" }],
          rows: sp.map((s) => [L(s.id), t(T(s)), ids(k, s.stories), String(s.pts), ids(k, s.fr)]),
        }),
      ] : []),

      k.section({ ar: "تنظيم الفريق ومصفوفة المسؤوليات", en: "Team organisation and responsibility matrix" }),
      k.p({
        ar: `تحدد مصفوفة RACI لكل نشاط من ينفذه (R)، ومن يُحاسَب عليه ويعتمده (A)، ومن يُستشار (C)، ومن يُبلَّغ (I). وقد اشتُقت المصفوفة من الخطة: المنفذ هو مسؤول النشاط، والمحاسَب هو ${role(pm)}، ويُستشار مسؤولو الأنشطة السابقة لأنهم يسلّمون مدخلاته، ويُبلَّغ مسؤولو الأنشطة اللاحقة.`,
        en: `A RACI matrix states for each activity who does it (R), who is accountable and approves it (A), who is consulted (C) and who is informed (I). The matrix is derived from the plan: the activity owner is responsible, the ${lcFirst(role(pm))} is accountable, owners of predecessor activities are consulted because they hand over its inputs, and owners of successor activities are informed.`,
      }),
      k.table({
        caption: { ar: "مصفوفة المسؤوليات (RACI)", en: "Responsibility matrix (RACI)" }, id: "c9-raci", cls: "xs",
        widths: ["8%", "32%", ...roles.map(() => `${Math.floor(60 / roles.length)}%`)],
        head: [{ ar: "النشاط", en: "Act." }, { ar: "الوصف", en: "Description" }, ...roles.map((r) => OWNERS[r])],
        rows: raci,
      }),

      k.section({ ar: "خطة التواصل", en: "Communication plan" }),
      k.table({
        caption: { ar: "خطة التواصل", en: "Communication plan" }, id: "c9-comm", cls: "small", widths: ["24%", "30%", "18%", "28%"],
        head: [{ ar: "الاجتماع أو التقرير", en: "Meeting or report" }, { ar: "الغرض", en: "Purpose" }, { ar: "التكرار", en: "Frequency" }, { ar: "المشاركون", en: "Participants" }],
        rows: (agile ? [
          [{ ar: "الاجتماع اليومي", en: "Daily stand-up" }, { ar: "ما أُنجز وما سيُنجز والعوائق", en: "Done, next and blockers" }, { ar: "يوميًا، 15 دقيقة", en: "Daily, 15 min" }, { ar: "فريق التطوير", en: "Development team" }],
          [{ ar: "تخطيط التكرار", en: "Sprint planning" }, { ar: "اختيار قصص التكرار وتقديرها", en: "Select and estimate the sprint's stories" }, { ar: "بداية كل تكرار", en: "Start of each sprint" }, { ar: "الفريق ومالك المنتج", en: "Team and product owner" }],
          [{ ar: "مراجعة التكرار", en: "Sprint review" }, { ar: "عرض المنجز وجمع الملاحظات", en: "Demonstrate the increment and collect feedback" }, { ar: "نهاية كل تكرار", en: "End of each sprint" }, { ar: "الفريق وأصحاب المصلحة", en: "Team and stakeholders" }],
          [{ ar: "الاستعادة", en: "Retrospective" }, { ar: "تحسين طريقة العمل", en: "Improve the way of working" }, { ar: "نهاية كل تكرار", en: "End of each sprint" }, { ar: "الفريق", en: "Team" }],
        ] : [
          [{ ar: "اجتماع المتابعة", en: "Progress meeting" }, { ar: "التقدم والعوائق والمخاطر", en: "Progress, blockers and risks" }, { ar: "أسبوعيًا", en: "Weekly" }, { ar: `الفريق و${OWNERS[pm]?.ar ?? "قائد الفريق"}`, en: `Team and ${lcFirst(OWNERS[pm]?.en ?? "team lead")}` }],
          [{ ar: "مراجعة نهاية المرحلة", en: "Phase-gate review" }, { ar: "قبول مخرجات المرحلة قبل الانتقال", en: "Accept a phase's outputs before moving on" }, { ar: "نهاية كل مرحلة", en: "End of each phase" }, { ar: "الفريق والجهة المالكة", en: "Team and owner" }],
        ]).concat([
          [{ ar: "تقرير الحالة", en: "Status report" }, { ar: "الأداء مقابل الخطة ومؤشرات القيمة المكتسبة", en: "Performance against plan and earned-value indicators" }, { ar: "كل أسبوعين", en: "Every two weeks" }, { ar: "الإدارة والجهة المالكة", en: "Management and owner" }],
          [{ ar: "سجل القرارات والتغييرات", en: "Decision and change log" }, { ar: "توثيق كل قرار أو تغيير معتمد", en: "Record every approved decision or change" }, { ar: "عند الحدوث", en: "As they occur" }, { ar: "كل الفريق", en: "Whole team" }],
        ]),
      }),
      k.note({
        ar: "المدد ومسؤولو الأنشطة مأخوذة من خطة المشروع في نموذج البيانات؛ والتقديرات الثلاثية لأسلوب PERT المعلَّمة «افتراض» محسوبة بقاعدة ثابتة إلى أن يقدّرها الفريق.",
        en: "Durations and activity owners come from the project plan in the data model; PERT three-point estimates marked \"assumed\" use a fixed rule until the team estimates them.",
      }),
    ];
  },
};
