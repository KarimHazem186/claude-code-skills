# Accessibility and responsive layout

Read this before building or reviewing interactive components, layouts, or checking a screen on mobile. React Native screens (labels, large system fonts, TalkBack/VoiceOver) are applied by `mobile-engineer` with these rules.

Target: **WCAG 2.2 level AA**. It's the common legal and practical bar. You can check the code against it, but don't claim compliance: a real test with a screen reader and keyboard is still needed.

---

## 1. The numbers

| Rule | Value | WCAG |
|---|---|---|
| Text contrast | ≥ 4.5:1 (normal), ≥ 3:1 (large: 24px, or 18.7px bold) | 1.4.3 |
| Non-text contrast (icons, input borders, focus ring, chart lines) | ≥ 3:1 | 1.4.11 |
| Touch / click target | ≥ 24×24 CSS px (AA); aim for 44×44 on mobile | 2.5.8 (AA), 2.5.5 (AAA) |
| Zoom | content works at 200%, reflows at 320px width without 2-D scrolling | 1.4.4, 1.4.10 |
| Text spacing | survives line-height 1.5, letter spacing 0.12em, word spacing 0.16em | 1.4.12 |
| Focus | visible, not hidden behind sticky headers/footers | 2.4.7, 2.4.11 |
| Motion | respect `prefers-reduced-motion`; nothing flashes more than 3×/s | 2.3.3 (AAA), 2.3.1 |
| Time limits | user can extend or turn off (session timeouts warn before expiring) | 2.2.1 |
| Dragging | every drag (sortable list, slider, map pin, image cropper, kanban card) also works with single taps/clicks | 2.5.7 (AA) |
| Redundant entry | don't ask again for something given earlier in the same flow: prefill it or offer "Same as shipping address" | 3.3.7 (A) |
| Consistent help | help/contact/WhatsApp link in the same place on every page | 3.2.6 (A) |
| Language of parts | passages in the other language carry `lang` | 3.1.2 (AA) |
| Captions | videos with speech or information have captions | 1.2.2 (A) |

Muted grey text on white is the most common failure: `#9ca3af` on white is about 2.5:1 (fails). Check the theme's muted/placeholder/disabled colors once, at the token level.

---

## 2. Semantics first

```tsx
// ❌ clickable div: no keyboard, no role, no focus
<div onClick={addToCart} className="btn">Add</div>
// ✅
<button type="button" onClick={addToCart}>{t('cart.add')}</button>

// ❌ link that is really an action / action that is really a link
<a onClick={save}>Save</a>         →  <button>
<button onClick={() => router.push('/orders')}>Orders</button>  →  <Link href="/orders">

// icon-only button
<button type="button" aria-label={t('cart.remove', { name: item.name })}><TrashIcon aria-hidden /></button>
```

- `<button>` for actions, `<a href>`/`Link` for navigation, `<form>` + `onSubmit` for forms (Enter submits).
- Landmarks: `header`, `nav`, `main` (one), `footer`; one `h1` per page, headings don't skip levels.
- Lists are `ul/ol`, tables of data are `<table>` with `<th scope>`.
- Images: meaningful → descriptive `alt` (translated); decorative → `alt=""`; product photos → the product name at least.
- Prefer the design system's accessible primitives (Radix/shadcn, React Aria, Headless UI) over custom widgets. If you build a custom one, follow the WAI-ARIA Authoring Practices pattern for it.

---

## 3. Keyboard and focus

- Everything works with Tab / Shift+Tab / Enter / Space / Escape / arrow keys (in menus, tabs, radio groups).
- Visible focus: Tailwind `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`. Never `outline-none` alone.
- **Dialogs/drawers/sheets:** focus moves in on open, Tab stays inside, Escape closes, focus returns to the opener. Background is inert.
- **A row menu that opens a dialog** (shadcn/Radix `DropdownMenu` → "Delete?" `Dialog`, the usual admin-table pattern): opened from inside a `DropdownMenuItem`, the menu and the dialog can both manage focus and `pointer-events`, and Radix may leave `pointer-events: none` on `<body>` after the dialog closes, so the whole page stops responding to clicks (check against your Radix version). Fix: keep the dialog's `open` state outside the menu (in the row or the table), set it from the item's `onSelect`, and render the `Dialog` outside the `DropdownMenu`; or use `<DropdownMenu modal={false}>`. Then check that clicks work after closing the dialog and that focus returns to the row's menu button.
- **Toasts:** announced (`aria-live="polite"`), stay at least ~5 s, pausable on hover/focus, and important actions in a toast (Undo) are also reachable by keyboard.
- **After navigation in an SPA**, focus stays on the clicked link and screen readers hear nothing. Next.js has a built-in route announcer; React Router, Vite SPAs and Vue Router don't. There, on every route change set `document.title` (translated, "Orders · MyShop") and move focus to the new page's `h1` (`<h1 tabIndex={-1} ref={h1Ref}>`, `h1Ref.current?.focus()` in an effect keyed on the pathname; not on the first load). Check with a screen reader: tapping "Orders" announces the new heading.
- "Skip to content" link on pages with long navigation.
- Sticky headers: add `scroll-padding-top` so focused elements aren't hidden underneath.

---

## 4. Forms (see forms-inputs.md for code)

Visible `<label>` for each field, errors linked with `aria-describedby`, `aria-invalid` on invalid fields, required fields marked in text (not only `*` color), errors announced, focus to the first error, groups of radios/checkboxes inside `<fieldset><legend>`.

---

## 4b. WCAG 2.2 items AI-built apps usually miss

- **Drag has a tap alternative (2.5.7).** Sortable lists get "Move up / Move down" buttons (or a position select), sliders get − / + buttons or a number input, croppers get zoom and move buttons, kanban cards get a "Move to…" menu. Keyboard support is a separate rule (2.1.1): the alternative must be real `<button>`s, which covers both. dnd-kit and similar libraries have keyboard sensors; turn them on, but still add the buttons for touch and switch users.
- **Don't make people type it twice (3.3.7).** Billing address → a checked "Same as shipping address" box; a second checkout step → prefill name and phone from the first step or the profile. WCAG allows asking again only when re-entering is essential, needed for security (e.g. typing the current password again), or the earlier information is no longer valid. A second "confirm your phone number" field is not needed: show the number back for review instead.
- **Help in the same place (3.2.6).** The help link or WhatsApp button stays in the same spot and order on every page (see account-and-links.md §3).
- **`lang` on the other language (3.1.2).** An English product name or quote inside an Arabic page: `<span lang="en">Wireless Mouse</span>` (and `lang="ar"` the other way). `<bdi>` and `dir` fix the direction only; they don't tell a screen reader which voice to use, so a passage can need both: `<bdi lang="en">…</bdi>`. Single brand names and codes don't need it.
- **Captions (1.2.2).** A product demo or tutorial video with speech gets captions (a `<track kind="captions" srclang="ar">` WebVTT file, or the video host's captions) in the page's language. Autoplay videos start muted.

---

## 5. Responsive layout

**Sizes to check** (Chrome DevTools device toolbar: Ctrl+Shift+M / Cmd+Shift+M):

| Width × height | Represents |
|---|---|
| 360 × 740 | Small/common Android (most Egyptian traffic) |
| 390 × 844 | iPhone 12–15 |
| 768 × 1024 | Tablet portrait |
| 1024 × 768 | Tablet landscape / small laptop |
| 1280 × 800 | Laptop |
| 1920 × 1080 | Desktop |

Also: 320px wide (zoom/reflow requirement), landscape phone (short height: are dialogs scrollable?), and each size in RTL.

**Rules:**
- Mobile-first CSS (base styles for phones, `sm:`/`md:`/`lg:` add up) unless the profile says desktop first.
- No fixed widths on containers (`w-[600px]`); use `max-w-*` + `w-full`.
- **Tables on phones:** turn rows into cards (label: value), or put the table in `overflow-x-auto` with the first column sticky. Never let the whole page scroll sideways.
- Forms: one column on phones; the primary button full-width at the bottom of the form.
- Navigation: a menu button (with `aria-expanded`) opening a sheet/drawer on phones; bottom tab bar only for app-like products with 3–5 main sections.
- Dialogs on phones become full-height sheets or have `max-h-[90dvh] overflow-y-auto`.
- Use `dvh` units (`min-h-dvh`, `h-dvh`) for full-height layouts; `100vh` is taller than the visible area on mobile browsers.
- Fixed bottom bars: `padding-bottom: env(safe-area-inset-bottom)` and `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. **Never** `maximum-scale=1` or `user-scalable=no`.
- Inputs ≥ 16px font on mobile (iOS auto-zooms smaller ones).
- The on-screen keyboard covers the bottom of the screen: don't put the only submit button in a fixed footer of a long form without testing it; scroll the focused input into view.
- Long unbroken text (emails, URLs, Arabic words without spaces in names) uses `break-words` / `overflow-wrap:anywhere` / `min-w-0` on flex children.
- Images: `max-w-full h-auto`, or the framework's image component with `sizes` (`speed-engineer` owns the sizes/formats).
- Hover-only interactions (tooltips with important info, menus that open on hover) must also work on tap and keyboard.

---

## 6. Dark mode (if the app has it)

- Colors come from tokens (CSS variables) that change per theme; no hardcoded `bg-white`/`text-black` in components.
- Re-check contrast in dark mode, especially muted text, borders and focus rings.
- Images/logos with transparent backgrounds may disappear on dark: provide a dark variant or a background.
- Respect the system setting by default (`prefers-color-scheme`); remember the user's choice; avoid a flash of the wrong theme on load (set the class on the server or with a tiny inline script).

---

## 7. How to verify (in order of effort)

1. **Static:** `scripts/ux-lint.mjs` (missing alt/labels, clickable divs, outline-none, zoom blocking, physical CSS in RTL apps).
2. **Keyboard pass:** unplug the mouse mentally; do the main flow with Tab/Enter/Escape.
3. **Sizes pass:** the 6 sizes above, both directions. If a browser tool is available and the app runs, resize and screenshot yourself; look for overflow (`document.documentElement.scrollWidth > innerWidth`), overlapping elements and cut text.
4. **Contrast:** DevTools color picker shows the ratio; or Lighthouse → Accessibility.
5. **Automated:** Lighthouse or axe DevTools in the browser (no install in the project). For CI, `@axe-core/playwright` or `jest-axe` (ask before adding).
6. **Screen reader spot check** (NVDA on Windows, VoiceOver on Mac/iPhone, TalkBack on Android) for the signup and main flows. Recommend it to the user; you can't run it yourself.
