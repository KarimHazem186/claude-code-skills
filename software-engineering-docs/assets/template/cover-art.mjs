// Cover illustration (napkin style): the system's main modules as icon badges joined by a dashed line, plus one
// line under them (faculty/client, project type, date). Both come from doc.config: coverModules and coverLine.
// Keep 3–6 badges. Icons (diag.mjs ICON): user users store shield gear db cloud server chat cube cart heart search card
// truck chart doc check warn clock money code test rocket git layers target bulb lock link globe ai calendar flag loop
// eye wrench bug mobile key mail tag.
import { iconSvg, PAL, setBrand } from "./diag.mjs";
import { MODULES } from "./data/model.mjs";

export const coverArt = (config, lang) => {
  const t = (v) => (v && typeof v === "object" ? v[lang] ?? "" : v ?? "");
  setBrand(config.accent, config.accent2);
  // No coverModules in doc.config: the first five modules of the project model.
  const items = config.coverModules?.length ? config.coverModules : MODULES.slice(0, 5).map((m) => ({ icon: m.icon, label: { ar: m.ar, en: m.en } }));
  const cycle = ["brand", "teal", "lav", "sand", "rose", "sky"];
  const badges = items.length ? `<div class="cv-art"><div class="cv-line"></div>${items.map((m, i) => {
    const [f, s] = PAL[m.color ?? cycle[i % cycle.length]] ?? PAL.brand;
    return `<div class="cv-pill" style="--f:${f};--s:${s}"><span>${iconSvg(m.icon ?? "layers", s, 26)}</span><b>${t(m.label)}</b></div>`;
  }).join("")}</div>` : "";
  const line = config.coverLine ? `<div class="cv-uni">${t(config.coverLine)}</div>` : "";
  return badges + line;
};
