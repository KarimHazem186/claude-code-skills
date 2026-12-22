// Signs a screenshot browser in. Credentials come from environment variables only, never from a file:
//   DOCS_USER / DOCS_PASS                          (default role)
//   DOCS_USER_ADMIN / DOCS_PASS_ADMIN              (role "admin"; role "sales-rep" → DOCS_USER_SALES_REP)
// It finds the fields by their visible labels (Arabic or English), then by input type and name. If this app's sign-in
// page is unusual, adapt findLoginFields() or sign in through the app's API (ctx.request.post(...)) instead.
// A one-time code (OTP/2FA) can't be scripted: run  node shot.mjs --save-login <role>  and sign in by hand once.
import config from "../doc.config.mjs";

const USER = /البريد|الإيميل|اسم المستخدم|المستخدم|رقم الهاتف|رقم الموبايل|رقم الجوال|الهاتف|الجوال|e-?mail|user\s*name|username|login|phone|mobile/i;
const SUBMIT = /^\s*(تسجيل الدخول|تسجيل دخول|الدخول|دخول|متابعة|log\s*in|sign\s*in|continue|submit)\s*$/i;
const OTP = /رمز التحقق|الرمز|كود التحقق|one-?time|verification code|otp|2fa|authenticator/i;

async function firstVisible(...locators) {
  for (const l of locators) {
    const n = await l.count().catch(() => 0);
    for (let i = 0; i < n; i++) if (await l.nth(i).isVisible().catch(() => false)) return l.nth(i);
  }
  return null;
}

/** The user, password and submit elements of the sign-in form (also used to mark them in a screenshot). */
export async function findLoginFields(page) {
  const pass = page.locator("input[type=password]").first();
  await pass.waitFor({ state: "visible", timeout: 15000 }).catch(() => {
    throw new Error(`No password field on ${page.url()}. Set loginPath in doc.config.mjs, or adapt shoot/login.mjs.`);
  });
  const form = page.locator("form").filter({ has: pass }).first();
  const scope = (await form.count()) ? form : page;
  const user = await firstVisible(
    scope.getByLabel(USER), scope.getByPlaceholder(USER),
    scope.locator("input[type=email], input[type=tel], input[autocomplete=username], input[name*=email i], input[name*=user i], input[name*=login i], input[name*=phone i]"),
    scope.locator("input:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])"),
  );
  const submit = await firstVisible(scope.getByRole("button", { name: SUBMIT }), scope.locator("button[type=submit], input[type=submit]"));
  return { user, pass, submit };
}

export default async function login(ctx, role = "default") {
  const sfx = role === "default" ? "" : `_${String(role).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
  const user = process.env[`DOCS_USER${sfx}`], pass = process.env[`DOCS_PASS${sfx}`];
  if (!user || !pass) throw new Error(`Set DOCS_USER${sfx} and DOCS_PASS${sfx} (a demo or test account) before taking screenshots, or run: node shot.mjs --save-login ${role}`);
  const loginPath = config.loginPath ?? "/login";
  const p = await ctx.newPage();
  await p.goto(loginPath, { waitUntil: "domcontentloaded" });
  const f = await findLoginFields(p);
  if (!f.user) throw new Error(`Found the password field but no user name / email field on ${p.url()}. Adapt shoot/login.mjs.`);
  await f.user.fill(user);
  await f.pass.fill(pass);
  if (f.submit) await f.submit.click(); else await f.pass.press("Enter");

  // Signed in = the URL leaves the sign-in page, or the password field disappears (sign-in dialogs).
  const ok = await Promise.race([
    p.waitForURL((u) => !u.pathname.startsWith(loginPath), { timeout: 20000 }).then(() => true),
    p.locator("input[type=password]").first().waitFor({ state: "detached", timeout: 20000 }).then(() => true),
  ]).catch(() => false);
  if (!ok || (await p.getByLabel(OTP).count()) || (await p.locator("input[autocomplete=one-time-code]").count())) {
    const otp = (await p.getByLabel(OTP).count()) || (await p.locator("input[autocomplete=one-time-code]").count());
    const shown = (await p.locator("[role=alert], [aria-live=assertive], [aria-live=polite], .error, .text-red-500, .text-destructive").allInnerTexts().catch(() => []))
      .map((s) => s.trim()).filter(Boolean).join(" | ").slice(0, 200);
    await p.close();
    throw new Error(otp
      ? `Role "${role}": the app asks for a one-time code. Run: node shot.mjs --save-login ${role}  and sign in by hand once.`
      : `Sign-in failed for role "${role}": still on the sign-in page${shown ? ` (message: ${shown})` : ""}. Check DOCS_USER${sfx} / DOCS_PASS${sfx}.`);
  }
  await p.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await p.close();
}
