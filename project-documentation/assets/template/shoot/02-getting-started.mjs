// Screenshots for chapter 2. Run: node shoot/02-getting-started.mjs  (the app must be running at config.appUrl)
import { start, open, shot } from "../shot.mjs";
import { findLoginFields } from "./login.mjs";
import config from "../doc.config.mjs";

// The sign-in screen: no login needed, fields left empty.
const { browser, page } = await start({ login: false });
await open(page, config.loginPath ?? "/login");
const f = await findLoginFields(page);
await shot(page, "login", {
  area: page.locator("form").filter({ has: f.pass }).first().locator(".."), margin: 16,   // the card around the form, with its heading
  marks: [{ at: f.user, n: 1 }, { at: f.pass, n: 2 }, { at: f.submit, n: 3 }],
});
await browser.close();
