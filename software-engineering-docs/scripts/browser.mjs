// Finds a Chromium to drive: CHROME_PATH, then installed Google Chrome, then Microsoft Edge,
// then Playwright's own Chromium (npx playwright-core install chromium, run in this folder).
export async function launch(options = {}) {
  let pw;
  try { pw = await import("playwright-core"); } catch {
    try { pw = await import("playwright"); } catch {
      throw new Error("playwright-core is not installed here. Run: npm install   (in the manual folder)");
    }
  }
  const { chromium } = pw;
  const tries = [];
  if (process.env.CHROME_PATH) tries.push({ executablePath: process.env.CHROME_PATH });
  tries.push({ channel: "chrome" }, { channel: "msedge" }, {});
  const errors = [];
  for (const o of tries) {
    try {
      const b = await chromium.launch({ headless: true, ...o, ...options });
      // Running headers and footers are CSS page margin boxes, printed by Chromium 131 and later only.
      const major = Number(/^(\d+)/.exec(b.version())?.[1] ?? 0);
      if (major && major < 131 && !launch.warned) { launch.warned = true; console.warn(`! ${b.version()} is older than Chromium 131: page headers and footers will be missing. Update Chrome/Edge or set CHROME_PATH.`); }
      return b;
    } catch (e) { errors.push(`${o.executablePath ?? o.channel ?? "playwright chromium"}: ${String(e.message).split("\n")[0]}`); }
  }
  throw new Error(`No browser found. Install Google Chrome or Microsoft Edge, set CHROME_PATH to a Chromium-based browser, or run in this folder: npx playwright-core install chromium\n  ${errors.join("\n  ")}`);
}
