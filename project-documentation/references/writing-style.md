# Writing style: formal company documentation

Read this before writing any chapter. The goal: a reader should not be able to tell which pages were written by AI, and the document should read like one written by a careful technical writer at an established software company.

## Contents
1. Register and tone (both languages)
2. Formal Arabic
3. Formal English
4. Structure of a chapter and of a procedure
5. Terminology, labels, numbers and dates
6. What does not belong in a user manual
7. Final read-through checklist

---

## 1. Register and tone

- **Neutral, precise, calm.** State facts and steps. No enthusiasm, no humour, no reassurance ("don't worry"), no blame ("if you made a mistake…").
- **No emojis, no exclamation marks, no rhetorical questions** in body text. Headings are noun phrases or task names, never questions ("إنشاء أمر بيع", not "إزاي تعمل أمر بيع؟").
- **No marketing words:** easy, simple, powerful, amazing, seamless, سهل جدًا, رائع, بكل سهولة, بضغطة زر.
- **Address the reader consistently.** Procedures speak to the reader directly in the imperative. Descriptions use the present tense about the system.
- **One idea per sentence.** Keep sentences under ~25 words. Split long ones.
- **Explain why only when it changes behaviour:** "لا يمكن تعديل السند بعد ترحيله، ويُصحَّح بسند عكسي" is useful. A paragraph on the philosophy of the module is not.

## 2. Formal Arabic

Use clear Modern Standard Arabic (فصحى معاصرة مبسطة): the language of official letters and bank forms, not classical prose and not dialect.

| Avoid (colloquial / informal) | Use (formal) |
|---|---|
| دوس على «حفظ» | اضغط على زر «حفظ» |
| اختار العميل من القايمة | اختر العميل من القائمة |
| اكتب المبلغ | أدخل المبلغ |
| لو العربية مش موجودة | إذا لم تكن السيارة مسجلة |
| هيطلعلك رسالة | تظهر رسالة |
| خلي بالك | تنبيه: / يُرجى مراعاة أن |
| السيستم | النظام |
| الصفحة دي | هذه الشاشة |
| مين بيعمل الخطوة دي؟ | المسؤول عن التنفيذ: |
| إزاي تعرف إنها تمت؟ | النتيجة المتوقعة: |
| تقدر / مينفعش | يمكنك / لا يمكن |
| اتعمل / اتسجل | تم إنشاء / يُسجَّل |
| عشان | لكي / حتى |
| زي ما في الصورة | كما يوضح الشكل 3-2 |

Rules:
- **Imperative for steps:** اضغط، اختر، أدخل، حدِّد، راجِع، أرفِق، احفظ. **Present tense for descriptions:** تعرض الشاشة…، يحسب النظام…، يظهر….
- **Don't overuse «يتم»:** write «يحفظ النظام الأمر», not «يتم حفظ الأمر من قبل النظام». Use «تم» for completed events in messages only.
- **Spelling:** hamzas (أ، إ، آ، ء، ئ، ؤ) and taa marbuta (ة) written correctly; «إلى» not «الى»; «هذه» not «هذة».
- **Punctuation:** Arabic comma «،» and semicolon «؛», the question mark «؟», the full stop «.». Quotation marks for UI labels are «».
- **Diacritics** only where a word is ambiguous (يُعتمَد / يَعتمِد), sparingly.
- **English inside Arabic text:** keep product names, file types and codes as they appear (PDF، VIN، Excel). Wrap them in `k.code()` when they are technical values so they stay left-to-right.
- **Digits:** use the digits the application shows (usually 0–9). Be consistent across the document.

## 3. Formal English

Plain, formal technical English, in the spirit of the Microsoft Writing Style Guide and ASD-STE100 (Simplified Technical English):

- Active voice, present tense: "The system calculates the total", not "The total will be calculated".
- Imperative for steps: "Select **Save**." Use *select* (not *click on* / *hit*), *enter* (not *type in* / *key in*), *choose*, *open*, *clear* (a checkbox).
- No contractions (do not, cannot), no slang, no "please" in steps, no "simply/just/easily".
- Sentence-case headings ("Creating a sales order"). Use the gerund for task headings and the noun for reference sections.
- Spell out an abbreviation at first use: "Vehicle Identification Number (VIN)".
- UI labels in bold exactly as on screen (`k.ui()` does this). Menu paths with → (`k.path()`).

## 4. Structure

**A chapter** opens with its kind and number, its title, a one- or two-sentence summary ("يشرح هذا الفصل…" / "This chapter explains…") and its audience. Then:
1. **Overview** of the module: what it is for, how to open it (menu path), key concepts, and the statuses table if documents move through states.
2. **One section per task**, in the order the work happens. Each task is:
   - one sentence on when and why it is done;
   - a **procedure** (`k.procedure`): performed by, prerequisites, numbered steps (one action per step, ≤ 10 steps; split longer tasks), expected result;
   - a **figure** whose callout numbers match the step numbers, with a legend;
   - optional **fields table** for forms with several inputs (required? what to enter, limits);
   - notes/cautions only where they prevent a real mistake.
3. **Rules and calculations** the user must understand, in plain words with a worked example if numbers are involved.
4. **Messages and what to do:** the main validation or error messages exactly as the system shows them, with the cause and the fix (`k.messages()`: الرسالة | السبب | الإجراء).

**Admonition levels** (use sparingly, max ~1 per page):
- `note` / ملاحظة: useful extra information.
- `tip` / إرشاد: a faster or better way.
- `important` / مهم: something that affects the result (a rule, a required order of steps).
- `caution` / تنبيه: an action that cannot be undone, affects money or records, or exposes data.

## 5. Terminology, labels, numbers and dates

- **Take every UI label from the app's message files verbatim.** With no message files, copy it from the running screen (a screenshot or the page text), never from a component or variable name. A label with a value filled in at run time («حذف {name}») is written as the user sees it, with a demo value («حذف عميل تجريبي 1»). If the screen says «إذن بيع سيارة», the manual never says «أمر البيع» for the same thing. If the UI itself is inconsistent, use the label on the screen being described and note the synonym in the glossary.
- **One term per concept** across the whole document. Build the glossary as you write.
- **Roles** by their names in the system (from the roles enum's display labels), not by people's names. Real staff names do not appear in a manual.
- **Numbers:** thousands separators as the app shows them; currency as the app shows it (ج.م / EGP); percentages with the % sign.
- **Dates:** the format the app shows. In document metadata use YYYY-MM-DD.
- **Cross-references:** "انظر القسم 4.2" / "see section 4.2", "كما يوضح الشكل 3-2" / "as shown in Figure 3-2". Use `k.ref.figure()` so numbers stay right.

## 6. What does not belong in a user manual

- Code, table and column names, API routes, enum values, error stack traces, environment variables. These go in the Technical Handover, and even there no secret values.
- Features behind disabled flags, planned features, or "coming soon".
- Internal project history ("in the old version we…", "the client asked us to…"), ticket numbers, developer names.
- Real customer, staff or financial data.
- Guesses. Unconfirmed behaviour becomes `k.tbd("…")` and is listed to the user.

## 7. Final read-through checklist

- [ ] No colloquial word left (search for: دوس، عشان، إزاي، مش، دي، ده، هيطلع، السيستم، click on, hit, gonna).
- [ ] Every step starts with an imperative verb and has one action.
- [ ] Every figure and table is referenced in the text before or near it.
- [ ] Every UI label is in `k.ui()` and matches the message files (or the screen, when there are none).
- [ ] In Arabic, times, ranges, codes and versions inside a sentence are wrapped in `k.ltr()`, and the rendered pages show them the right way round.
- [ ] Each chapter has a summary and audience; each task has an expected result.
- [ ] Terms match the glossary; abbreviations are spelled out at first use.
