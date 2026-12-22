# Account deletion, data export, retention jobs, consent records, PII in logs, the breach note, a business customer leaving a SaaS, employees of a business customer, and data requests from authorities

Read this before building or reviewing account deletion or data export (guest customers included), answering "a customer asked us to delete her data", writing retention/cleanup jobs, adding marketing consent or consent records, sending server-side ad events (Meta Conversions API, TikTok Events API), cleaning personal data out of logs, analytics or AI prompts, when writing the breach response note, for clinic records, children's data and live location, before copying production data to a laptop, dev or staging, and when an employee of a business customer asks the platform to delete or export their data, when the police, prosecution, a court or the tax authority asks for data, and when a business customer leaves a multi-tenant SaaS (export, grace period, deletion, what the platform keeps, the sub-processor list). Deadlines and duties come from `laws-and-duties.md`; don't invent them here.

---

## 1. Account deletion that really deletes

**Where the button lives:** Settings → Account → «حذف الحساب» inside the app, plus a public web page (needed for Google Play) that starts the same flow after login or identity check. Mobile UI belongs to `mobile-engineer`; web looks to `ux-designer`.

**Identity check first:** the person is logged in and re-confirms (password, OTP or magic link sent to the account email/phone). For a request by email/WhatsApp from someone not logged in, reply asking them to use the in-app button or confirm from the account's own email/phone; never delete because a stranger asked.

**Guest customers (ordered without an account):** there is no login to check, so give them a public «اطلب بياناتك / امسح بياناتك» form (linked from the privacy policy). It sends a one-time code to the phone or email on the order(s) and, once the code is confirmed, acts **only on orders with that contact**: export them, or anonymize them with the same table as accounts (issued invoices kept unchanged), remove the contact from the email provider and analytics, and strip it from abandoned carts. Log it in `deletion_requests` like any other request. A request over WhatsApp gets a link to this form, not a deletion on the word of whoever is chatting. Code limits and sending belong to `notifications-engineer`.

**What to do with each kind of data:**

| Data | Action | Why |
|---|---|---|
| Profile (name, phone, birth date, avatar URL), addresses, saved preferences | **Delete** | No reason to keep |
| Auth user (`auth.users` / users table), sessions, refresh tokens, push tokens | **Delete** (Supabase: `auth.admin.deleteUser(id)` on the server with the service role) | Account ends |
| Uploaded files (avatar, documents) in Storage/Cloudinary/S3 | **Delete the objects**, not only the DB row | Files survive otherwise |
| Orders, delivery addresses, contact fields not printed on an issued invoice | **Anonymize now**: set `user_id` null (or to a "deleted user" placeholder), replace name/phone/address with «محذوف» / `deleted`, keep totals, dates, items, order number | The order is still needed for accounting and returns; the person isn't |
| **Issued invoices, credit notes, append-only payment rows and posted accounting documents** (`store-engineer`'s invoices and `order_payments`, `erp-engineer`'s posted documents and ledgers; an ordinary, editable payments table with a payer name/email that no issued invoice shows is anonymized like orders) | **Keep unchanged** for the legal retention period, buyer snapshot included (a tax invoice must keep the data it was issued with, e.g. a B2B tax number). They are append-only on purpose: **never disable or bypass their triggers to anonymize them.** When the period ends, the retention job deletes or anonymizes them through its own role | Legal obligation (tax and accounting); the period comes from the accountant, don't invent the number |
| Customer who still owes money: open balance, installments or cheques in the back office (`erp-engineer`) | Delete the login, marketing data and anything not needed for the debt; **keep the party record and its documents** (and the contact details needed to collect) until it is settled and the legal period ends; the customer is told what is kept and why | Legal claim / contract; **what may be kept and for how long is the lawyer's call**, ask before deciding |
| Reviews, posts, messages to other users | Delete, or keep as "deleted user" when removing them would break others' threads (say which in the policy) | Product decision: ask |
| Support tickets | Delete or anonymize after the retention period | |
| Email provider contacts/audiences (Resend, Mailchimp, Brevo) | **Remove the contact** (keep a hashed suppression entry if they unsubscribed, so you never email them again) | Processor holds a copy |
| Analytics person (PostHog, Mixpanel) | **Delete the person** via the provider's API or dashboard; stop sending events with their id | Processor holds a copy |
| Error tracking (Sentry), CRM, search index (Algolia/Meilisearch), AI vector store | Delete records for that user id | Copies |
| Payment provider (Paymob, Stripe) | Usually keep: the provider is bound by its own legal retention; delete the customer object only if the provider allows and nothing is owed | |
| Backups | **Not edited.** They expire on their schedule (e.g. 7 days on the server + 30 days off-site, as `devops-engineer` sets it); if a backup is restored, re-run deletions from the deletion log | Say this in the policy |

**How to build it (server-side, one job):**
1. `POST /api/account/delete` (or a server action): authenticated user only, deletes **their own** id (never an id from the body), re-auth checked.
2. In one transaction: anonymize orders (never issued invoices or posted documents: they stay as issued), delete profile/addresses/etc. Then outside the transaction: delete storage objects, call each processor's delete API, delete the auth user last.
3. Processor calls are **retried** (queue or a `deletion_requests` table with status per step); a failed PostHog call must not leave the account half-deleted silently.
4. **Log the request** in `deletion_requests` (user id hash, requested_at, completed_at, steps done): the Egyptian regulations expect a register of requests. Keep the identifiers each pending step needs (email, analytics distinct id, search object id) in that row only until every step has succeeded, then clear them and keep only the hash and step statuses.
5. Tell the user what was deleted, what was kept and why, and when backups expire.
6. A grace period ("your account will be deleted in 14 days; log in to cancel") is allowed if stated; the default is to delete now.

Supabase note: with `on delete cascade` from `auth.users` to `profiles`, deleting the auth user deletes the profile, but **orders must not cascade-delete** (use `on delete set null` and anonymize first). **Only mutable rows (orders, profiles) get `on delete set null`.** Postgres runs `set null` as an UPDATE on the referencing row, so an append-only invoice or posted document with a foreign key to `auth.users` makes the user deletion fail on its trigger. Issued invoices point at the order or the party and carry the buyer snapshot, not the login.

Tested on Postgres 16: an `invoices` table with `user_id ... references users on delete set null` and an append-only trigger makes `delete from users` fail ("invoices are append-only"); with the invoice pointing at `orders(id)` (orders `user_id ... on delete set null`), the same delete succeeds, the order's `user_id` becomes null and the invoice row is unchanged.

## 2. Data export ("give me my data")

- Same identity check. Export as **JSON** (complete, machine-readable) and optionally **CSV** for orders.
- Include: profile, addresses, orders and items, consents with dates, messages/reviews they wrote, uploaded files (links that expire). Exclude other users' data, internal fraud scores' logic, secrets and password hashes.
- Deliver as a download in the app or a short-lived signed link sent to the account email; never attach it to WhatsApp or send to a different address.
- Log the request like deletions.

## 3. Retention: every data type has a period and a job

| Data | Typical period (decide with the user; legal minimums from the accountant/lawyer) | Job |
|---|---|---|
| OTP / verification codes | Minutes (expire in 5–10 min; delete after use or after 24 h) | `expires_at` column + scheduled delete |
| Password reset / magic link tokens | Expire within an hour; delete after use | same |
| Sessions | Per auth setting; delete expired | auth provider / job |
| Abandoned carts (with guest phone/email) | e.g. 30–90 days | delete or strip contact details |
| Server and app logs | e.g. 14–30 days | log platform retention setting (`devops-engineer` sets it; both skills use the same 14–30 days) |
| Audit log (who changed what) | As long as the records it explains (invoices, refunds, payroll: per the accountant); sign-in and page-view rows shorter. Keep the user's id, not their email or phone | `admin-dashboard`'s retention job (audit-and-dangerous-actions.md §3); never deleted to "delete everything" |
| IP and user agent in the audit log | The log period (14–30 days) | `admin-dashboard` keeps them in a separate `audit_log_net` table that its retention job deletes after this period, so the append-only audit row is **never edited** (audit-and-dangerous-actions.md §1, §3) |
| Security events (sign-ins, failures, lockouts, 2FA changes; `security-engineer`) | e.g. 90 days–1 year; the IP stays with the row for that period for security and fraud checks (legitimate interest; say it in the policy) | delete whole rows in batches |
| Notification / message logs (`messages_sent`, sent `outbox` rows) | e.g. 90 days–1 year (the same as `devops-engineer` operations.md §11) | delete in batches |
| AI request logs (metadata, no full prompts) | e.g. 30 days (`ai-features-engineer`) | delete in batches |
| Error tracking events | e.g. 30–90 days | provider setting |
| Support messages | e.g. 1–2 years after closing | anonymize |
| Inactive accounts | e.g. warn after 2 years, delete after 2 years + 30 days (product decision) | email warning, then the deletion job |
| Marketing consent records | **3 years from the last marketing message** (Egypt, per the 2026 guidance) | keep, then delete |
| Orders / invoices | the period required by tax/accounting law (ask the accountant) | orders anonymized on account deletion; issued invoices and posted documents kept unchanged, then deleted or anonymized when the period ends; never silently delete |
| Backups | e.g. 7 days on the server + 30 days off-site (7 daily + 4 weekly; whatever `devops-engineer` set, the two skills use the same example) | rotation; state it in the policy |
| Medical records (clinic notes, prescriptions, results) | **The period the medical rules require: check the current rules with a lawyer or the doctors' syndicate; don't invent a number of years** | kept (or anonymized) after account deletion; a logged job deletes them when the period ends (§8) |
| Driver live position | Overwritten (one row per driver); not visible to the customer after delivery | the app stops sending at shift end |
| Driver location trail (if kept) | Short, e.g. 30 days, for disputes (product decision; state it) | scheduled delete |

Implement jobs with `pg_cron` (Supabase), a Vercel Cron route protected by a secret header, or a worker; idempotent, batched, logged (counts only). Put the periods in the privacy policy exactly as configured.

## 4. Consent: marketing, cookies, records

- **Marketing (email, SMS, WhatsApp):** a **separate, unticked** checkbox at signup/checkout («عايز توصلني عروض على الواتساب/الإيميل»), per channel if possible. Order and account messages (transactional) don't need marketing consent; promotions do. Every marketing message identifies the sender, says it's an offer and has an easy opt-out (reply STOP / unsubscribe link); the opt-out works immediately. With double opt-in (email newsletters), the confirmation click (time, IP, form or page) is the consent record to keep; a STOP / «إلغاء» reply on SMS or WhatsApp is a withdrawal and is recorded the same way as an unsubscribe. Sending, unsubscribe mechanics and WhatsApp templates belong to `notifications-engineer`.
- **Bought, rented, scraped or "collected from groups" lists: no.** There's no consent, Egyptian law requires explicit prior consent and a licence for direct electronic marketing, and WhatsApp requires opt-in and blocks numbers that get reported. Offer opt-in growth instead: checkout opt-in, click-to-WhatsApp ads and links (the customer messages first), a QR code in the shop, templates only to existing customers who opted in.
- **Consent record table** `consents(user_id or contact_hash, purpose, channel, granted boolean, source (checkout/banner/settings), text_version, ip_hash optional, created_at)`. Append-only; the latest row wins. Withdrawals are rows too.
- **Cookie consent** stored the same way (or in a first-party cookie + server copy for logged-in users). **Save the banner choice with the order** (or the session), so server code knows it later.
- **Server-side ad events** (Meta Conversions API, TikTok Events API, Google enhanced conversions, server-side GTM) skip the banner, because they are sent from the order webhook or a job, not the browser. An event carrying a hashed email or phone, an IP or a click id is sent **only if** that customer's latest marketing/ads consent row (or the banner choice saved with the order) allows it; otherwise send nothing, or an event with no identifiers. Hashing doesn't make the data anonymous: the platform matches it to a person. Each ad platform is listed in the inventory and the policy as a recipient, with its country. The wiring is `analytics-engineer`'s; this is the rule.

## 5. Collect less, and keep personal data out of logs, analytics, AI prompts and backups

- **Don't collect** national ID, exact birth date, precise location, gender or a second phone unless a feature needs it today; age check → "I'm over 18" or birth year; delivery → address, not live location.
- **Card data never touches the app**: hosted checkout/iframe of Paymob/Stripe; store only the provider's token/reference and last 4 (`payments-engineer` owns PCI).
- **National ID** (if a regulated feature truly needs it): encrypted column (AES-256-GCM in the app with an HMAC lookup column, `security-engineer` exposure-and-platform.md §13) or a vault, access-logged, never logged, never in analytics, masked in the UI (last 4).
- **Logs:** never `console.log(req.body)`, the user object, tokens or passwords. Use a logger with redaction (pino `redact`, or the mask helpers below): `a***@gmail.com`, `+2010•••••678`. Log ids, not identities. **This is the one masked-phone format for every skill** (logs, admin screens, receipts, a driver's view, quoting logs in a bug report); other skills call `maskPhone()` instead of writing their own.

  ```js
  // lib/privacy/mask.js: input is the stored E.164 phone
  export function maskPhone(e164) {                 // '+201012345678' -> '+2010•••••678'
    const d = String(e164 ?? '').replace(/\D/g, '');
    if (d.length < 8) return '•••';
    return '+' + d.slice(0, 4) + '•'.repeat(d.length - 7) + d.slice(-3);
  }
  export function maskEmail(email) {                // 'amira@gmail.com' -> 'a***@gmail.com'
    const [u, dom] = String(email ?? '').split('@');
    return dom ? `${u.slice(0, 1)}***@${dom}` : '***';
  }
  ```
  Tested with node: `+201012345678` → `+2010•••••678`, `+966501234567` → `+9665•••••567`, empty, `null` and too short → `•••`; `amira@gmail.com` → `a***@gmail.com`. Show it inside `<bdi dir="ltr">` on Arabic pages (`ux-designer`).
- **Analytics:** identify by an internal id, no email/phone/name as event or person properties; no personal data in URLs (query strings end up in analytics and logs).
- **AI providers (OpenAI, Anthropic…):** send only what the feature needs; strip or replace names, phones, emails, addresses before the prompt ("Customer [A] ordered…"); check the provider's data-retention/training settings in its current docs; name the provider in the privacy policy. `ai-features-engineer` builds the feature.
- **Backups:** encrypted, access-limited, retention stated; restores re-apply the deletion log.

## 6. The breach note (one page, legal side)

The technical response (stop the leak, rotate keys, fix access) belongs to `security-engineer`. This note covers the legal duties. Keep it at `docs/privacy/breach-response.md` if the user wants a file.

1. **Who decides:** `[name/role]` (founder or DPO), backup `[name]`; lawyer contact `[…]`.
2. **First hour:** write down what is known (time discovered, what data, roughly how many people, still ongoing?). Don't delete evidence or logs.
3. **Assess:** which data (contact data vs passwords vs national IDs/financial/health), which countries' users, likely harm.
4. **Notify (deadlines from `laws-and-duties.md`, verify current text):**
   - Egypt: the **Personal Data Protection Center within 72 hours** of becoming aware; affected people **within 3 working days** after notifying the Center.
   - EU users: the lead supervisory authority within 72 hours unless unlikely to be a risk; people without undue delay if high risk.
   - Saudi users: SDAIA within 72 hours.
   - Processors must tell you without delay (check their DPA).
5. **Tell users plainly:** what happened, what data, what you did, what they should do (change password, watch for phishing calls «حد هيكلمك يقول إنه من المتجر…»), a contact.
6. **Log everything:** timeline, decisions, who was notified and when, evidence of the fix. Keep the log even for small incidents.
7. **After:** what changes so it doesn't happen again.

## 7. Replying to a customer's deletion request (template)

Arabic (adjust):

> أهلاً `[الاسم]`، استلمنا طلبك بحذف حسابك وبياناتك. علشان نتأكد إن الطلب منك، `[ادخلي على حسابك ← الإعدادات ← حذف الحساب / هنبعتلك كود على رقمك المسجل]`.
> بعد التأكيد هنمسح بيانات حسابك (الاسم، الرقم، العناوين، الصورة) ونشيلك من قوائم الإيميل والتحليلات. فواتير الطلبات القديمة لازم نحتفظ بيها للمدة اللي القانون بيطلبها للحسابات والضرائب، لكن هتتشال منها بياناتك الشخصية. النسخ الاحتياطية بتتمسح تلقائياً خلال `[30]` يوم.
> هنبعتلك تأكيد لما الحذف يخلص. لو عندك أي سؤال ابعتيلنا على `[إيميل الخصوصية]`.

Answer quickly (days, not weeks): the exact legal response deadline under the Egyptian regulations isn't confirmed here, and for EU users the GDPR deadline is one month.

## 8. Health records, children's data and live location

These are sensitive data under the Egyptian PDPL (health and children's data; see `laws-and-duties.md`), so the app is at Privacy level Regulated and a lawyer reviews the setup.

**Clinics and medical records**
- **A deletion request doesn't erase the medical file.** Delete the login, contact details and marketing data as in §1; keep the clinical record (or anonymize it) for the period the medical rules require. Don't state a number of years: check the current rules with a lawyer or the doctors' syndicate, and say in the privacy policy that records are kept "for the period required by law". Tell the patient what was kept and why.
- At the end of that period, a scheduled, logged job deletes or anonymizes the records; it is decided with the clinic owner, never run unasked.
- The patient model (one account, many patients) and append-only notes are `booking-engineer`'s; the log of who opened which file is `admin-dashboard`'s audit log. Data export (§2) for a patient includes their own record; a parent's account exports only their own and their children's patients.
- Diagnosis, visit reasons and notes stay out of reminders, calendar feeds, analytics, logs and AI prompts (§5).

**Schools and other apps with children**
- Under 15: written consent from a guardian (see `laws-and-duties.md`), and the guardian account must be one the school linked (`security-engineer` covers the link). Collect only what the school needs: no national ID number unless a regulation requires it, birth year or class instead of full birth date where possible.
- **Photos of children** go in a private bucket, shown only to signed-in guardians and staff of that school. No child's face or full name on public pages, social media or ads unless the guardian gave a separate, specific consent (unticked by default, withdrawable, recorded in `consents` with its purpose). A general "accept the terms" is not consent for publishing photos.
- When a student leaves, decide with the school how long grades, attendance and photos are kept, and put it in the retention table.

**Live location (delivery drivers, field staff)**
- Collect it only while the person is on shift or on an active delivery, show it only to those who need it (`security-engineer`), and keep the trail short (§3). Tell drivers in their privacy notice what is collected, when and who sees it; customers see the driver only during their own delivery.

## 9. Production data stays in production

To "reproduce a bug" or "get realistic data", the AI may restore a production `pg_dump` on a laptop or into the dev Supabase project, or paste real rows into the chat. Customers' names, phones and addresses then sit on a laptop, in seed files committed to git and in an AI provider's logs, and the dev app may send real SMS, WhatsApp or email to them.

- **Dev and staging run on a seed script with fake but realistic data:** Arabic and English names, phone numbers in the right `+201…` format that are not customers' (and with messaging in test mode, since a made-up number can still belong to someone), `@example.com` emails, made-up addresses. `qa-engineer` owns the seed and fixtures.
- **Don't copy a production dump to a laptop or a dev project by default.** If real data is needed to reproduce a bug (`production-debugger`), export only the rows involved, anonymize names, phones, emails and addresses first, keep the file out of git (and out of the chat and AI prompts), and delete it afterwards. Ask the user before any export from production.
- **A staging copy of production** (when the team really needs one) is anonymized as it is made, has the same access limits as production, and has messaging switched to test mode or a sandbox so no customer gets a message (`notifications-engineer`).
- If real personal data was already copied (a dump on a laptop, rows in a committed seed file), say so plainly: delete the copies, remove the file from git history if it was pushed (`security-engineer` handles history cleanup), and check whether it counts as a breach (§6) with the user.

---

## 10. A business customer leaves your SaaS

When the app is a platform for other businesses (clinics, shops, schools), the data of **their** customers (patients, buyers, students) is theirs: they are the controller and the platform is their **processor**. When one of them cancels, the platform owes them their data back and then owes their customers the deletion. The technical flow (export job, suspended state, deletion across tables and storage) is in `system-designer` (references/multi-tenant.md, "A shop leaves").

- **Say it in the terms (B2B section) before the first customer signs:** what the export contains and in which formats (CSV per table, plus their uploaded files; JSON for anything nested), how long the grace period is after cancellation or non-payment (e.g. 30–90 days), that the data is deleted after it, and when backups age out (e.g. 30 days later). A data processing agreement for business customers who ask for one (EU customers will) is a lawyer's text; flag it, don't invent it.
- **Export before deletion, always offered.** The business may need its own records for its tax and medical duties (sales invoices, patient files): that is why it gets everything first, and why the platform doesn't decide on its behalf which of its customers' records to keep.
- **What the platform itself keeps after deletion:** its own records about the business as a customer (the subscription invoices it issued, payments, the contract, the cancellation and the deletion log entry), for the period the accountant gives. Not the business's customers' personal data.
- **Individual requests in between:** if one of the business's customers asks the platform directly to delete their data, pass it to the business (the controller) and help it act; don't silently ignore it or decide alone (state this in the terms).
- After deletion, send the business a short confirmation: what was deleted, the date, and when backups expire.
- **Sub-processors:** keep a public list of the providers that receive the business customers' data (name, what they get, country) with a "last updated" date. Tell business customers **before** adding a provider that will receive their customers' data (a new AI provider, a new email or SMS provider), as their DPA usually requires; the notice period and objection rights are in the DPA, which is the lawyer's text.
- **Selling copies or on-premise installs** (one deployment per client, or the client's own server): who owns the client's data, who owns the code and any custom work, the client's exit export, and what happens if the client stops paying (never a hidden kill switch) are contract terms for a lawyer; the technical options are in `system-designer` (multi-tenant.md section 8).

### Employees of a business customer (HR, payroll, attendance SaaS)

When the app's users are a business customer's **staff**, the employer is the controller and the platform is its processor. The consumer deletion flow in section 1 doesn't apply as is: an employee's "delete my account" must not wipe or anonymize the payroll, contract and attendance records the employer is legally bound to keep.

- **An employee can leave the tenant:** membership removed, sessions ended, and the login identity deleted if they belong to no other tenant. The employee records (contract, payslips, attendance, leave) stay under the **employer's** retention.
- **Delete and export requests about employee records go to the tenant admin**, who decides and acts with the tools the app gives them (export of one employee's data, deletion or anonymization after the retention period). A request that reaches the platform is forwarded to the tenant admin and logged in `deletion_requests`; the employee is told it was passed to their employer.
- **Retention of employee and payroll records follows labour, social insurance and tax law** (years): the employer's lawyer or accountant sets the periods, configured per tenant; never invent the number. The payroll rules themselves are `hr-payroll-engineer`'s.
- **The terms and the DPA say who does what:** the employer answers its employees' requests; the platform provides the tools, acts only on the employer's instructions and helps within a stated time.

## 11. When an authority asks for data (police, prosecution, court, tax authority)

A letter or a visit asking for "all invoices and customer data for 3 years" is answered carefully, with a lawyer, not by an engineer exporting the database:

1. **Check it is official and in writing:** who is asking, under which authority, for which person or records, which period. A phone call or a WhatsApp message is not enough; ask for the written request.
2. **Involve the lawyer** before giving anything, and the accountant for a tax audit.
3. **Give only what is named,** for the stated period and the named people; nothing "while we're at it".
4. **Export from the app** (the same export tools, run by the owner), with the audit log of who exported what and when. For a tax audit, the posted documents and the audit log are the evidence; the retention years come from the accountant.
5. **Log the disclosure** in the requests register: date, authority, reference number, what was given, who approved it.
6. **Preserve, don't change:** once a request or a dispute arrives, don't delete or edit the related records, even if their normal retention period ends; pause the retention job for them (a legal hold flag) until the lawyer says the matter is closed.

On a multi-tenant platform, a request about a tenant's customers is usually for the tenant (the controller); tell the lawyer, and inform the tenant unless the lawyer says the law forbids it.
