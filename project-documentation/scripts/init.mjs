// node <skill>/scripts/init.mjs <target-folder> [--lang ar|en] [--force] [--style]
// Creates a documentation project: the engine (kit, build, check, shots) + a starter config and chapters.
// Run again on an existing project to update the engine only; config, chapters and shots are never touched.
// style.css is kept too, unless --style is given (do that after an engine update, then re-apply any local changes).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";

const ENGINE = ["kit.mjs", "build.mjs", "check.mjs", "shot.mjs", "browser.mjs", "fonts.mjs", "pdf.mjs"];
const args = process.argv.slice(2);
const usage = () => { console.log("usage: node init.mjs <target-folder> [--lang ar|en] [--force] [--style]"); process.exit(1); };
const li = args.indexOf("--lang");
const lang = li >= 0 ? args[li + 1] : "ar";
if (!["ar", "en"].includes(lang)) { console.log(`--lang must be ar or en (got ${lang ?? "nothing"})`); usage(); }
const target = args.find((a, i) => !a.startsWith("--") && (li < 0 || i !== li + 1));
if (!target) usage();
const force = args.includes("--force");
const dest = resolve(target);
const here = fileURLToPath(new URL("./", import.meta.url));
const template = fileURLToPath(new URL("../assets/template/", import.meta.url));

const isProject = existsSync(join(dest, "doc.config.mjs"));
if (isProject) {
  // Never overwrite a manual's content, even with --force.
  console.log(`${dest} already has a documentation project. Updating the engine only; config, chapters and shots are kept${args.includes("--style") ? ", style.css is replaced" : " (add --style to replace style.css too)"}.`);
} else {
  if (!isProject && existsSync(dest) && readdirSync(dest).length && !force) {
    console.log(`${dest} is not empty. Pick a new folder (for example docs/manual) or add --force to write the starter files into it.`);
    process.exit(1);
  }
  mkdirSync(dest, { recursive: true });
  cpSync(template, dest, { recursive: true, force: true });
  const cfg = join(dest, "doc.config.mjs");
  writeFileSync(cfg, readFileSync(cfg, "utf8").replace(/lang: "ar"/, `lang: "${lang}"`));
}
for (const f of ENGINE) cpSync(join(here, f), join(dest, f));
if (!existsSync(join(dest, "style.css")) || args.includes("--style")) cpSync(join(template, "style.css"), join(dest, "style.css"));
for (const d of ["shots", "assets", "check"]) mkdirSync(join(dest, d), { recursive: true });

console.log(`Documentation project ready in ${dest}
Next:
  cd "${dest}"
  npm install                         # playwright-core, pdfjs-dist (+ @napi-rs/canvas to draw pages), local to this folder
  node build.mjs                      # builds the sample → manual.pdf
Then edit doc.config.mjs, write chapters/, and the screenshot scripts in shoot/.
Files: ${readdirSync(dest).join(", ")}`);
