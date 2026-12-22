// Chapter 1 — Introduction. Replace the bracketed parts; keep the structure (purpose, scope, audience, conventions).
export default {
  title: { ar: "مقدمة", en: "Introduction" },
  summary: {
    ar: "يعرّف هذا الفصل الغرض من الدليل ونطاقه والفئات المستهدفة به، والاصطلاحات المستخدمة في كتابته.",
    en: "This chapter states the purpose and scope of this manual, its intended readers, and the conventions it uses.",
  },
  body: (k) => [
    k.section({ ar: "الغرض من الدليل", en: "Purpose" }),
    k.p({
      ar: "يهدف هذا الدليل إلى شرح طريقة استخدام [اسم النظام] في تنفيذ الأعمال اليومية، خطوةً بخطوة، مدعومًا بصور من الشاشات الفعلية للنظام.",
      en: "This manual explains how to use [System name] to carry out daily work, step by step, with screenshots of the actual system screens.",
    }),
    k.section({ ar: "نطاق الدليل", en: "Scope" }),
    k.p({ ar: "يغطي هذا الدليل الوحدات التالية:", en: "This manual covers the following modules:" }),
    k.list([{ ar: "[الوحدة الأولى]", en: "[First module]" }, { ar: "[الوحدة الثانية]", en: "[Second module]" }]),
    k.p({
      ar: "يصف الدليل الإصدار المذكور في صفحة بيانات الوثيقة. قد تختلف بعض الشاشات في الإصدارات اللاحقة.",
      en: "The manual describes the version stated on the Document Control page. Some screens may differ in later versions.",
    }),
    k.section({ ar: "الفئات المستهدفة", en: "Intended readers" }),
    k.table({
      caption: { ar: "الفئات المستهدفة والفصول المعنية بكل منها", en: "Readers and the chapters relevant to each" },
      head: [{ ar: "الفئة", en: "Reader" }, { ar: "المهام الرئيسية", en: "Main tasks" }, { ar: "الفصول", en: "Chapters" }],
      rows: [[{ ar: "[الدور]", en: "[Role]" }, { ar: "[المهام]", en: "[Tasks]" }, "2، 3"]],
      widths: ["25%", "55%", "20%"],
    }),
    k.section({ ar: "الاصطلاحات المستخدمة", en: "Conventions" }),
    k.table({
      caption: { ar: "الاصطلاحات المستخدمة في الدليل", en: "Conventions used in this manual" },
      head: [{ ar: "الصيغة", en: "Format" }, { ar: "المعنى", en: "Meaning" }],
      rows: [
        [k.ui({ ar: "حفظ", en: "Save" }), { ar: "اسم زر أو حقل أو عنصر كما يظهر على الشاشة.", en: "The name of a button, field or item exactly as it appears on screen." }],
        [k.path({ ar: "القائمة", en: "Menu" }, { ar: "العنصر", en: "Item" }), { ar: "مسار الوصول إلى الشاشة من القائمة الرئيسية.", en: "The path to a screen from the main menu." }],
        [`<span class="mk-dot">1</span>`, { ar: "رقم إرشادي على الصورة يقابل رقم الخطوة في الإجراء.", en: "A callout on a screenshot that matches the step number in the procedure." }],
      ],
      widths: ["30%", "70%"],
    }),
    k.note({ ar: "البيانات الظاهرة في الصور بيانات تجريبية لأغراض التوضيح فقط.", en: "The data shown in the screenshots is sample data for illustration only." }),
  ],
};
