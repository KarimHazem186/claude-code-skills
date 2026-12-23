// Napkin-style diagrams as inline SVG/HTML, numbered with the engine's figures.
// Every text argument is a plain string or { ar, en }. Text is real text in the PDF (searchable, sharp).

// Named fills/strokes for diagrams. "brand", "brand2" and "ink" follow doc.config accent/accent2 (see setBrand).
export const PAL = {
  brand: ["#e8edf5", "#1f3a68"], brand2: ["#f7e6e3", "#8a2d1f"],
  olive: ["#eef1e4", "#5f6f45"], sand: ["#fbf3dc", "#a8801f"], rose: ["#f9e4e4", "#9b2c3a"], sky: ["#e3eef8", "#2f6690"],
  mint: ["#e1f3ea", "#2e7d5b"], lav: ["#ece8f7", "#5b4a99"], grey: ["#f1f2f4", "#5d6576"], teal: ["#def1ef", "#00796b"],
  orange: ["#fdeadb", "#b85a17"], white: ["#ffffff", "#5d6576"], ink: ["#1f3a68", "#1f3a68"],
};
const CYCLE = ["brand", "sky", "sand", "mint", "rose", "lav", "teal", "orange"];

// Colour helpers: hex <-> rgb, mixing and WCAG contrast (also used by palette.mjs).
export const hexRgb = (h) => { const x = h.replace("#", ""); const v = x.length === 3 ? x.split("").map((c) => c + c).join("") : x; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); };
export const rgbHex = (r) => "#" + r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, w) => rgbHex(hexRgb(a).map((v, i) => v * (1 - w) + hexRgb(b)[i] * w)); // w = share of b
const lum = (h) => { const [r, g, b] = hexRgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Points the brand colours at the document accent(s). Called by makeDiag with doc.config accent/accent2. */
export function setBrand(accent, accent2) {
  if (accent && /^#[0-9a-f]{3,6}$/i.test(accent)) { PAL.brand = [mix(accent, "#ffffff", 0.88), accent]; PAL.ink = [accent, accent]; }
  if (accent2 && /^#[0-9a-f]{3,6}$/i.test(accent2)) PAL.brand2 = [mix(accent2, "#ffffff", 0.88), accent2];
}

// 24×24 line icons (stroke = currentColor).
const ICON = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-4 3.4-5.8 6.5-5.8s5.7 1.8 6.5 5.8"/><circle cx="17" cy="7" r="2.8"/><path d="M16.5 12.5c2.6 0 4.5 1.5 5 4.5"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13v8h14v-8"/><path d="M10 21v-5h4v5"/>',
  shield: '<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.5 4.5 4.5 0 0 0 7 18.5z"/>',
  server: '<rect x="3.5" y="3.5" width="17" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="17" height="7" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  cube: '<path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2z"/><path d="M3.5 7.2L12 12l8.5-4.8M12 12v9.5"/>',
  cart: '<path d="M2.5 3.5h3l2.4 11.5h10.6l2-8H6.6"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  heart: '<path d="M12 20.5s-8-4.7-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.9-8 10.6-8 10.6z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 9.5h19M6 15h4"/>',
  truck: '<path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  chart: '<path d="M3.5 20.5h17"/><rect x="5.5" y="12" width="3" height="6"/><rect x="10.5" y="7" width="3" height="11"/><rect x="15.5" y="10" width="3" height="8"/>',
  doc: '<path d="M6 2.5h8l4.5 4.5v14.5H6z"/><path d="M14 2.5V7h4.5M9 12h6M9 15.5h6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M7.5 12.5l3 3 6-6.5"/>',
  warn: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9.5v5M18 9.5v5"/>',
  code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
  test: '<path d="M9 2.5h6M10 2.5v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.3h12.4A1.5 1.5 0 0 0 19.5 19L14 9V2.5"/><path d="M7.5 14.5h9"/>',
  rocket: '<path d="M12 2.5c3.5 2.5 5 6 5 10l-2.5 3.5h-5L7 12.5c0-4 1.5-7.5 5-10z"/><circle cx="12" cy="9" r="1.8"/><path d="M9.5 16l-2 4.5 3-1.5M14.5 16l2 4.5-3-1.5"/>',
  git: '<circle cx="6" cy="5.5" r="2.2"/><circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 7.7v8.6M18 11.2c0 4-5 3.5-10.2 6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2"/>',
  bulb: '<path d="M9 17.5h6M10 21h4M8.5 14.5A6.5 6.5 0 1 1 15.5 14.5c-.8.8-1 1.6-1 3h-5c0-1.4-.2-2.2-1-3z"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5M12 14.5v3"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.7 2.7 2.7 15.3 0 18M12 3c-2.7 2.7-2.7 15.3 0 18"/>',
  ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  flag: '<path d="M5 21.5V3.5M5 4h12l-2.5 4L17 12H5"/>',
  loop: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  wrench: '<path d="M14.5 6.5a4.5 4.5 0 0 0 5.6 5.6l-8.6 8.6a2.1 2.1 0 0 1-3-3l8.6-8.6a4.5 4.5 0 0 1-2.6-2.6z"/>',
  bug: '<rect x="7" y="7.5" width="10" height="13" rx="5"/><path d="M12 7.5v13M7 12H3M21 12h-4M7 16.5l-3 2M17 16.5l3 2M8.5 5l1.5 2.5M15.5 5L14 7.5"/>',
  mobile: '<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M11 18.5h2"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3.5M15 12v2.5"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  tag: '<path d="M3 12.5V4h8.5l9 9-8.5 8.5z"/><circle cx="7.5" cy="8" r="1.5"/>',
};
export const iconSvg = (name, color = "currentColor", size = 18) => (ICON[name]
  ? `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`
  : "");

export function makeDiag(k) {
  setBrand(k.config?.accent, k.config?.accent2);
  const INK = PAL.ink[1], HOT = PAL.brand2[1];
  const lang = k.lang, ar = lang === "ar", t = k.t, esc = k.esc, st = k.state;
  const num = (no) => (ar && /^\d/.test(no) ? `<bdi dir="ltr">${no}</bdi>` : no);
  const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, "");
  const safeId = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
  const pal = (c, i = 0) => PAL[c] ?? PAL[CYCLE[i % CYCLE.length]];
  const isAr = (s) => /[\u0600-\u06FF]/.test(s);

  /** Wraps any diagram markup in a numbered figure (shares numbering with k.figure). */
  function fig(name, inner, { caption = "", size = "full", note = "" } = {}) {
    st.fig += 1; const no = `${st.label}-${st.fig}`; st.figs[name] = no;
    const id = `F-${safeId(name)}`;
    st.figList.push({ no, title: strip(t(caption)), id });
    const nt = note ? `<div class="dg-note">${t(note)}</div>` : "";
    return `<figure class="fig dg ${size}" id="${id}">${inner}${nt}<figcaption><b>${k.labels.figure} ${num(no)}:</b> ${t(caption)}</figcaption></figure>`;
  }

  // ---------- generic graph: positioned nodes + routed edges ----------
  function clipRect(n, px, py) { // point on n's boundary on the ray from n's centre towards (px,py)
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2, dx = px - cx, dy = py - cy;
    if (!dx && !dy) return [cx, cy];
    if (n.shape === "ellipse" || n.shape === "circle" || n.shape === "start" || n.shape === "end") {
      const a = n.w / 2, b = n.h / 2, s = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));
      return [cx + dx * s, cy + dy * s];
    }
    if (n.shape === "diamond") {
      const s = 1 / (Math.abs(dx) / (n.w / 2) + Math.abs(dy) / (n.h / 2));
      return [cx + dx * s, cy + dy * s];
    }
    const sx = dx ? (n.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (n.h / 2) / Math.abs(dy) : Infinity, s = Math.min(sx, sy);
    return [cx + dx * s, cy + dy * s];
  }
  const side = (n, s) => ({ t: [n.x + n.w / 2, n.y], b: [n.x + n.w / 2, n.y + n.h], l: [n.x, n.y + n.h / 2], r: [n.x + n.w, n.y + n.h / 2] }[s]);

  function nodeSvg(n, i) {
    const [fill, stroke] = pal(n.color, i);
    const r = n.r ?? 10, x = n.x, y = n.y, w = n.w, h = n.h;
    const title = n.title ? t(n.title) : "", text = n.text ? t(n.text) : "";
    const dir = isAr(title + text) ? "rtl" : "ltr";
    const fs = n.fs ?? 13;
    const ic = n.icon ? `<span class="dn-ic" style="color:${n.iconColor ?? stroke}">${iconSvg(n.icon, n.iconColor ?? stroke, fs + 7)}</span>` : "";
    const horiz = n.icon && (n.row ?? (w >= 2.6 * h));
    const inner = (pad = 6) => `<foreignObject x="${x}" y="${y}" width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn ${horiz ? "dn-h" : ""} ${n.align === "start" ? "dn-start" : ""}" dir="${dir}" style="padding:${pad}px;font-size:${fs}px;color:${n.ink ?? "#1f2430"}">${ic}<div class="dn-txt">${title ? `<b style="color:${n.titleColor ?? stroke}">${title}</b>` : ""}${text ? `<span>${text}</span>` : ""}</div></div></foreignObject>`;
    switch (n.shape) {
      case "ellipse": return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>${inner(10)}`;
      case "circle": return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>${inner(4)}`;
      case "diamond": return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>${inner(w * 0.18)}`;
      case "start": return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2}" fill="${INK}"/>`;
      case "end": return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2}" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2 - 4}" fill="${INK}"/>`;
      case "bar": return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${INK}"/>`;
      case "cyl": { // data store
        const e = Math.min(9, h / 5);
        return `<path d="M${x},${y + e} a${w / 2},${e} 0 0 1 ${w},0 v${h - 2 * e} a${w / 2},${e} 0 0 1 ${-w},0 z" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/><path d="M${x},${y + e} a${w / 2},${e} 0 0 0 ${w},0" fill="none" stroke="${stroke}" stroke-width="1.6"/><foreignObject x="${x}" y="${y + e * 1.6}" width="${w}" height="${h - e * 2.2}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn" dir="${dir}" style="padding:3px;font-size:${fs}px">${title ? `<b style="color:${stroke}">${title}</b>` : ""}${text ? `<span>${text}</span>` : ""}</div></foreignObject>`;
      }
      case "store": // DFD open-ended data store
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="none"/><path d="M${x + w},${y} H${x} V${y + h} H${x + w}" fill="none" stroke="${stroke}" stroke-width="1.6"/><line x1="${x + 34}" y1="${y}" x2="${x + 34}" y2="${y + h}" stroke="${stroke}" stroke-width="1.2"/><foreignObject x="${x}" y="${y}" width="34" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn" style="font-size:${fs - 1}px;padding:2px"><b style="color:${stroke}">${esc(n.tag ?? "")}</b></div></foreignObject><foreignObject x="${x + 36}" y="${y}" width="${w - 38}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn dn-start" dir="${dir}" style="font-size:${fs}px;padding:2px 4px">${title}</div></foreignObject>`;
      case "actor": {
        const cx = x + w / 2, top = y + 2;
        return `<g stroke="${stroke}" stroke-width="2" fill="none"><circle cx="${cx}" cy="${top + 8}" r="8" fill="${fill}"/><path d="M${cx},${top + 16} v18 M${cx - 14},${top + 23} h28 M${cx},${top + 34} l-11,15 M${cx},${top + 34} l11,15"/></g><foreignObject x="${x - 20}" y="${top + 52}" width="${w + 40}" height="${h - 52}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn" dir="${dir}" style="font-size:${fs}px;padding:0;justify-content:flex-start"><b style="color:${stroke}">${title}</b>${text ? `<span>${text}</span>` : ""}</div></foreignObject>`;
      }
      case "entity": case "class": { // header + compartments
        const head = 24, rows = n.rows ?? [], ops = n.ops ?? [];
        const rh = n.rowH ?? 15;
        const sep = n.shape === "class" && ops.length ? `<line x1="${x}" y1="${y + head + 6 + rows.length * rh}" x2="${x + w}" y2="${y + head + 6 + rows.length * rh}" stroke="${stroke}" stroke-width="1"/>` : "";
        const list = (arr, y0) => arr.map((r, j) => `<text x="${x + 7}" y="${y0 + j * rh}" class="dn-row">${esc(typeof r === "string" ? r : t(r))}</text>`).join("");
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#fff" stroke="${stroke}" stroke-width="1.4"/><path d="M${x},${y + head} V${y + 4} a4,4 0 0 1 4,-4 H${x + w - 4} a4,4 0 0 1 4,4 V${y + head} z" fill="${stroke}"/><text x="${x + w / 2}" y="${y + 16.5}" text-anchor="middle" class="dn-head">${esc(t(n.title))}</text>${list(rows, y + head + 15)}${sep}${list(ops, y + head + 6 + rows.length * rh + 15)}`;
      }
      case "plain": return inner(2);
      case "card": { // napkin card: coloured top strip
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fff" stroke="${stroke}" stroke-width="1.4"/><path d="M${x},${y + 7} V${y + r} a${r},${r} 0 0 1 ${r},${-r} H${x + w - r} a${r},${r} 0 0 1 ${r},${r} V${y + 7} z" fill="${stroke}"/>${`<foreignObject x="${x}" y="${y + 7}" width="${w}" height="${h - 7}"><div xmlns="http://www.w3.org/1999/xhtml" class="dn ${n.align === "start" ? "dn-start" : ""}" dir="${dir}" style="padding:6px;font-size:${fs}px">${ic}${title ? `<b style="color:${stroke}">${title}</b>` : ""}${text ? `<span>${text}</span>` : ""}</div></foreignObject>`}`;
      }
      default: // rounded box
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${n.bold ? 2.4 : 1.6}" ${n.dash ? 'stroke-dasharray="5 4"' : ""}/>${inner()}`;
    }
  }

  let gid = 0;
  /** graph({ w, h, nodes:[{id,x,y,w,h,shape,title,text,color,icon}], edges:[{from,to,label,dash,route,head,tail,fs,ts,via}], mirror, frames:[] }) */
  function graph({ w, h, nodes, edges = [], mirror = false, frames = [], maxH = 232, width = 100, labels = [] }) {
    gid += 1; const g = `g${gid}`;
    const flip = mirror && ar;
    const N = {};
    nodes.forEach((n) => { const m = { ...n }; if (flip) m.x = w - n.x - n.w; N[n.id] = m; });
    const fx = (x) => (flip ? w - x : x);
    const defs = `<defs>
      <marker id="${g}a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4b5563"/></marker>
      <marker id="${g}t" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse"><path d="M0,0 L12,6 L0,12 z" fill="#fff" stroke="#4b5563" stroke-width="1.2"/></marker>
      <marker id="${g}d" viewBox="0 0 14 8" refX="1" refY="4" markerWidth="13" markerHeight="8" orient="auto-start-reverse"><path d="M1,4 L7,1 L13,4 L7,7 z" fill="#4b5563"/></marker>
      <marker id="${g}o" viewBox="0 0 14 8" refX="1" refY="4" markerWidth="13" markerHeight="8" orient="auto-start-reverse"><path d="M1,4 L7,1 L13,4 L7,7 z" fill="#fff" stroke="#4b5563" stroke-width="1.1"/></marker>
      <marker id="${g}v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10" fill="none" stroke="#4b5563" stroke-width="1.4"/></marker>
    </defs>`;
    const fr = frames.map((f) => {
      const x = flip ? w - f.x - f.w : f.x; const [fill, stroke] = pal(f.color ?? "grey");
      return `<rect x="${x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="12" fill="${f.fill ?? fill}" fill-opacity="${f.opacity ?? 0.45}" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="6 5"/><foreignObject x="${x + 8}" y="${f.y + 3}" width="${f.w - 16}" height="20"><div xmlns="http://www.w3.org/1999/xhtml" class="dg-frame" dir="${isAr(t(f.title)) ? "rtl" : "ltr"}" style="color:${stroke};text-align:${flip ? "right" : "left"};white-space:nowrap">${esc(t(f.title))}</div></foreignObject>`;
    }).join("");
    const eSvg = edges.map((e) => {
      const A = N[e.from], B = N[e.to]; if (!A || !B) return `<!-- missing ${e.from}->${e.to} -->`;
      const ca = [A.x + A.w / 2, A.y + A.h / 2], cb = [B.x + B.w / 2, B.y + B.h / 2];
      let pts;
      const via = (e.via ?? []).map(([x, y]) => [fx(x), y]);
      const fs = e.fs && flip ? { l: "r", r: "l" }[e.fs] ?? e.fs : e.fs, ts = e.ts && flip ? { l: "r", r: "l" }[e.ts] ?? e.ts : e.ts;
      if (e.route === "hv" || e.route === "vh" || via.length || fs || ts) {
        let mids = via;
        if (!via.length) mids = e.route === "vh" ? [[ca[0], cb[1]]] : e.route === "hv" ? [[cb[0], ca[1]]] : [];
        const p0 = fs ? side(A, fs) : clipRect(A, ...(mids[0] ?? cb));
        const p1 = ts ? side(B, ts) : clipRect(B, ...(mids.at(-1) ?? ca));
        pts = [p0, ...mids, p1];
      } else {
        pts = [clipRect(A, ...cb), clipRect(B, ...ca)];
      }
      const head = e.head ?? "a", tail = e.tail ?? "";
      const mk = (m) => ({ a: "a", tri: "t", dia: "d", odia: "o", open: "v" }[m]);
      const dpath = e.curve && pts.length === 2
        ? `M${pts[0][0]},${pts[0][1]} C${(pts[0][0] + pts[1][0]) / 2},${pts[0][1]} ${(pts[0][0] + pts[1][0]) / 2},${pts[1][1]} ${pts[1][0]},${pts[1][1]}`
        : `M${pts.map((p) => p.join(",")).join(" L")}`;
      const attrs = `fill="none" stroke="${e.color ?? "#4b5563"}" stroke-width="${e.wd ?? 1.5}" ${e.dash ? 'stroke-dasharray="6 4"' : ""} ${head ? `marker-end="url(#${g}${mk(head)})"` : ""} ${tail ? `marker-start="url(#${g}${mk(tail)})"` : ""}`;
      let lab = "";
      if (e.label) {
        const seg = Math.floor((pts.length - 1) / 2); const a = pts[seg], b = pts[seg + 1];
        let lx = (a[0] + b[0]) / 2 + (flip ? -(e.dx ?? 0) : (e.dx ?? 0)), ly = (a[1] + b[1]) / 2 + (e.dy ?? 0);
        const s = t(e.label);
        lab = `<text x="${lx}" y="${ly + 4}" text-anchor="middle" class="dg-elab" ${isAr(s) ? 'direction="rtl"' : ""}>${esc(s)}</text>`;
      }
      return `<path d="${dpath}" ${attrs}/>${lab}`;
    }).join("");
    const extra = labels.map((l) => { const s = t(l.text); return `<text x="${fx(l.x)}" y="${l.y}" text-anchor="${l.anchor ?? "middle"}" class="dg-elab ${l.cls ?? ""}" ${isAr(s) ? 'direction="rtl"' : ""} ${l.color ? `fill="${l.color}"` : ""}>${esc(s)}</text>`; }).join("");
    const nSvg = Object.values(N).map((n, i) => nodeSvg(n, i)).join("");
    return `<svg class="dg-svg" viewBox="0 0 ${w} ${h}" style="width:${width}%;max-height:${maxH}mm" xmlns="http://www.w3.org/2000/svg">${defs}${fr}${eSvg}${nSvg}${extra}</svg>`;
  }

  // ---------- flows ----------
  /** flow(items:[{title,text,icon,color}], {dir:'h'|'v', perRow, loop, boxH, w}) — process chains (mirrored in Arabic). */
  function flow(items, { perRow = items.length, boxH = 76, w = 800, gap = 34, loop = false, loopLabel = "", arrows = true, fs = 12.5, snake = true } = {}) {
    const rows = Math.ceil(items.length / perRow);
    const bw = (w - gap * (perRow - 1) - 4) / perRow;
    const rowGap = 46;
    const nodes = items.map((it, i) => {
      const r = Math.floor(i / perRow); let c = i % perRow;
      if (snake && r % 2 === 1) c = perRow - 1 - c;
      return { id: `n${i}`, x: 2 + c * (bw + gap), y: 4 + r * (boxH + rowGap), w: bw, h: boxH, shape: it.shape ?? "box", title: it.title, text: it.text, icon: it.icon, color: it.color ?? CYCLE[i % CYCLE.length], fs };
    });
    const edges = arrows ? items.slice(1).map((_, i) => {
      const a = nodes[i], b = nodes[i + 1];
      if (a.y !== b.y) return { from: a.id, to: b.id, fs: "b", ts: "t" };
      return { from: a.id, to: b.id };
    }) : [];
    let h = rows * boxH + (rows - 1) * rowGap + 8;
    if (loop) {
      const last = nodes.at(-1), first = nodes[0];
      const yb = Math.max(...nodes.map((n) => n.y + n.h)) + 22;
      edges.push({ from: last.id, to: first.id, fs: "b", ts: "b", via: [[last.x + last.w / 2, yb], [first.x + first.w / 2, yb]], dash: true, label: loopLabel, dy: 12 });
      h = yb + 26;
    }
    return graph({ w, h, nodes, edges, mirror: true });
  }

  // ---------- cards (HTML grid) ----------
  function cards(items, { cols = 3, compact = false } = {}) {
    return `<div class="dg-cards cols-${cols} ${compact ? "compact" : ""}">${items.map((it, i) => {
      const [fill, stroke] = pal(it.color, i);
      return `<div class="dg-card" style="--f:${fill};--s:${stroke}">${it.icon ? `<div class="dg-ic">${iconSvg(it.icon, stroke, 20)}</div>` : ""}<div class="dg-ct"><b>${t(it.title)}</b>${it.text ? `<div>${t(it.text)}</div>` : ""}</div></div>`;
    }).join("")}</div>`;
  }

  // ---------- mind map ----------
  function mind({ center, icon = "target", branches, w = 800, rowH = 0, bw = 250, fs = 12 }) {
    const L = Math.ceil(branches.length / 2);
    const left = branches.slice(0, L), right = branches.slice(L);
    const hOf = (b) => rowH || (30 + 17 * (b.items?.length ?? 0));
    const colH = (arr) => arr.reduce((s, b) => s + hOf(b) + 14, -14);
    const H = Math.max(colH(left), colH(right), 120) + 8;
    const cw = 150, chh = 70, cx = w / 2 - cw / 2, cy = H / 2 - chh / 2;
    const nodes = [{ id: "c", x: cx, y: cy, w: cw, h: chh, title: center, icon, color: "ink", bold: true, shape: "box", ink: "#fff", titleColor: "#fff", iconColor: "#fff", fs: 14 }];
    const edges = [];
    const place = (arr, xpos, startIdx) => {
      let y = (H - colH(arr)) / 2;
      arr.forEach((b, j) => {
        const id = `b${startIdx + j}`; const hh = hOf(b);
        nodes.push({ id, x: xpos, y, w: bw, h: hh, shape: "card", align: "start", color: b.color ?? CYCLE[(startIdx + j) % CYCLE.length], icon: b.icon, title: b.title,
          text: b.items ? { ar: b.items.map((x) => `• ${t(x)}`).join("<br>"), en: b.items.map((x) => `• ${t(x)}`).join("<br>") } : "", fs });
        edges.push({ from: "c", to: id, curve: true, head: "", color: PAL[b.color ?? CYCLE[(startIdx + j) % CYCLE.length]][1], dash: true, wd: 1.6 });
        y += hh + 14;
      });
    };
    place(left, 2, 0); place(right, w - bw - 2, L);
    return graph({ w, h: H, nodes, edges, mirror: true });
  }

  // ---------- layered stack ----------
  function layers(items, { arrows = true } = {}) {
    return `<div class="dg-layers">${items.map((it, i) => {
      const [fill, stroke] = pal(it.color, i);
      return `${i && arrows ? '<div class="dg-lar">⇅</div>' : ""}<div class="dg-layer" style="--f:${fill};--s:${stroke}">${it.icon ? `<span class="dg-ic">${iconSvg(it.icon, stroke, 20)}</span>` : ""}<b>${t(it.title)}</b><span>${t(it.text ?? "")}</span></div>`;
    }).join("")}</div>`;
  }

  // ---------- Gantt ----------
  /** gantt(tasks:[{id,name,start:Date,end:Date,critical,milestone}], {from,to}) */
  function gantt(tasks, { from, to, labelW = 230, w = 800, rowH = 19, months = true } = {}) {
    const day = 864e5, D0 = +from, D1 = +to, span = (D1 - D0) / day;
    const pw = w - labelW - 8, sx = (d) => labelW + ((+d - D0) / day) * (pw / span);
    const top = 30, H = top + tasks.length * rowH + 8;
    let grid = "";
    if (months) {
      const d = new Date(from); d.setUTCDate(1);
      while (+d <= D1) {
        const x = sx(d);
        if (x >= labelW - 1) grid += `<line x1="${x}" y1="${top - 6}" x2="${x}" y2="${H - 4}" stroke="#d9dee7" stroke-width="1"/><text x="${x + 3}" y="${top - 10}" class="dg-axis">${d.toLocaleString(ar ? "ar-EG-u-nu-latn" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })}</text>`;
        d.setUTCMonth(d.getUTCMonth() + 1);
      }
    }
    const rows = tasks.map((tk, i) => {
      const y = top + i * rowH;
      const band = i % 2 ? `<rect x="0" y="${y}" width="${w}" height="${rowH}" fill="#fafbfd"/>` : "";
      const name = t(tk.name);
      const lab = `<foreignObject x="0" y="${y}" width="${labelW - 6}" height="${rowH}"><div xmlns="http://www.w3.org/1999/xhtml" class="dg-glab" dir="${ar ? "rtl" : "ltr"}"><b>${esc(tk.id)}</b> ${esc(strip(name))}</div></foreignObject>`;
      if (tk.milestone) { const x = sx(tk.start); return `${band}${lab}<polygon points="${x},${y + 3} ${x + 7},${y + rowH / 2} ${x},${y + rowH - 3} ${x - 7},${y + rowH / 2}" fill="${HOT}"/>`; }
      const x0 = sx(tk.start), x1 = sx(+tk.end + day);
      const col = tk.critical ? HOT : PAL.brand[1];
      return `${band}${lab}<rect x="${x0}" y="${y + 4}" width="${Math.max(3, x1 - x0)}" height="${rowH - 8}" rx="3" fill="${col}" fill-opacity="${tk.critical ? 0.9 : 0.75}"/>${tk.after ? `<text x="${x1 + 4}" y="${y + rowH - 6}" class="dg-axis">${esc(tk.after)}</text>` : ""}`;
    }).join("");
    return `<svg class="dg-svg" viewBox="0 0 ${w} ${H}" style="width:100%" xmlns="http://www.w3.org/2000/svg"><line x1="${labelW}" y1="${top - 6}" x2="${labelW}" y2="${H - 4}" stroke="#9aa3b2"/>${rows}${grid}</svg>`;
  }

  // ---------- risk heat map ----------
  function heat(risks, { pLabel, iLabel } = {}) {
    const lv = [1, 2, 3, 4, 5];
    const color = (s) => (s >= 15 ? "#e9a8a8" : s >= 8 ? "#f6d79b" : "#cfe6c9");
    const cells = lv.slice().reverse().map((p) => `<tr><th>${p}</th>${lv.map((i) => `<td style="background:${color(p * i)}">${risks.filter((r) => r.p === p && r.i === i).map((r) => `<span class="hm-chip">${esc(r.id)}</span>`).join(" ")}</td>`).join("")}</tr>`).join("");
    return `<div class="dg-heat"><div class="hm-y">${t(pLabel)}</div><table class="hm">${cells}<tr><th></th>${lv.map((i) => `<th>${i}</th>`).join("")}</tr></table><div class="hm-x">${t(iLabel)}</div></div>`;
  }

  // ---------- sequence ----------
  /** seq({parts:[{id,title}], msgs:[{from,to,text,ret,note}]}) */
  function seq({ parts, msgs, w = 800, colW, step = 30, fs = 11.5 }) {
    const n = parts.length, cw = colW ?? (w - 20) / n;
    const X = {}; parts.forEach((p, i) => { X[p.id] = 10 + cw * i + cw / 2; });
    const top = 50, H = top + msgs.length * step + 30;
    gid += 1; const g = `s${gid}`;
    const heads = parts.map((p) => `<rect x="${X[p.id] - cw / 2 + 6}" y="4" width="${cw - 12}" height="34" rx="7" fill="${pal(p.color ?? "brand")[0]}" stroke="${pal(p.color ?? "brand")[1]}" stroke-width="1.4"/><foreignObject x="${X[p.id] - cw / 2 + 6}" y="4" width="${cw - 12}" height="34"><div xmlns="http://www.w3.org/1999/xhtml" class="dn" style="font-size:${fs + 0.5}px;padding:2px"><b style="color:${pal(p.color ?? "brand")[1]}">${t(p.title)}</b></div></foreignObject><line x1="${X[p.id]}" y1="38" x2="${X[p.id]}" y2="${H - 6}" stroke="#9aa3b2" stroke-dasharray="4 4"/>`).join("");
    const ms = msgs.map((m, i) => {
      const y = top + i * step + 12; const s = t(m.text);
      if (m.from === m.to) {
        const x = X[m.from];
        return `<path d="M${x},${y} h28 v12 h-26" fill="none" stroke="#4b5563" stroke-width="1.3" marker-end="url(#${g}a)"/><text x="${x + 34}" y="${y + 4}" class="dg-elab" text-anchor="start" ${isAr(s) ? 'direction="rtl"' : ""}>${esc(s)}</text>`;
      }
      const x1 = X[m.from], x2 = X[m.to];
      return `<line x1="${x1}" y1="${y}" x2="${x2 + (x2 > x1 ? -2 : 2)}" y2="${y}" stroke="${m.ret ? "#6b7280" : INK}" stroke-width="1.3" ${m.ret ? 'stroke-dasharray="5 4"' : ""} marker-end="url(#${g}${m.ret ? "v" : "a"})"/><text x="${(x1 + x2) / 2}" y="${y - 5}" text-anchor="middle" class="dg-elab sm" ${isAr(s) ? 'direction="rtl"' : ""}>${esc(`${i + 1}. ${s}`)}</text>`;
    }).join("");
    const defs = `<defs><marker id="${g}a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${INK}"/></marker><marker id="${g}v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10" fill="none" stroke="#6b7280" stroke-width="1.5"/></marker></defs>`;
    return `<svg class="dg-svg" viewBox="0 0 ${w} ${H}" style="width:100%" xmlns="http://www.w3.org/2000/svg">${defs}${heads}${ms}</svg>`;
  }

  // ---------- simple line chart ----------
  function line({ series, xLabel, yLabel, w = 800, h = 280, xMax, yMax, xTicks = 5, yTicks = 4, fmtX = (v) => v, fmtY = (v) => v }) {
    const L = 60, R = 20, T = 20, B = 42, pw = w - L - R, ph = h - T - B;
    const sx = (x) => L + (x / xMax) * pw, sy = (y) => T + ph - (y / yMax) * ph;
    let ax = `<line x1="${L}" y1="${T + ph}" x2="${L + pw}" y2="${T + ph}" stroke="#6b7280"/><line x1="${L}" y1="${T}" x2="${L}" y2="${T + ph}" stroke="#6b7280"/>`;
    for (let i = 0; i <= xTicks; i++) { const v = (xMax / xTicks) * i; ax += `<text x="${sx(v)}" y="${T + ph + 15}" text-anchor="middle" class="dg-axis">${fmtX(v)}</text><line x1="${sx(v)}" y1="${T}" x2="${sx(v)}" y2="${T + ph}" stroke="#eef0f3"/>`; }
    for (let i = 0; i <= yTicks; i++) { const v = (yMax / yTicks) * i; ax += `<text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end" class="dg-axis">${fmtY(v)}</text><line x1="${L}" y1="${sy(v)}" x2="${L + pw}" y2="${sy(v)}" stroke="#eef0f3"/>`; }
    const xl = t(xLabel), yl = t(yLabel);
    ax += `<text x="${L + pw / 2}" y="${h - 6}" text-anchor="middle" class="dg-elab" ${isAr(xl) ? 'direction="rtl"' : ""}>${esc(xl)}</text><text x="14" y="${T + ph / 2}" text-anchor="middle" transform="rotate(-90 14 ${T + ph / 2})" class="dg-elab" ${isAr(yl) ? 'direction="rtl"' : ""}>${esc(yl)}</text>`;
    const ss = series.map((s, i) => {
      const [, stroke] = pal(s.color, i);
      const d = s.points.map(([x, y], j) => `${j ? "L" : "M"}${sx(x)},${sy(y)}`).join(" ");
      const lab = t(s.label); const lp = s.points.at(-1);
      return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2.2" ${s.dash ? 'stroke-dasharray="6 4"' : ""}/>${s.dots ? s.points.map(([x, y]) => `<circle cx="${sx(x)}" cy="${sy(y)}" r="3" fill="${stroke}"/>`).join("") : ""}<text x="${sx(lp[0]) - 4}" y="${sy(lp[1]) - 8}" text-anchor="end" class="dg-elab" fill="${stroke}" ${isAr(lab) ? 'direction="rtl"' : ""}>${esc(lab)}</text>`;
    }).join("");
    return `<div dir="ltr"><svg class="dg-svg" viewBox="0 0 ${w} ${h}" style="width:100%" xmlns="http://www.w3.org/2000/svg">${ax}${ss}</svg></div>`;
  }

  /** A formula box: big centred formula with an optional "where" line. */
  const formula = (f, where = "") => `<div class="dg-formula"><div class="fx" dir="ltr">${f}</div>${where ? `<div class="fw">${t(where)}</div>` : ""}</div>`;
  /** Key–value result tiles. */
  const tiles = (items) => `<div class="dg-tiles">${items.map((it, i) => { const [fill, stroke] = pal(it.color, i); return `<div class="tile" style="--f:${fill};--s:${stroke}"><div class="tv" dir="ltr">${it.value}</div><div class="tl">${t(it.label)}</div></div>`; }).join("")}</div>`;

  return { fig, graph, flow, cards, mind, layers, gantt, heat, seq, line, formula, tiles, icon: iconSvg, PAL };
}
