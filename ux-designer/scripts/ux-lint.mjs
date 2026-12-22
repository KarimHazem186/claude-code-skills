#!/usr/bin/env node
// ux-lint.mjs: part of the ux-designer skill.
// READ-ONLY. Scans a web project's source for common UX, accessibility, translation and RTL
// problems that are easy to find by pattern. It never changes a file and needs no packages.
//
// How to run (from anywhere, Node 18+):
//   node <skill>/scripts/ux-lint.mjs [project-folder] [--rtl] [--i18n] [--max=15]
//
//   --rtl   force the RTL checks (auto-detected from ar/he/fa/ur locale files or dir="rtl")
//   --i18n  force the hardcoded-text checks (auto-detected from i18n packages or locale files)
//   --max   how many findings to print per rule (default 15)
//
// It finds patterns, not experience problems: a clean result doesn't mean the UX is good, and a
// finding can be a false positive. Read the code at each file:line before fixing.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const flag = (name) => args.includes(`--${name}`);
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', '.nuxt', '.svelte-kit', '.output', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', 'storybook-static', 'public']);
const MARKUP = /\.(tsx|jsx|vue|svelte|html|astro)$/i;
const CODE = /\.(tsx|jsx|ts|js|mjs|vue|svelte|html|astro)$/i;
const STYLE = /\.(css|scss|sass|less)$/i;
const TESTLIKE = /(\.test\.|\.spec\.|\.stories\.|__tests__|__mocks__|\/e2e\/|\/tests?\/)/i;
const RTL_LANGS = /^(ar|he|fa|ur|ps|ku|yi|dv)([-_][A-Za-z]+)?$/;
const I18N_PKGS = ['next-intl', 'i18next', 'react-i18next', 'next-i18next', 'react-intl', 'vue-i18n', '@nuxtjs/i18n', 'svelte-i18n', '@inlang/paraglide-js', '@lingui/core', 'typesafe-i18n', 'rosetta'];

// ---------------------------------------------------------------------------- files
const files = [];
(function walk(dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name)); }
    else files.push(path.join(dir, e.name));
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

// ---------------------------------------------------------------------------- detect
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const i18nPkgs = I18N_PKGS.filter((p) => deps[p]);

// locale message files: <dir>/<lang>.json or <dir>/<lang>/<ns>.json under a messages/locales/i18n/lang/translations folder
const LOCALE_DIR = /(^|\/)(messages|locales?|i18n|lang|langs|translations|dictionaries)(\/|$)/i;
const localeFiles = files
  .filter((f) => /\.json$/i.test(f) && LOCALE_DIR.test(rel(f)))
  .map((f) => {
    const r = rel(f), base = path.basename(f, '.json'), parent = path.basename(path.dirname(f));
    const isLang = (s) => /^[a-z]{2,3}([-_][A-Za-z]{2,4})?$/.test(s);
    if (isLang(base)) return { file: f, lang: base, group: path.dirname(r) + '/*' + '.json' };
    if (isLang(parent)) return { file: f, lang: parent, group: path.dirname(path.dirname(r)) + '/*/' + base + '.json' };
    return null;
  })
  .filter(Boolean);
const langs = [...new Set(localeFiles.map((l) => l.lang))];

const markupFiles = files.filter((f) => MARKUP.test(f) && !TESTLIKE.test(rel(f)));
const codeFiles = files.filter((f) => CODE.test(f) && !TESTLIKE.test(rel(f)));
const styleFiles = files.filter((f) => STYLE.test(f));
const anyRtlDir = markupFiles.some((f) => /dir\s*=\s*["'{]?\s*["']?rtl|['"]rtl['"]/.test(read(f)));
const rtl = flag('rtl') || langs.some((l) => RTL_LANGS.test(l)) || anyRtlDir;
const i18n = flag('i18n') || i18nPkgs.length > 0 || langs.length > 1;
const tailwind = Boolean(deps.tailwindcss || deps['@tailwindcss/vite'] || deps['@tailwindcss/postcss']);

// ---------------------------------------------------------------------------- helpers
const findings = new Map(); // rule -> {severity, why, items: []}
function add(rule, severity, why, file, line, text) {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  findings.get(rule).items.push({ where: `${rel(file)}:${line}`, text: (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) });
}
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

// Find JSX/HTML opening tags, handling `>` inside {...} and quotes. Returns [{name, attrs, index}]
function tags(src, names) {
  const out = [];
  const re = new RegExp(`<(${names})(?=[\\s/>])`, 'g');
  let m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex, depth = 0, q = null;
    for (; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === q && src[i - 1] !== '\\') q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth <= 0) break;
    }
    out.push({ name: m[1], attrs: src.slice(re.lastIndex, i), index: m.index });
    re.lastIndex = i;
  }
  return out;
}
const hasAttr = (attrs, a) => new RegExp(`(^|[\\s{])${a}\\s*=`).test(attrs) || new RegExp(`(^|\\s)${a}(\\s|$|/)`).test(attrs);
const attrVal = (attrs, a) => (attrs.match(new RegExp(`(?:^|\\s)${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*["'\`]([^"'\`]*)["'\`]\\s*\\})`)) ?? []).slice(1).find((v) => v !== undefined);

// ---------------------------------------------------------------------------- markup rules
for (const f of markupFiles) {
  const src = read(f);

  // 1. images without alt
  for (const t of tags(src, 'img|Image')) {
    if (!hasAttr(t.attrs, 'alt') && !/\{\s*\.\.\./.test(t.attrs))
      add('img-no-alt', 'High', 'Image without alt: screen readers read the file name or nothing. Use a description, or alt="" if decorative.', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
  }

  // 2. form fields without a label
  for (const t of tags(src, 'input|textarea|select|Input|Textarea')) {
    const type = (attrVal(t.attrs, 'type') ?? '').toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
    if (/\{\s*\.\.\./.test(t.attrs) && !hasAttr(t.attrs, 'placeholder')) continue; // props spread: can't tell
    if (hasAttr(t.attrs, 'aria-label') || hasAttr(t.attrs, 'aria-labelledby')) continue;
    const id = attrVal(t.attrs, 'id');
    if (id && new RegExp(`(htmlFor|for)\\s*=\\s*(?:"${id}"|'${id}'|\\{\\s*["'\`]${id}["'\`]\\s*\\})`).test(src)) continue;
    if (/\bid\s*=\s*\{/.test(t.attrs) && /htmlFor\s*=\s*\{/.test(src)) continue; // dynamic id with dynamic htmlFor
    const before = src.slice(0, t.index);
    if ((before.match(/<label\b/g) ?? []).length > (before.match(/<\/label>/g) ?? []).length) continue; // wrapped in <label>
    if (/<(FormControl|FormField)\b/.test(src) && /<FormLabel\b/.test(src)) continue; // shadcn Form handles the link
    const ph = hasAttr(t.attrs, 'placeholder');
    add('input-no-label', 'High', ph ? 'Field uses a placeholder as its only label: it disappears while typing and many screen readers skip it. Add a visible <label>.' : 'Field has no label: add a visible <label htmlFor> (or aria-label for a search box with a visible icon).', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
  }

  // 3. phone/code fields typed as number
  for (const t of tags(src, 'input|Input')) {
    if ((attrVal(t.attrs, 'type') ?? '') === 'number' && /(phone|mobile|tel|otp|code|zip|postal|pin)/i.test(t.attrs))
      add('number-type-for-codes', 'Medium', 'type="number" on a phone/code field drops leading zeros and shows spinners. Use type="tel" or inputMode="numeric".', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
  }

  // 4. click handlers on non-interactive elements (role alone doesn't add keyboard support)
  for (const t of tags(src, 'div|span|li|p|img|td|tr|section|article')) {
    if (!/\bonClick\s*=|@click\s*=|on:click\s*=/.test(t.attrs)) continue;
    const keyboard = hasAttr(t.attrs, '(?:tabIndex|:?tabindex|v-bind:tabindex)') && /\b(onKeyDown|onKeyUp)\s*=|@keydown|@keyup|on:keydown|on:keyup/.test(t.attrs);
    if (!hasAttr(t.attrs, 'role'))
      add('click-on-non-button', 'High', 'Clickable element that is not a button or link: no keyboard access, no role. Use <button> (action) or <a href> (navigation).', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
    else if (!keyboard && /^(button|link|checkbox|switch|radio|tab|menuitem|menuitemcheckbox|menuitemradio|treeitem)$/.test(attrVal(t.attrs, 'role') ?? '')) // widget roles only: containers (dialog, menu, listbox...) often just stopPropagation; options are keyed by their listbox
      add('role-without-keyboard', 'High', 'role without keyboard support: role="button" alone adds no Tab stop and no Enter/Space. Use a real <button>, or add tabIndex={0} and an onKeyDown for Enter and Space.', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
  }

  // 4b. submit disabled until the form is valid
  for (const t of tags(src, 'button|Button')) {
    if (/\bdisabled\s*=\s*\{[^}]*!\s*(?:[\w.]*\.)?(?:formState\.)?isValid\b/.test(t.attrs))
      add('submit-disabled-until-valid', 'Medium', 'Submit disabled until the form is valid: users can\'t tell why it is grey, screen readers skip it and no field error shows. Keep it enabled, show errors on submit; disable only while pending or during a 429 countdown.', f, lineOf(src, t.index), `<${t.name}${t.attrs}>`);
  }

  // 5. per-line checks
  const lines = src.split('\n');
  lines.forEach((l, i) => {
    const n = i + 1;
    if (/\boutline-none\b|outline\s*:\s*(none|0)\b/.test(l) && !/focus-visible|focus:ring|focus:outline|focus-within/.test(l))
      add('focus-removed', 'High', 'Focus outline removed without a focus-visible replacement: keyboard users can\'t see where they are.', f, n, l);
    if (/maximum-scale\s*=\s*1(\.0)?\b|user-scalable\s*=\s*(no|0)|maximumScale\s*:\s*1\b|userScalable\s*:\s*false/.test(l))
      add('zoom-blocked', 'High', 'Zoom is blocked: people with low vision can\'t enlarge the page (WCAG 1.4.4). Remove maximum-scale / user-scalable.', f, n, l);
    if (/[{(]\s*(e|err|error|res|data)\??\.(message|error)\s*[})]/.test(l) && /(toast|alert|setError|<p|<span|<div|\{)/.test(l))
      add('raw-error-shown', 'Medium', 'Raw error text shown to the user (often English, technical, or leaking details). Map it to a translated message: what happened + what to do.', f, n, l);
    if (/\b(h-screen|min-h-screen|max-h-screen)\b|\b100vh\b/.test(l))
      add('vh-on-mobile', 'Low', '100vh is taller than the visible area on mobile browsers (content hides behind the toolbar). Prefer dvh (h-dvh / min-h-dvh).', f, n, l);
    if (/\bwindow\.(alert|confirm|prompt)\s*\(|(^|[^.\w])(alert|confirm)\s*\(\s*['"`]/.test(l))
      add('native-dialog', 'Low', 'Native alert/confirm: untranslatable buttons, blocks the page, looks broken on mobile. Use the design system dialog or toast.', f, n, l);
    if (rtl) {
      const classy = /(className|class|:class|tw|cn|clsx|cva)\s*[=(`]|["'`][^"'`]*\b(ml|mr|pl|pr)-/.test(l);
      if (classy) {
        const re = /(^|[\s"'`{:])((?!rtl:|ltr:)-?(?:ml|mr|pl|pr|scroll-ml|scroll-mr|scroll-pl|scroll-pr)-[\w[\].\/-]+|(?:left|right)-[\w[\].\/-]+|text-(?:left|right)|rounded-(?:l|r|tl|tr|bl|br)(?:-[\w[\]]+)?|border-(?:l|r)(?:-[\w[\]]+)?|float-(?:left|right))(?=$|[\s"'`}])/g;
        let m; const hits = [];
        while ((m = re.exec(l))) { const before = l.slice(0, m.index + m[1].length); if (!/(rtl|ltr):$/.test(before)) hits.push(m[2]); }
        if (hits.length) add('physical-css-in-rtl-app', 'High', 'Left/right classes in an RTL app: the layout won\'t flip in Arabic. Use ms/me/ps/pe/start/end/text-start/text-end/rounded-s/border-s.', f, n, hits.join(' ') + '   ←  ' + l);
      }
    }
    if (i18n && !/(^|[\/\\])global-error\.[jt]sx?$/.test(f)) { // global-error.tsx has no i18n provider: text in the file is expected (i18n-rtl.md §5)
      // text nodes between tags, and literal user-facing attributes
      const textNode = /(?<![=\-])>\s*([^<>{}\n]*[A-Za-z\u0600-\u06FF]{2,}[^<>{}\n]*?)\s*(?:<\/?[A-Za-z]|\{)/g;
      let m;
      while ((m = textNode.exec(l))) {
        const t = m[1].trim();
        if (/^[,&|]/.test(t)) continue; // closing '>' of a TypeScript generic (Foo<A>, B), not JSX text
        if (!t || /^(&\w+;|[\d\s.,:%+\-/×]+)$/.test(t) || /(&&|\|\||;|=>|\(|\)|=)/.test(t)) continue;
        add('hardcoded-text', 'Medium', 'User-visible text written in the code: it won\'t be translated. Move it to the message files and use t().', f, n, t);
      }
      const attr = /\b(placeholder|alt|aria-label|title|label)\s*=\s*["']([^"'{}]*[A-Za-z\u0600-\u06FF]{2,}[^"'{}]*)["']/g;
      while ((m = attr.exec(l))) add('hardcoded-text', 'Medium', 'User-visible text written in the code: it won\'t be translated. Move it to the message files and use t().', f, n, `${m[1]}="${m[2]}"`);
    }
  });
}

// ---------------------------------------------------------------------------- code rules (all source files)
for (const f of codeFiles) {
  const src = read(f);
  src.split('\n').forEach((l, i) => {
    if (/(count|length|qty|quantity|total|num|n|items?)\s*(===?|!==?|>)\s*1\s*\?\s*['"`(t]/.test(l) || /\bpluralize\s*\(/.test(l))
      add('naive-plural', i18n ? 'High' : 'Medium', 'Plural chosen with "=== 1 ?": wrong for Arabic (6 forms) and many languages. Use ICU plural / i18next count / Intl.PluralRules.', f, i + 1, l);
    if (/\.toFixed\(\s*2\s*\)/.test(l) && /(price|total|amount|cost|subtotal|balance)/i.test(l) && !/(defaultValue|value)\s*=/.test(l))
      add('manual-money-format', 'Low', 'Money formatted by hand: use Intl.NumberFormat(locale, {style:"currency"}) so digits, separators and the currency sign follow the language.', f, i + 1, l);
  });
}

// ---------------------------------------------------------------------------- style rules
if (rtl) {
  for (const f of styleFiles) {
    read(f).split('\n').forEach((l, i) => {
      if (/\b(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:\s*(left|right)/.test(l) && !/\[dir=|:dir\(|html\[dir/.test(l))
        add('physical-css-in-rtl-app', 'High', 'Left/right CSS in an RTL app: use margin-inline-start/end, inset-inline-start/end, text-align: start/end.', f, i + 1, l);
    });
  }
}

// ---------------------------------------------------------------------------- locale files
const flatten = (o, p = '', out = {}) => {
  for (const [k, v] of Object.entries(o ?? {})) {
    const key = p ? `${p}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out); else out[key] = v;
  }
  return out;
};
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const groups = {};
for (const l of localeFiles) (groups[l.group] ??= []).push(l);
for (const [group, list] of Object.entries(groups)) {
  if (list.length < 2) continue;
  const parsed = list.map((l) => { try { return { ...l, keys: flatten(JSON.parse(read(l.file))) }; } catch (e) { add('locale-file-invalid', 'High', 'Locale file is not valid JSON.', l.file, 1, String(e.message)); return null; } }).filter(Boolean);
  const base = (k) => k.replace(PLURAL_SUFFIX, '');
  const all = new Set(parsed.flatMap((p) => Object.keys(p.keys).map(base)));
  for (const p of parsed) {
    const mine = new Set(Object.keys(p.keys).map(base));
    const missing = [...all].filter((k) => !mine.has(k));
    for (const k of missing) add('missing-translation', 'High', 'Key exists in another language but not in this file: users will see the key or the other language.', p.file, 1, `${p.lang}: ${k}`);
    if (RTL_LANGS.test(p.lang) && /^ar/.test(p.lang)) {
      for (const [k, v] of Object.entries(p.keys)) {
        if (typeof v === 'string' && /\{\s*\w+\s*,\s*plural\s*,/.test(v) && !(/\bfew\s*\{/.test(v) && /\bmany\s*\{/.test(v)))
          add('arabic-plural-incomplete', 'Medium', 'Arabic ICU plural without "few" and "many" forms: numbers whose last two digits are 3–10 or 11–99 will use the wrong word.', p.file, 1, `${k}: ${v}`);
      }
      const suffixBases = new Set(Object.keys(p.keys).filter((k) => PLURAL_SUFFIX.test(k)).map(base));
      for (const b of suffixBases) {
        const need = ['two', 'few', 'many', 'other'].filter((s) => !(`${b}_${s}` in p.keys));
        if (need.length) add('arabic-plural-incomplete', 'Medium', 'Arabic i18next plural missing forms: 2 and numbers whose last two digits are 3–10 or 11–99 will use the wrong word.', p.file, 1, `${b}: missing _${need.join(', _')}`);
      }
    }
    for (const [k, v] of Object.entries(p.keys)) if (v === '' || v === null) add('empty-translation', 'Medium', 'Empty translation: the UI will show nothing here.', p.file, 1, `${p.lang}: ${k}`);
  }
}

// ---------------------------------------------------------------------------- report
const order = { High: 0, Medium: 1, Low: 2 };
console.log('ux-lint (read-only) — ' + root);
console.log(`Detected: ${files.length} files scanned | i18n: ${i18n ? (i18nPkgs.join(', ') || 'locale files') : 'no'} | languages: ${langs.join(', ') || 'none found'} | RTL checks: ${rtl ? 'on' : 'off'} | Tailwind: ${tailwind ? 'yes' : 'no'}`);
if (!i18n) console.log('Note: no i18n setup found, so hardcoded-text checks are off (use --i18n to force).');
if (!rtl) console.log('Note: no RTL language found, so left/right CSS checks are off (use --rtl to force).');
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings. Still review the flows by hand: this script can\'t judge the experience.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}  ${it.text}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nThis finds patterns only. Also check: empty/error states, confirmations, every screen at 360/390/768/1024/1280/1920 px, keyboard-only use, and contrast.');
