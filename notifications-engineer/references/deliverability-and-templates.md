# Deliverability, bounces, unsubscribe and email templates (Arabic included)

Read this when setting up a sending domain, in Fix mode for "emails go to spam", when adding bounce/complaint webhooks or marketing email, and before writing or reviewing an email template. Mailbox-provider rules were checked in December 2026 against Google's sender guidelines; **check the current Google and Yahoo sender pages** before quoting numbers, and for Microsoft/Outlook check its current sender requirements (similar direction: authentication and unsubscribe for bulk mail).

---

## 1. Sending domains

- Use **subdomains of a domain you own**: `mail.example.com` (transactional), `news.example.com` (marketing). A reputation problem on marketing then doesn't sink password resets.
- **Never send from `@gmail.com`, `@yahoo.com`, `@hotmail.com`, `@outlook.com`** or any free mailbox through a provider: those domains publish DMARC policies, your provider can't sign for them, and the mail is rejected or spam-foldered. Personal-mailbox SMTP (Nodemailer with `service: 'gmail'`) also has low daily limits and can lock the account.
- The visible From domain should align with the DKIM signing domain (DMARC alignment).

## 2. DNS records to give the user

The provider dashboard shows the exact values after you add the domain. Typical set:

| Record | Where | Purpose | Example shape (values come from the provider) |
|---|---|---|---|
| SPF (TXT) | the sending (sub)domain or the provider's bounce subdomain | Which servers may send | `v=spf1 include:<provider> ~all` (one SPF record per name; merge includes) |
| DKIM (TXT or CNAME) | `<selector>._domainkey.mail.example.com` | Signature proving the mail is yours | Provided key or CNAMEs |
| DMARC (TXT) | `_dmarc.example.com` | Policy + reports | Start: `v=DMARC1; p=none; rua=mailto:dmarc@example.com` |
| MX / return-path (if the provider asks) | provider-specified subdomain | Bounce handling | Provided |

- **DMARC path:** `p=none` with reports for 2–4 weeks → read the reports (a free DMARC report viewer helps) → `p=quarantine` → `p=reject` once every legitimate sender passes.
- **You can't verify DNS from the code.** Tell the user which records to add and where (`devops-engineer` owns where DNS is hosted); the provider dashboard showing "verified" plus a test to Gmail ("Show original": SPF, DKIM, DMARC = PASS) is the proof.
- Google Postmaster Tools (for the domain) shows spam rate and reputation at volume.

## 3. Gmail and Yahoo bulk-sender rules (verify current wording)

From Google's sender guidelines (checked Dec 2026):
- All senders: SPF or DKIM, valid forward and reverse DNS for sending IPs, TLS, keep spam rate low.
- **Bulk senders (Google: more than 5,000 messages a day to Gmail accounts):** SPF **and** DKIM, DMARC with at least `p=none`, From aligned with SPF or DKIM, and **one-click unsubscribe for marketing/subscribed messages** (transactional mail is excluded).
- **Spam rate:** keep user-reported spam under 0.1% and never let it reach 0.3%.
- Unsubscribe requests should be honoured within 2 days.
- Yahoo announced similar requirements: check its current sender page.

Even below the bulk threshold, follow them: they are the cheapest insurance.

## 4. One-click unsubscribe (marketing only)

```ts
headers: {
  'List-Unsubscribe': `<https://example.com/api/unsubscribe?t=${signedToken}>, <mailto:unsubscribe@example.com?subject=unsubscribe>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
}
```

- The HTTPS endpoint accepts a **POST** with no login and unsubscribes immediately (RFC 8058). The token is signed and identifies recipient + category; it can't be used to read anything.
- A GET to the same link shows a confirmation page with a button (mail scanners prefetch GETs).
- Also a visible "Unsubscribe / إلغاء الاشتراك" link in the footer, and a preferences page per category at Lifecycle level and up.
- Transactional mail (receipts, resets, OTP) doesn't need these headers and must not carry marketing content.
- **Double opt-in for public signup forms.** Bots fill newsletter and "email me" forms with thousands of real people's addresses ("subscription bombing"). Those people mark you as spam, the complaint rate climbs toward Gmail's 0.3%, and receipts and OTPs land in spam too. A new address gets one confirmation email and joins the marketing list only after the click; store the click (time, IP, form) as the consent record and delete unconfirmed entries after a few days. Every public form that triggers an email gets per-IP and per-address limits, plus a bot check once abuse appears.

## 5. Bounces, complaints, suppression

```sql
create table suppressions (
  channel text not null,               -- email | sms | whatsapp
  address text not null,               -- email lowercased, phone in E.164
  scope text not null default 'all',   -- all | marketing (a STOP reply blocks marketing; codes the user asks for still go)
  reason text not null,                -- hard_bounce | complaint | unsubscribed_all | stop_keyword | blocked | manual
  created_at timestamptz not null default now(),
  primary key (channel, address)
);
-- before a send: skip when a row matches (channel, address) and scope = 'all', or scope = 'marketing' and the message is marketing
-- adding a row only widens it (a STOP, then a hard bounce → 'all'; never back to 'marketing'); a re-subscribe deletes the row
insert into suppressions (channel, address, scope, reason) values ($1, $2, $3, $4)
on conflict (channel, address) do update
  set scope = case when suppressions.scope = 'all' or excluded.scope = 'all' then 'all' else 'marketing' end,
      reason = case when suppressions.scope = 'all' and excluded.scope <> 'all' then suppressions.reason else excluded.reason end;
```

Tested on Postgres 16: a STOP then a block gives `all`/`blocked`, a later STOP keeps it.

- Subscribe to the provider's bounce and complaint events (Resend webhooks, SendGrid Event Webhook, Postmark bounce webhooks, SES notifications via SNS, Mailgun webhooks).
- **Verify the signature first** using the provider's documented method (Resend signs with Svix headers; SendGrid has a signed Event Webhook option; SES/SNS messages carry a signature to validate; for the others, check current docs). Read the **raw body** for verification.
- Hard bounce or complaint → insert into `suppressions` (channel `email`); SMS/WhatsApp opt-outs land in the same table ([otp-sms-whatsapp.md](otp-sms-whatsapp.md) §4); `sendMessage` checks it before every send. Soft bounces: let the provider retry; suppress after repeated failures.
- Many providers also keep their own suppression list: keep yours anyway (switching providers, multiple streams).
- If a transactional address is suppressed, show the user an in-app banner to fix their email.

## 6. Spam folder checklist (Fix mode)

1. From address: own subdomain? (not a free mailbox)
2. SPF, DKIM, DMARC pass in "Show original"?
3. Marketing mixed into receipts? Separate them.
4. HTML-only? Add a text part. Huge images, one big image, URL shorteners, link domains different from the From domain?
5. Sent to bought/old lists, high bounce or complaint rate? Clean the list, add consent.
6. New domain sending volume on day one? Warm up: start with the most engaged recipients and grow over weeks.
7. Check reputation in Google Postmaster Tools (at volume) and the provider's deliverability insights.

## 7. Templates

**Rules:** text part always · **click and open tracking off** for OTP, reset, magic-link and receipt mail (tracking rewrites each link through the provider's domain, so the token sits in a third party's logs, the link domain no longer matches the sender, and link scanners can use up the token; turn it off per stream or per send as the provider allows, check its docs; if marketing needs tracking, use a tracking subdomain of the user's own domain) · escape user fields · inline CSS + tables · max width ~600px · images with `alt` and absolute HTTPS URLs · links to the production domain from env (`NEXT_PUBLIC_SITE_URL` or `APP_URL`), never `localhost` · no secrets in links except a purpose-bound token (reset/magic link) that is single-use, short-lived (15–60 min) and stored hashed.

**React Email** escapes props in JSX and can render both HTML and plain text (check current docs for the `render` options). With string templates, escape:

```ts
export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
```

**Arabic RTL skeleton (string version):**

```html
<!doctype html>
<html dir="rtl" lang="ar">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f5f5f5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl">
    <tr><td align="center">
      <table role="presentation" width="600" style="max-width:600px;background:#fff;font-family:Tahoma,Arial,sans-serif;text-align:right;">
        <tr><td style="padding:24px;font-size:16px;line-height:1.7;">
          أهلاً ${escapeHtml(name)}،<br>
          تم تأكيد طلبك رقم <span dir="ltr">#${orderId}</span>.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
```

- Put `dir="rtl"` on `<html>` **and** on the content tables (some clients drop the `<html>` attribute), `text-align:right`.
- Wrap order numbers, phone numbers, emails, prices with currency codes and English product names in `<span dir="ltr">` so they don't flip.
- Font stack with Arabic glyphs (Tahoma, Arial; web fonts don't load in many clients, Outlook desktop ignores them).
- Bilingual users: send in the user's saved language, not both stacked.
- Test in Gmail web + Android/iOS app and Outlook (desktop + web) before launch; a provider preview or a testing tool helps (check current options).

## 8. Web push (browser)

- VAPID keys: the **public** key can be in client code; the **private** key is server-only.
- Ask for permission after a user action that explains the benefit, not on page load (wording is `ux-designer`'s).
- Store subscriptions per user + device; delete them when the push service returns 404/410 (gone).
- iOS Safari supports web push only for web apps added to the Home Screen: check current support. Native app push is `mobile-engineer`'s.
