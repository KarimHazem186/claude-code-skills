// node <skill>/scripts/init.mjs <target-folder> [--lang ar|en|both] [--force] [--style]
// Creates a software-engineering documentation project: the engine (kit, build, check, diagrams, frame, parity, sheets)
// + a starter config, the project model (data/), the computation script and the chapter catalogue.
// Run again on an existing project to update the engine only; config, data, chapters and style.css are never touched
// (style.css is replaced only with --style; re-apply local changes after).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";

const ENGINE = ["kit.mjs", "build.mjs", "check.mjs", "shot.mjs", "browser.mjs", "fonts.mjs", "pdf.mjs",
  "diag.mjs", "frame.mjs", "make.mjs", "parity.mjs", "claims.mjs", "verify.mjs", "sheet.mjs", "findpage.mjs", "palette.mjs"];
const args = process.argv.slice(2);
const usage = () => { console.log("usage: node init.mjs <target-folder> [--lang ar|en|both] [--force] [--style]"); process.exit(1); };
const li = args.indexOf("--lang");
const lang = li >= 0 ? args[li + 1] : "both";
if (!["ar", "en", "both"].includes(lang)) { console.log(`--lang must be ar, en or both (got ${lang ?? "nothing"})`); usage(); }
const target = args.find((a, i) => !a.startsWith("--") && (li < 0 || i !== li + 1));
if (!target) usage();
const dest = resolve(target);
const here = fileURLToPath(new URL("./", import.meta.url));
const template = fileURLToPath(new URL("../assets/template/", import.meta.url));

if (existsSync(join(dest, "doc.config.mjs"))) {
  console.log(`${dest} already has a documentation project. Updating the engine only; config, data, chapters are kept${args.includes("--style") ? ", style.css is replaced" : " (add --style to replace style.css too)"}.`);
} else {
  if (existsSync(dest) && readdirSync(dest).length && !args.includes("--force")) {
    console.log(`${dest} is not empty. Pick a new folder (for example docs/se-document) or add --force.`);
    process.exit(1);
  }
  mkdirSync(dest, { recursive: true });
  cpSync(template, dest, { recursive: true, force: true });
  const cfg = join(dest, "doc.config.mjs");
  const langs = lang === "both" ? '["ar", "en"]' : `["${lang}"]`;
  writeFileSync(cfg, readFileSync(cfg, "utf8").replace(/const LANGS = \[[^\]]*\]/, `const LANGS = ${langs}`));
}
for (const f of ENGINE) cpSync(join(here, f), join(dest, f));
if (!existsSync(join(dest, "style.css")) || args.includes("--style")) cpSync(join(template, "style.css"), join(dest, "style.css"));
for (const d of ["assets", "check", "out"]) mkdirSync(join(dest, d), { recursive: true });

console.log(`SE documentation project ready in ${dest}
Next:
  cd "${dest}"
  npm install                 # playwright-core, pdfjs-dist, pdf-lib, @napi-rs/canvas — local to this folder
  node make.mjs               # computes data/numbers.json, builds every language, frames, verifies, checks parity
Then: fill data/model.mjs from the project, set doc.config.mjs (identity, palette, chapters), write the chapters.
Files: ${readdirSync(dest).join(", ")}`);
