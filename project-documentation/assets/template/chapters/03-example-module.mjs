// A module chapter: overview → one section per task (procedure + figure) → rules → common messages.
// Copy this file for each module. Take every label from the app's message files, verbatim.
export default {
  title: { ar: "[اسم الوحدة]", en: "[Module name]" },
  summary: { ar: "يشرح هذا الفصل [ما تغطيه الوحدة].", en: "This chapter explains [what the module covers]." },
  audience: { ar: "[الأدوار المعنية]", en: "[Roles]" },
  body: (k) => [
    k.section({ ar: "نظرة عامة", en: "Overview" }),
    k.p({ ar: `تُستخدم هذه الوحدة في [الغرض]. للوصول إليها اختر ${k.path("[القائمة]", "[الشاشة]")}.`, en: `This module is used to [purpose]. To open it, select ${k.path("[Menu]", "[Screen]")}.` }),
    k.table({
      caption: { ar: "حالات [المستند] ومعناها", en: "[Document] statuses" },
      head: [{ ar: "الحالة", en: "Status" }, { ar: "المعنى", en: "Meaning" }, { ar: "الإجراء التالي", en: "Next step" }],
      rows: [[k.ui({ ar: "مسودة", en: "Draft" }), { ar: "لم يُرسل للاعتماد بعد.", en: "Not yet sent for approval." }, { ar: "إرسال للاعتماد", en: "Send for approval" }]],
    }),
    k.section({ ar: "[إنشاء مستند]", en: "[Creating a document]" }),
    k.procedure({
      who: { ar: "[الدور]", en: "[Role]" },
      prerequisites: [{ ar: "[شرط مسبق]", en: "[Prerequisite]" }],
      steps: [{ ar: `اضغط على زر ${k.ui("[جديد]")}.`, en: `Select ${k.ui("[New]")}.` }, { ar: "[الخطوة التالية]", en: "[Next step]" }],
      result: { ar: "[ما يراه المستخدم عند نجاح العملية]", en: "[What the user sees when it succeeds]" },
    }),
    k.fields([
      [{ ar: "[اسم الحقل]", en: "[Field]" }, true, { ar: "[ما يُدخل فيه وقيوده]", en: "[What to enter and its limits]" }],
    ], { caption: { ar: "حقول [الشاشة]", en: "[Screen] fields" } }),
    k.important(k.tbd({ ar: "قاعدة عمل لم تُؤكَّد بعد", en: "a business rule not yet confirmed" })),
    k.section({ ar: "الرسائل الشائعة", en: "Common messages" }),
    k.messages([
      [{ ar: "[نص الرسالة كما يظهر على الشاشة]", en: "[Message exactly as shown]" }, { ar: "[سبب ظهورها]", en: "[Why it appears]" }, { ar: "[ما يفعله المستخدم]", en: "[What the user does]" }],
    ], { caption: { ar: "رسائل [الوحدة] والإجراء المطلوب", en: "[Module] messages and what to do" } }),
  ],
};
