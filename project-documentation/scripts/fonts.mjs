// node fonts.mjs http://localhost:3000/login
// Copies the web fonts the running app uses into fonts/ + fonts.css, so the manual uses the app's own typeface.
// Without it, style.css falls back to system fonts (Segoe UI / Noto Sans Arabic / Tahoma / Arial).
import { writeFileSync, mkdirSync } from "node:fs";
import { launch } from "./browser.mjs";

const url = process.argv[2];
if (!url) { console.log("usage: node fonts.mjs <app url>"); process.exit(1); }
mkdirSync(new URL("./fonts/", import.meta.url), { recursive: true });
const b = await launch(); const c = await b.newContext(); const p = await c.newPage();
try { await p.goto(url, { waitUntil: "networkidle", timeout: 30000 }); }
catch (e) { console.log(`! cannot open ${url}: ${String(e.message).split("\n")[0]}. Start the app first.`); await b.close(); process.exit(1); }
await p.evaluate(() => document.fonts.ready);
const { rules, blocked, family, mono } = await p.evaluate(() => {
  const out = []; const blocked = [];
  for (const s of document.styleSheets) {
    try { for (const r of s.cssRules) if (r.cssText.startsWith("@font-face")) out.push({ css: r.cssText, href: s.href || location.href }); }
    catch { if (s.href) blocked.push(s.href); } // a cross-origin stylesheet (Google Fonts, a CDN) can't be read from the page
  }
  const code = document.querySelector("code, pre, kbd");
  return { rules: out, blocked, family: getComputedStyle(document.body).fontFamily, mono: code ? getComputedStyle(code).fontFamily : "" };
});
// Read cross-origin stylesheets directly.
for (const href of blocked) {
  const r = await c.request.get(href).catch(() => null);
  if (r?.ok()) for (const m of (await r.text()).matchAll(/@font-face\s*{[^}]*}/g)) rules.push({ css: m[0], href });
}
let css = "", n = 0;
for (const { css: f, href } of rules) {
  const src = [...f.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
  const first = src.find((s) => !s.startsWith("data:"));
  if (!first) { css += f + "\n"; continue; }
  const abs = new URL(first, href).href; const name = decodeURIComponent(abs.split("/").pop().split("?")[0]).replace(/[^\w.-]/g, "_");
  const r = await c.request.get(abs).catch(() => null); if (!r?.ok()) continue;
  writeFileSync(new URL(`./fonts/${name}`, import.meta.url), await r.body()); n++;
  // Keep only the downloaded file as the source (the other formats in src would point nowhere).
  css += f.replace(/src\s*:[^;]+;?/, `src: url("fonts/${name}");`) + "\n";
}
css += `:root { --doc-font: ${family}; ${mono ? `--doc-mono: ${mono};` : ""} }\n`;
writeFileSync(new URL("./fonts.css", import.meta.url), css);
console.log(`${n} font file${n === 1 ? "" : "s"}; body font: ${family}`);
if (!n) console.log("! no web font was found. The manual uses the system fonts in style.css; add a local font file to fonts/ and fonts.css if the app's font matters.");
await b.close();
