// Appendices: roles and permissions (from the code's permission matrix), glossary (one term per concept).
export default {
  appendix: true,
  title: { ar: "الأدوار والصلاحيات والمصطلحات", en: "Roles, Permissions and Glossary" },
  body: (k) => [
    k.section({ ar: "الأدوار والصلاحيات", en: "Roles and permissions" }),
    k.roles({
      caption: { ar: "الصلاحيات حسب الدور", en: "Permissions by role" },
      roles: [{ ar: "[الدور 1]", en: "[Role 1]" }, { ar: "[الدور 2]", en: "[Role 2]" }],
      rows: [[{ ar: "[المهمة]", en: "[Task]" }, "✓", "—"]],
    }),
    k.section({ ar: "المصطلحات", en: "Glossary" }),
    k.glossary([[{ ar: "[المصطلح]", en: "[Term]" }, { ar: "[تعريفه كما يُستخدم في النظام]", en: "[Its meaning in this system]" }]],
      { caption: { ar: "المصطلحات المستخدمة في الدليل", en: "Terms used in this manual" } }),
  ],
};
