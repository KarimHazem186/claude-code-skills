# Bilingual writing and layout

Both editions come from the same files: every visible string is `{ ar, en }`, written together, sentence for sentence. `parity.mjs` fails the build when headings, figures or tables differ.

## Register

- **Arabic**: formal Modern Standard Arabic, the register of a company or university document. No dialect, no emojis, no rhetorical questions. First use of a technical term: the Arabic term, then the English in parentheses: «نقاط الوظائف (Function Points)». Western digits (0–9) in both editions.
- **English**: formal technical English. Requirements as "The system shall …". No marketing words.
- One term per concept across the document (glossary in Appendix D).

## Right-to-left rules (each one fixes a real defect)

1. **Latin runs with digits, punctuation or spaces inside Arabic sentences** go in `k.ltr(...)`: IDs (`FR-06`), ranges (`FR-06…FR-19`), endpoints (`GET /api/books/{id}`), formulas, versions, `.NET`, `Node.js 20`. Otherwise the bidi algorithm moves the punctuation and reverses the run. A single plain word (React) needs nothing.
2. **An Arabic table cell must not start with a Latin word.** The cell's direction comes from its first strong character; "Laravel إطار …" lays out left-to-right. Start with an Arabic word: "إطار Laravel …".
3. **Arrows don't mirror.** "→" in an Arabic sentence points the wrong way. In Arabic strings use "←" (and "⇠" for "⇢") when the meaning is "leads to".
4. **IDs in tables** use `ids(k, list)` from `_lib.mjs`: left-to-right and unbreakable.
5. **Technical diagrams stay left-to-right** (`.dg-svg` is LTR; line charts are wrapped in `dir="ltr"`); process diagrams mirror (see diagrams.md).
6. **Lists of figures and tables**: the kit isolates Latin runs in Arabic titles (`bidiAr`), so "(CMMI)" and "Goel–Okumoto" keep their order.
7. **Check bidi by text extraction, not by eye.** A rendered page can look reversed when it is not (and the other way round). Use pdfjs text extraction (`findpage.mjs`) on the runs you doubt.

## Layout

- A4, margins from `style.css`, running header and footer, page numbers "Page x of y", watermark while `status: "draft"`.
- The page frame (two thin lines, 8 mm inside the edge, in a soft shade of `accent`) is added to the finished PDF by `frame.mjs`; CSS can't draw it on every page. `frame: false` in the config turns it off.
- Table captions sit in the table's repeating header, so a caption never stays alone at the bottom of a page; tables of up to 8 rows are kept on one page.
- Don't add manual page breaks between tables; the layout handles it. Use `k.pageBreak()` only before a large figure that would otherwise split badly.
- Large tables: `cls: "small"` (9 pt) or `"xs"` (8 pt), and split by module rather than shrinking further.

## Names

- Team and supervisor names exactly as the people spell them, in both scripts. When you transliterate a name into Arabic or Latin yourself, list it for the user to check.
- Actors are roles, never people.
