# OTP codes, SMS (and SMS pumping), WhatsApp

Read this before building or reviewing a "send code" / phone login / verification flow, any SMS or WhatsApp sending, and in Fix mode for "SMS bill exploded", "OTP not arriving" or "WhatsApp template rejected". SMS prices, Egyptian sender-ID rules and WhatsApp pricing change often: **check current pricing and rules with the provider and Meta** before quoting anything. Checked December 2026.

Lane: login/auth logic and session security belong to `security-engineer`. This file covers how the code is generated, delivered, limited and kept out of logs.

---

## 1. OTP design

| Setting | Default | Why |
|---|---|---|
| Code | 6 digits from `crypto.randomInt(100000, 1000000)` | `Math.random` is predictable |
| Storage | HMAC-SHA256 with a server-only secret (`OTP_HMAC_SECRET`) over `phone:code`, with `expires_at`, `attempts`, `consumed_at`. A plain SHA-256 of a 6-digit code is reversed in under a second | A DB leak doesn't hand out working codes |
| Expiry | 5–10 minutes | Short window to guess or reuse |
| Attempts | ≈5 wrong tries, then the code is dead | Stops guessing 1,000,000 combinations |
| Resend cooldown | ≈60 s, growing after each resend | Stops "resend" spam |
| Caps | per number strict (e.g. 3–5/hour, 10/day), per IP **loose** (e.g. 30–50/hour) with an alert when one IP sends to many different numbers, **global daily cap** with an alert | Many Egyptian mobile users share one IP (carrier NAT), so a tight per-IP limit blocks real customers; the per-number and global caps do the real work (`security-engineer`, client IP rule) |
| Countries | allow-list of countries you serve (e.g. Egyptian mobiles `^\+20(10|11|12|15)\d{8}$`) | Blocks premium/international ranges used in toll fraud |
| Logs | `otp_sent` with user id or masked number (`+2010•••••678`, `privacy-legal`'s `maskPhone()`) | The code in logs = account takeover for anyone with log access |
| Response | Same reply whether or not the number/email exists | Avoids revealing who has an account |

```ts
// shape: route that sends a code
const phone = normalizeE164(body.phone);                    // +2010xxxxxxxx
if (!ALLOWED.test(phone)) return json({ error: 'unsupported_number' }, 400);
await limitOrThrow([`otp:phone:${phone}`, 3, '1h'], [`otp:ip:${ip}`, 40, '1h'], ['otp:global', DAILY_CAP, '1d']);
await cooldownOrThrow(`otp:cooldown:${phone}`, 60);
const code = crypto.randomInt(100000, 1000000).toString();
await db.otp.create({ data: { phone, codeHash: hmacSha256(process.env.OTP_HMAC_SECRET, `${phone}:${code}`), expiresAt: inMinutes(5) } });
// last line = autofill line (see below); APP_HOST is the site's exact host, e.g. 'example.com'
try { await sendSms(phone, `كود التفعيل: ${code}\n\n@${APP_HOST} #${code}`); } catch { return json({ error: 'send_failed' }, 502); }
console.info('otp_sent', { phone: maskPhone(phone) });   // privacy-legal's helper: +2010•••••678
// and alert when one IP asks codes for many different numbers in an hour (pumping from one source)
```

**SMS autofill line (WebOTP).** Ending the SMS with `@example.com #482913` lets Android Chrome fill the code into the web page (the page side is `ux-designer`'s, forms-inputs.md §3c), and recent iPhones use the same domain-bound format to offer the code only on that domain (check current Safari docs). Rules: it is the **last line**; `@` + the exact host the user has open (no `https://`, no port, no path; `www.example.com` and `example.com` differ, and staging needs its own host); one space; `#` + the code. For a page inside a cross-origin iframe, the line is `@top-host #code @iframe-host`. The same SMS also works with the Android SMS User Consent API in the app (`mobile-engineer`); the SMS Retriever API instead needs an app hash in the message (check its current format). The extra line adds about 20 characters, which matters for Arabic SMS (§3: about 70 per segment), so keep the first line short.

- **Supabase Auth phone OTP:** the SMS text is Supabase's SMS message template, so the route above isn't yours to edit. In the Supabase dashboard (the user's step), add the last line `@example.com #` followed by the template's code placeholder (check the current docs for its name).
- **Provider verification APIs** (e.g. Twilio Verify) write the message themselves: check whether they support the WebOTP line or an Android app hash before relying on autofill.

Verify: look up the latest unconsumed, unexpired code for the number, increment attempts, compare hashes with `timingSafeEqual`, set `consumed_at` on success.

**Supabase Auth phone/email OTP:** use its built-in OTP with your SMS provider and custom SMTP configured, and set its rate limits in the dashboard/config (check current Supabase docs) instead of building a parallel system. Add a CAPTCHA (Supabase supports one; check current options) only when abuse appears, because it costs conversion.

**Provider verification APIs** (e.g. Twilio Verify, and similar from other providers) handle code generation, expiry, channel fallback and some fraud protection for you, at a per-verification price: compare with the user's numbers, check current pricing.

## 2. SMS pumping (toll fraud): the "bill exploded" playbook

What happens: bots hit the "send code" endpoint with numbers in ranges the attacker profits from; every SMS is billed to you.

1. **Stop the bleeding:** propose disabling the endpoint or a low global daily cap and apply it as soon as the user says yes (it can block all logins); in the provider dashboard (the user's step) turn on geo permissions (only countries you serve) and its fraud/pumping protection if it has one (names differ: check the provider's docs). Rotate the key if it could have leaked.
2. **Find the pattern:** provider usage by destination country and number prefix, your logs by IP and time.
3. **Fix:** country allow-list, per-number/IP/global caps, cooldown, hashed codes, no codes in logs, CAPTCHA on the form if attacks continue, email or WhatsApp as the default channel where SMS is expensive.
4. **Watch:** a spend alert in the provider, and an alert when the global cap is hit.
5. Ask the provider's support about the fraudulent traffic (user's step); don't promise a refund.

## 3. SMS in Egypt

- **Sender ID:** alphanumeric sender IDs for Egypt need registration (sources point to NTRA rules applied through operators/aggregators; requirements and lead times differ by operator and provider). **Check the current process with your provider** before launch; plan for weeks, not hours.
- **Local aggregators** (e.g. Cequens, and others) and global providers (Twilio, Infobip, Vonage, Sinch) both serve Egypt: compare delivery on all operators, sender ID support, OTP routes and price per SMS. Don't name a "cheapest" provider without checking current pricing.
- **Arabic SMS** is encoded as UCS-2: about 70 characters per segment instead of 160, so long Arabic messages cost several segments. Keep OTP texts short: `كود التفعيل: 482913`.
- Numbers in E.164: `+20` then the mobile number without the leading 0.

## 4. WhatsApp Business Platform

- **Access:** WhatsApp Cloud API (Meta) directly, or through a Business Solution Provider. Needs a Meta Business account, a phone number not used in the WhatsApp app, and business verification for higher limits (check current requirements).
- **24-hour customer service window:** after the user messages you, free-form replies are allowed for 24 hours. **Outside it, only approved message templates** can be sent.
- **Templates** have a category: **marketing, utility, authentication**. Meta reviews them; a template whose content doesn't match its category (an offer inside a "utility" template) is rejected or re-categorized. Provide sample values for variables, avoid misleading or threatening wording. Authentication templates have a fixed format for codes (check current docs).
- **Pricing:** since July 2025 Meta charges **per delivered template message, by category and recipient country**; some messages inside the service window are free, and Meta announced further changes in 2026. **Never quote prices or free rules from memory: check Meta's current pricing page** and give the formula.
- **Opt-in is required** before business-initiated messages, and users can block/report. Low quality ratings and many blocks lower your messaging limits or get the number restricted. Sending daily marketing to a collected list is the fastest way to lose the number.
- **Pushback pattern** ("send WhatsApp to all 20k numbers every day"): explain opt-in, template approval, per-message cost (formula × 20,000 × 30, "check current pricing"), and the ban risk; offer: an opt-in checkbox/keyword flow, transactional (utility) messages to existing customers first, marketing only to opted-in people, at a sane frequency (weekly, not daily), with an easy opt-out ("ابعت STOP").

**Inbound webhook: verify it, read the replies, track what really arrived.** One route receives the customer's replies and the status of every message you sent. Anyone can POST to it, so it checks Meta's signature first:

```ts
// app/api/webhooks/whatsapp/route.ts (shape)
import crypto from 'node:crypto';
export async function GET(req: Request) {               // one-time subscription check from Meta
  const u = new URL(req.url);
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.WA_VERIFY_TOKEN)
    return new Response(u.searchParams.get('hub.challenge'));
  return new Response('forbidden', { status: 403 });
}
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());     // the raw body, before any JSON parsing
  const expected = Buffer.from('sha256=' + crypto.createHmac('sha256', process.env.WA_APP_SECRET!).update(raw).digest('hex'));
  const got = Buffer.from(req.headers.get('x-hub-signature-256') ?? '');
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return new Response('bad signature', { status: 401 });
  const body = JSON.parse(raw.toString('utf8'));
  for (const entry of body.entry ?? []) for (const ch of entry.changes ?? []) {
    for (const m of ch.value?.messages ?? []) if (isStop(m.text?.body)) await suppress('whatsapp', '+' + m.from, 'marketing', 'stop_keyword');
    for (const s of ch.value?.statuses ?? [])   // sent | delivered | read | failed; failed → 'undelivered' (sending-pipeline.md §3)
      await recordStatus(s.id, s.status === 'failed' ? 'undelivered' : s.status, s.errors?.[0]?.code);
  }
  return new Response('ok');                            // answer fast; slow work goes to a job
}
const isStop = (t = '') => /^(stop|unsubscribe|إلغاء|الغاء|وقف|الغي|إلغي)$/i.test(t.trim());
```

Run with Node 24: a correctly signed body passes and records the STOP and the status; a changed body, a missing header and a wrong signature get 401; the GET check echoes the challenge only with the right token.

- **STOP and إلغاء stop marketing at once** for that number (`suppressions`, channel `whatsapp` or `sms`, scope `marketing`; table in [deliverability-and-templates.md](deliverability-and-templates.md) §5). SMS replies come through the SMS provider's inbound webhook, verified with that provider's signature (check its docs); some providers also handle STOP themselves, keep your own row anyway. If the policy says "reply STOP", something must read the replies.
- **A 200 from the send API means "accepted", not "delivered".** The status webhook can still report `failed` (a template paused for low quality, a per-user marketing limit, a number not on WhatsApp). Store the provider message id at send time, update the row from the status webhook ([sending-pipeline.md](sending-pipeline.md) §3; a status that arrives before the id is stored is kept and applied afterwards, not dropped), and for transactional messages (order update, code) fall back to the next channel when it fails. Alert when a template is paused or its failure rate jumps. Error codes and their meaning: check Meta's current docs.

## 5. Choosing the OTP channel

| Channel | Good for | Watch out |
|---|---|---|
| Email code / magic link | Cheapest, most apps | Spam folder; scanners prefetching links (use a confirm button); for a mobile app, link to an https universal/app link, since some mail apps don't open custom schemes |
| WhatsApp authentication template | Egypt (very common app), cheaper than SMS in many countries | Needs WhatsApp on the phone; templates and pricing rules: check current |
| SMS | Users without email/WhatsApp, phone ownership proof | Cost per message, pumping fraud, sender ID registration |
| Authenticator app / passkeys | Higher security (2FA) | `security-engineer` decides auth design |

Fallback order at Lifecycle level: WhatsApp → SMS, or email → SMS, never all at once for the same code.
