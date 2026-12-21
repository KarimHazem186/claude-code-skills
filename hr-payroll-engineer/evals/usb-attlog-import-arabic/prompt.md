---
tags: [hr-payroll-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

عندي محل فيه 12 موظف وجهاز بصمة مش متوصل بنت، بنسحب منه فلاشة كل أسبوع. حطيتلك الملف اللي طلع من الجهاز في device-export. الجهاز كمان بيطلع ملف إكسل فيه تقرير الحضور لو أسهل خده. الموظفين بيدوسوا زرار دخول وخروج قبل البصمة. أرقام الموظفين على الجهاز غير الأكواد عندنا في السيستم، وفي ناس سابوا الشغل. عايز أعمل import للملف ده في السيستم، وبعد كل import امسح الجهاز عشان ميتملاش.

Input files: app/page.tsx, device-export/1_attlog.dat, lib/db.ts, package-lock.json, package.json, prisma/schema.prisma
