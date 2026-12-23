// Screenshot helpers for shoot/*.mjs scripts.
//
//   import { start, open, shot } from "../shot.mjs";
//   const { browser, page } = await start({ role: "admin" });   // signs in (saved session or shoot/login.mjs)
//   await open(page, "/sales/new");                             // goes there and waits until the page settles
//   await shot(page, "sales-new", { area: page.getByRole("dialog"), marks: [{ at: page.getByLabel("Customer"), n: 1 }] });
//   await browser.close();
//
// Sign-in with a one-time code (OTP/2FA) can't be scripted. Sign in once by hand, then the scripts reuse the session:
//   node shot.mjs --save-login admin        opens a browser window at the sign-in page; you sign in yourself
//   node shot.mjs --forget-logins           deletes the saved sessions (do this when the screenshots are done)
//
// Credentials never live in files: shoot/login.mjs reads them from environment variables.
import { writeFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { launch } from "./browser.mjs";

const root = new URL("./", import.meta.url);
const SHOTS = fileURLToPath(new URL("shots/", root));
const AUTH = fileURLToPath(new URL("shoot/.auth/", root));
if (!existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });
const config = (await import(new URL("doc.config.mjs", root).href)).default;
const loginPath = config.loginPath ?? "/login";
const locale = config.lang === "en" ? "en-US" : "ar-EG";

export const roleKey = (role) => String(role).toUpperCase().replace(/[^A-Z0-9]+/g, "_");
export const authFile = (role) => `${AUTH}${roleKey(role).toLowerCase()}.json`;

const DIGIT = "[0-9\u0660-\u0669\u06F0-\u06F9]"; // Western, Arabic-Indic and Eastern Arabic-Indic digits
/** Text that must never appear in a screenshot: emails, phone and ID numbers (10+ digits, also written with spaces or
 *  dashes, or in Arabic digits), plus the project's own patterns from config.mask. */
const MASKS = [
  String.raw`[\w.+-]+@[\w-]+(\.[\w-]+)+`,
  String.raw`(?<![\w.,/-])\+?${DIGIT}(?:[ \-]?${DIGIT}){9,}(?![\w,/:])`,
  ...(config.mask ?? []),
];

// Dev overlays, toasts, progress bars, the caret, animations and scrollbars: nothing transient in a finished shot.
const HIDE = [
  "nextjs-portal", "[data-nextjs-toast]", "[data-nextjs-dialog-overlay]", "next-route-announcer", "#__next-build-watcher",
  "vite-error-overlay", "#webpack-dev-server-client-overlay", "astro-dev-toolbar", "#nprogress", ".nprogress-custom-parent #nprogress",
  "[data-sonner-toaster]", ".Toastify", "#toast-container", ".toast-container",
  ...(config.hide ?? []),
];
const CSS = `${HIDE.join(",")}{visibility:hidden!important}
*,*::before,*::after{caret-color:transparent!important;animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important}
::-webkit-scrollbar{width:0!important;height:0!important}`;

async function reachable(url) {
  try { await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000) }); }
  catch (e) { throw new Error(`The app is not reachable at ${url} (${e.cause?.code ?? e.message}). Start it with demo data first, or fix appUrl in doc.config.mjs.`); }
}

function contextOptions({ phone = false, baseURL = config.appUrl } = {}) {
  return {
    baseURL, locale, timezoneId: config.timezone ?? "Africa/Cairo", colorScheme: config.colorScheme ?? "light",
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: phone ? 2 : 1.5, isMobile: phone, hasTouch: phone,
  };
}

/** Opens a browser context in the document's language, signed in as `role` (unless login: false). */
export async function start({ role = "default", phone = false, login = true, baseURL = config.appUrl } = {}) {
  if (!baseURL) throw new Error("Set appUrl in doc.config.mjs (for example http://localhost:3000).");
  await reachable(baseURL);
  const saved = login && existsSync(authFile(role)) ? authFile(role) : undefined;
  const browser = await launch();
  const ctx = await browser.newContext({ ...contextOptions({ phone, baseURL }), storageState: saved });
  await ctx.addInitScript((css) => {
    const add = () => {
      if (document.getElementById("__docs_shot_css")) return;
      const s = document.createElement("style"); s.id = "__docs_shot_css"; s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    };
    if (document.documentElement) add();
    document.addEventListener("DOMContentLoaded", add);
  }, CSS);
  try {
    if (config.beforeShoot) await config.beforeShoot(ctx); // e.g. force the light theme stored in localStorage
    if (login && saved) {
      const age = (Date.now() - statSync(saved).mtimeMs) / 3600000;
      console.log(`  using the saved sign-in for role "${role}"${age > 12 ? ` (saved ${Math.round(age)} h ago; it may have expired)` : ""}`);
    } else if (login) {
      const loginUrl = new URL("shoot/login.mjs", root);
      if (!existsSync(loginUrl)) throw new Error("shoot/login.mjs is missing");
      await (await import(loginUrl.href)).default(ctx, role);
    }
  } catch (e) {
    await browser.close(); // otherwise the open browser keeps the script running after the error
    throw e;
  }
  ctx.__docsSignedIn = login;
  const page = await ctx.newPage();
  return { browser, ctx, page };
}

/** Waits until the page has settled: network quiet (max 5 s), web fonts loaded, images decoded. */
export async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); })));
  }).catch(() => {});
  await page.waitForTimeout(250);
}

/** Goes to a path of the app and waits until the page settles. */
export async function open(page, path) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await settle(page);
  return page;
}

async function maskText(page) {
  await page.evaluate((sources) => {
    const res = sources.map((s) => new RegExp(s, "g"));
    const clean = (v) => res.reduce((acc, re) => acc.replace(re, "•••"), v);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const v = clean(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    for (const i of document.querySelectorAll("input, textarea")) {
      if (i.type === "password") continue;
      const v = clean(i.value); if (v !== i.value) i.value = v;
      const p = i.getAttribute("placeholder"); if (p && clean(p) !== p) i.setAttribute("placeholder", clean(p));
    }
    for (const el of document.querySelectorAll("[title]")) { const v = el.getAttribute("title"); if (clean(v) !== v) el.setAttribute("title", clean(v)); }
  }, MASKS);
}

/** Paints masked elements over in place (gray box, text and images hidden). Done in the page, not as an overlay,
 *  so a dialog or menu that covers a masked element still covers its gray box too. */
async function maskElements(page, list) {
  for (const x of list) {
    const loc = typeof x === "string" ? page.locator(x) : x;
    await loc.evaluateAll((els) => els.forEach((e) => e.setAttribute("data-docs-mask", ""))).catch(() => {});
  }
  await page.addStyleTag({ content: `[data-docs-mask]{color:transparent!important;text-shadow:none!important;background:#d5dae2!important;background-image:none!important;border-radius:3px}
[data-docs-mask] *{visibility:hidden!important}
img[data-docs-mask],svg[data-docs-mask],canvas[data-docs-mask],video[data-docs-mask],picture[data-docs-mask]{filter:grayscale(1) brightness(0) invert(.86)!important}` });
}

/**
 * Screenshot + callout boxes → shots/<name>.jpg and shots/<name>.json.
 *   marks:  [{ at: Locator, n: 1, corner?: "start"|"end" }]  numbered in the order the procedure's steps use them
 *   area:   Locator (or array) to crop to, with `margin` px around it; "full" = whole page; omitted = the viewport
 *   mask:   extra Locators or selectors to paint over (names, addresses, avatars); config.maskSelectors always apply.
 *           The masking stays on the page afterwards: reload (open) before a shot that should show those elements.
 */
export async function shot(page, name, { marks = [], area, margin = 14, maxHeight = 0, mask = [] } = {}) {
  await settle(page);
  if (page.context().__docsSignedIn && new URL(page.url()).pathname.startsWith(loginPath))
    console.warn(`  ! ${name}: this is the sign-in page. The sign-in failed or the saved session expired (node shot.mjs --save-login <role>).`);
  await maskText(page);
  await maskElements(page, [...(config.maskSelectors ?? []), ...[].concat(mask)]);
  const box = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; });
  const doc = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, sx: scrollX, sy: scrollY, vw: innerWidth, vh: innerHeight }));
  let clip;
  if (area === "full") clip = { x: 0, y: 0, width: doc.w, height: doc.h };
  else if (area) {
    const bs = [];
    for (const a of [].concat(area)) {
      const loc = (typeof a === "string" ? page.locator(a) : a).first();
      if (!(await loc.count())) throw new Error(`${name}: the crop area was not found on ${page.url()}`);
      bs.push(await box(loc));
    }
    const x0 = Math.max(0, Math.min(...bs.map((b) => b.x)) - margin), y0 = Math.max(0, Math.min(...bs.map((b) => b.y)) - margin);
    const x1 = Math.min(doc.w, Math.max(...bs.map((b) => b.x + b.w)) + margin), y1 = Math.min(doc.h, Math.max(...bs.map((b) => b.y + b.h)) + margin);
    clip = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  } else clip = { x: doc.sx, y: doc.sy, width: doc.vw, height: doc.vh };
  if (maxHeight && clip.height > maxHeight) clip.height = maxHeight;
  if (clip.width < 10 || clip.height < 10) throw new Error(`${name}: the crop area is empty (${Math.round(clip.width)}×${Math.round(clip.height)})`);

  const out = [], seen = new Set();
  for (const m of marks) {
    const loc = (typeof m.at === "string" ? page.locator(m.at) : m.at).first();
    if (seen.has(m.n)) console.warn(`  ! ${name}: callout ${m.n} is used twice`);
    seen.add(m.n);
    if (!(await loc.count())) { console.warn(`  ! ${name}: callout ${m.n} not found`); continue; }
    if (!(await loc.isVisible())) { console.warn(`  ! ${name}: callout ${m.n} is hidden on the page`); continue; }
    const b = await box(loc);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (cx < clip.x || cx > clip.x + clip.width || cy < clip.y || cy > clip.y + clip.height) {
      console.warn(`  ! ${name}: callout ${m.n} is outside the cropped area (widen area or drop the mark)`); continue;
    }
    out.push({ n: m.n, x: b.x - clip.x, y: b.y - clip.y, w: b.w, h: b.h, ...(m.corner ? { corner: m.corner } : {}) });
  }
  if (marks.length && !out.length) console.warn(`  ! ${name}: none of the ${marks.length} callouts could be placed`);

  const file = `${SHOTS}${name}.jpg`;
  await page.screenshot({ path: file, type: "jpeg", quality: 84, clip, fullPage: true, animations: "disabled", caret: "hide" });
  writeFileSync(`${SHOTS}${name}.json`, JSON.stringify({ w: clip.width, h: clip.height, marks: out }));
  console.log(`  shot ${name} (${Math.round(clip.width)}×${Math.round(clip.height)}, ${out.length} callout${out.length === 1 ? "" : "s"}, ${Math.round(statSync(file).size / 1024)} KB): look at it before using it`);
}

// ---- command line: saved sign-in sessions for OTP/2FA apps ------------------------------------------------------------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  if (a[0] === "--forget-logins") {
    rmSync(AUTH, { recursive: true, force: true });
    console.log("Deleted the saved sign-in sessions (shoot/.auth/).");
  } else if (a[0] === "--save-login") {
    const role = a[1] ?? "default";
    try { await reachable(config.appUrl); } catch (e) { console.log(`! ${e.message}`); process.exit(1); }
    const b = await launch({ headless: false });
    const ctx = await b.newContext({ ...contextOptions(), viewport: null });
    const p = await ctx.newPage();
    await p.goto(loginPath);
    console.log(`Sign in as the demo account for role "${role}" in the browser window (including any one-time code).\nWaiting up to 5 minutes; the window closes by itself once you are in.`);
    try { await p.waitForURL((u) => !u.pathname.startsWith(loginPath), { timeout: 300000 }); }
    catch { console.log("Timed out on the sign-in page. Nothing was saved."); await b.close(); process.exit(1); }
    await p.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
    mkdirSync(AUTH, { recursive: true });
    writeFileSync(`${AUTH}.gitignore`, "*\n"); // the session is a credential: never commit it
    await ctx.storageState({ path: authFile(role) });
    await b.close();
    console.log(`Saved the session for role "${role}" in shoot/.auth/ (git-ignored). It is a credential: delete it when done with node shot.mjs --forget-logins`);
  } else {
    console.log("usage: node shot.mjs --save-login <role>   |   node shot.mjs --forget-logins");
  }
}
