// node palette.mjs <project-folder> — finds the project's brand colours and proposes accent / accent2 for doc.config.
// Looks in Tailwind configs, CSS custom properties, theme files (MUI, Chakra, Ant Design, Flutter/Android colours) and
// the web manifest. A colour used for table headers carries white text, so the proposal is darkened until white text
// reaches a contrast of at least 4.5:1 (WCAG AA). Prints candidates with where each was found; you pick, the user confirms.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { contrast, mix } from "./diag.mjs";

const root = process.argv[2] ?? ".";
const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "vendor", ".nuxt", "coverage", "storage"]);
const WANT = /(tailwind\.config\.[cm]?[jt]s|\.css|\.scss|theme\.[jt]sx?|theme\/.*\.[jt]sx?|colors?\.[jt]s|colors\.xml|manifest\.json|site\.webmanifest|app_colors?\.dart|variables\.(s?css|less))$/i;
const files = [];
const walk = (d, depth = 0) => { if (depth > 7) return; for (const n of readdirSync(d)) { if (SKIP.has(n)) continue; const p = join(d, n); let s; try { s = statSync(p); } catch { continue; } if (s.isDirectory()) walk(p, depth + 1); else if (WANT.test(p.replace(/\\/g, "/")) && s.size < 400000) files.push(p); } };
walk(root);

const NAMED = /(primary|brand|accent|secondary|main|theme[-_]?color|colorPrimary|--p\b|--color-primary|--primary)/i;
const hits = new Map(); // hex -> { score, where:Set }
const add = (hex, score, where) => {
  let h = hex.toLowerCase(); if (h.length === 4) h = "#" + h.slice(1).split("").map((c) => c + c).join("");
  if (!/^#[0-9a-f]{6}$/.test(h)) return;
  const e = hits.get(h) ?? { score: 0, where: new Set() }; e.score += score; e.where.add(where); hits.set(h, e);
};
for (const f of files) {
  const text = readFileSync(f, "utf8"); const rel = relative(root, f).replace(/\\/g, "/");
  for (const line of text.split(/\r?\n/)) {
    for (const m of line.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g)) add(m[0], NAMED.test(line) ? 5 : 1, rel);
    for (const m of line.matchAll(/0x[fF]{2}([0-9a-fA-F]{6})/g)) add("#" + m[1], NAMED.test(line) ? 5 : 1, rel); // Flutter Color(0xFF......)
  }
}
const grey = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 18; };
const usable = (h) => { let c = h; let steps = 0; while (contrast(c, "#ffffff") < 4.5 && steps < 20) { c = mix(c, "#000000", 0.08); steps++; } return c; };
const ranked = [...hits.entries()].filter(([h]) => !grey(h)).sort((a, b) => b[1].score - a[1].score).slice(0, 8);
if (!ranked.length) {
  console.log(JSON.stringify({ found: 0, proposal: { accent: "#1f3a68", accent2: "#8a2d1f" }, note: "No brand colours found: neutral navy + brick proposed. Ask the user for brand colours or a logo." }, null, 1));
  process.exit(0);
}
const out = ranked.map(([hex, e]) => ({ hex, score: e.score, whiteText: Math.round(contrast(hex, "#ffffff") * 10) / 10, asHeader: usable(hex), where: [...e.where].slice(0, 3) }));
const accent = out[0].asHeader;
const second = out.slice(1).find((c) => { const d = c.hex; return Math.abs(parseInt(d.slice(1, 3), 16) - parseInt(out[0].hex.slice(1, 3), 16)) + Math.abs(parseInt(d.slice(3, 5), 16) - parseInt(out[0].hex.slice(3, 5), 16)) + Math.abs(parseInt(d.slice(5, 7), 16) - parseInt(out[0].hex.slice(5, 7), 16)) > 120; });
console.log(JSON.stringify({ found: hits.size, scanned: files.length, candidates: out, proposal: { accent, accent2: second ? second.asHeader : mix(accent, "#8a2d1f", 0.6) },
  note: "accent = table headers, cover band, headings (white text on it must reach 4.5:1). accent2 = critical path, highlights, cover band end. Confirm with the user." }, null, 1));
