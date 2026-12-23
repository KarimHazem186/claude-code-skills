// node make.mjs [ar|en] — final build of every language in doc.config `languages` (or just the one given):
// compute numbers → build (2–3 passes) → keep each language's build report → claims check (nothing stated as built that
// PRACTICES says is absent) → page frame → verify bookmarks/links survive → parity between languages.
// Each language gets its own HTML (se-<lang>.html) and report (build-report-<lang>.json) for the parity check.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";

const run = (args, env = {}) => execFileSync(process.execPath, args, { stdio: "inherit", env: { ...process.env, ...env } });
const config = (await import(`${new URL("doc.config.mjs", import.meta.url).href}?${Date.now()}`)).default;
const langs = process.argv[2] ? [process.argv[2]] : config.languages ?? [config.lang ?? "ar"];
if (existsSync("data/compute.mjs")) run(["data/compute.mjs"]);
const failed = [];
for (const lang of langs) {
  const cfg = (await import(`${new URL("doc.config.mjs", import.meta.url).href}?${lang}${Date.now()}`)).default;
  const pdf = (cfg.outputFor ?? ((l) => cfg.output))(lang);
  run(["build.mjs", "--out", pdf], { DOC_LANG: lang, DOC_ONLY: "", DOC_HTML: `se-${lang}.html` });
  copyFileSync("build-report.json", `build-report-${lang}.json`);
  try { run(["claims.mjs", lang]); } catch { failed.push(`claims ${lang}`); } // false "as built" claims: reported, build continues
  run(["verify.mjs", pdf]); run(["frame.mjs", pdf]); run(["verify.mjs", pdf]);
}
if (langs.length > 1) try { run(["parity.mjs", ...langs]); } catch { failed.push("parity"); }
if (failed.length) { console.log(`\nNOT READY: ${failed.join(", ")} — see the messages above.`); process.exitCode = 1; }
