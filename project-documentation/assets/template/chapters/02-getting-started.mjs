// Chapter 2 — Getting started: signing in, the main screen, navigation. Screenshots come from shoot/02-getting-started.mjs.
export default {
  title: { ar: "البدء في استخدام النظام", en: "Getting Started" },
  summary: {
    ar: "يشرح هذا الفصل طريقة الدخول إلى النظام، ومكونات الشاشة الرئيسية، وطريقة التنقل بين الشاشات.",
    en: "This chapter explains how to sign in, the parts of the main screen, and how to move between screens.",
  },
  audience: { ar: "جميع المستخدمين", en: "All users" },
  body: (k) => [
    k.section({ ar: "الدخول إلى النظام", en: "Signing in" }),
    k.p({
      ar: `يتطلب استخدام النظام حساب مستخدم يُنشئه مسؤول النظام. يوضح ${k.ref.figure("login")} شاشة الدخول.`,
      en: `You need a user account, created by the system administrator. ${k.ref.figure("login")} shows the sign-in screen.`,
    }),
    k.procedure({
      title: { ar: "الدخول إلى النظام", en: "Sign in" },
      who: { ar: "جميع المستخدمين", en: "All users" },
      prerequisites: [{ ar: "اسم المستخدم وكلمة المرور الخاصان بك.", en: "Your user name and password." }],
      steps: [
        { ar: "أدخل البريد الإلكتروني أو اسم المستخدم.", en: "Enter your email address or user name." },
        { ar: "أدخل كلمة المرور.", en: "Enter your password." },
        { ar: `اضغط على زر ${k.ui({ ar: "دخول", en: "Sign in" })}.`, en: `Select ${k.ui({ ar: "دخول", en: "Sign in" })}.` },
      ],
      result: { ar: "تظهر الشاشة الرئيسية للنظام.", en: "The main screen appears." },
    }),
    k.figure("login", {
      caption: { ar: "شاشة الدخول", en: "The sign-in screen" }, size: "half",
      callouts: [[1, { ar: "حقل البريد الإلكتروني", en: "Email field" }], [2, { ar: "حقل كلمة المرور", en: "Password field" }], [3, { ar: "زر الدخول", en: "Sign-in button" }]],
    }),
    k.caution({
      ar: "لا تشارك كلمة المرور مع أي شخص. يُسجِّل النظام جميع العمليات باسم المستخدم الذي نفّذها.",
      en: "Do not share your password. The system records every action under the name of the user who performed it.",
    }),
    k.section({ ar: "الشاشة الرئيسية", en: "The main screen" }),
    k.p({ ar: "[صف مكونات الشاشة الرئيسية مع صورة ذات أرقام إرشادية.]", en: "[Describe the parts of the main screen, with a numbered screenshot.]" }),
  ],
};
