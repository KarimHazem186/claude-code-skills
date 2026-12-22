# Data inventory, privacy policy, terms, cookie banner and store pages

Read this before writing or reviewing a privacy policy, terms of use (subscriptions and digital products included), cookie policy or banner (widgets and embeds included), returns/refund, shipping or "about the seller" page, and before filling the data facts another skill needs (store forms, a B2B questionnaire). The legal facts behind these pages are in `laws-and-duties.md`; read it before naming any law.

---

## 1. The data inventory comes first (from the code)

Build it from what the code really does, then write every page from it. A page written from a template lists data the app never collects and misses processors it really uses.

**Where to look:**
- **Schema and models:** `supabase/migrations/*.sql`, `prisma/schema.prisma`, Drizzle schema, Mongoose models. Every column that identifies or describes a person: name, email, phone, address, city, birth date, gender, national ID, IP, device ID, location, avatar/photo, payment references, notes about the customer.
- **Forms:** signup, checkout, profile, contact/support, newsletter, reviews; hidden fields; what's optional.
- **Third parties:** `package.json` dependencies and `.env.example` variable **names** (never values): `SUPABASE`, `VERCEL`, `RESEND`, `SENDGRID`, `TWILIO`, `WHATSAPP`, `PAYMOB`, `FAWRY`, `KASHIER`, `STRIPE`, `POSTHOG`, `GA`/`GTAG`, `META_PIXEL`/`FB_PIXEL`, `TIKTOK`, `HOTJAR`, `CLARITY`, `SENTRY`, `OPENAI`, `ANTHROPIC`, `CLOUDINARY`, `UPLOADTHING`, `ALGOLIA`, Google Drive/S3 backups, CRM.
- **Scripts in the layout:** `app/layout.tsx`, `pages/_app.tsx`, `_document.tsx`, `index.html` for pixels and tags. **Widgets and embeds:** live-chat widgets, the Facebook chat plugin, YouTube and Google Maps iframes, fonts loaded from Google's servers. Each one sets cookies or sends the visitor's IP to its provider before any choice, so each is a recipient in the inventory.
- **Server-side ad events:** Meta Conversions API, TikTok Events API, Google enhanced conversions or server-side GTM called from order webhooks or jobs: which identifiers they send (hashed email/phone, IP, click id).
- **What each third party receives:** look at the call (`posthog.identify(id, { email })`, `resend.contacts.create`, `openai.chat.completions.create` with the order address in the prompt).
- **Logs and backups:** logger calls, error tracking, backup scripts and where they upload.

**Inventory table** (keep it in the answer or in a `docs/privacy/data-inventory.md` if the user wants a file):

| Data | Where stored | Why (purpose) | Basis | Who receives it (processor, country) | How long | Deleted how |
|---|---|---|---|---|---|---|
| Name, phone, address | `profiles`, `addresses` (Supabase, region from the dashboard) | Deliver orders | Contract | Shipping company; Paymob (billing) | Account life + see orders | Account deletion job |
| Email | `auth.users`; Resend contacts | Login, order emails, newsletter (if opted in) | Contract / consent | Resend (US, check region) | Account life | Delete user + Resend contact |
| Order history, invoices | `orders`, `order_items` | Accounting and tax | Legal obligation | Paymob (payment status) | Period set by law/accountant | Orders anonymized on account deletion; issued invoices kept unchanged until the period ends |
| Usage events | PostHog | Improve the product | Consent (opt-in banner; EU and Egypt) | PostHog (EU or US cloud, check project) | Per PostHog setting | Delete person in PostHog |
| Hashed email/phone, IP, click id of buyers | Sent from the server (Meta Conversions API, TikTok Events API) | Measure ads | Consent (marketing/ads) | Meta, TikTok (outside Egypt) | Per the platform | Stop sending; the platform's own deletion tools |

Rules:
- **Country column is required.** Find the region in the provider's dashboard or docs ("check the project's region"); if you can't see it, write "unknown: check in the dashboard" rather than guessing. Data hosted outside Egypt triggers the PDPL cross-border question.
- **Mark what you could not see** (shipping company, accountant, manual exports to Excel/WhatsApp groups) and ask.
- **Flag data with no purpose** (birth date "optional" with no feature using it, national ID "just in case"): propose to stop collecting it.

## 2. Privacy policy

Write it in **the users' language**: Arabic (Egyptian users) and English if the app has English users or EU scope. **Plain words, short sections, no copied boilerplate.** Each statement must be true for this app.

**Sections (Arabic heading → content):**
1. **مين إحنا / Who we are:** `[اسم الشركة / company name]`, `[العنوان / address]`, `[رقم السجل التجاري]`, contact email for privacy requests, DPO contact if appointed. **Placeholders, never invented details**; list them as questions for the user.
2. **البيانات اللي بنجمعها / What we collect:** grouped by source (you give us, collected automatically, from others). Only items in the inventory. Say what's optional.
3. **بنستخدمها في إيه / Why:** each purpose with its basis (to deliver your order; to send order updates; marketing only if you agreed; to prevent fraud; to meet legal duties).
4. **مين بيشوفها / Who we share it with:** the processors from the inventory, by name or category with what each gets ("Paymob to process payments: we never see or store your card number"). "We don't sell your data" only if true.
5. **نقل البيانات برا مصر / Transfers outside Egypt:** which providers store data where; the safeguards ("verify with your lawyer which licence or consent the Egyptian law requires").
6. **بنحتفظ بيها قد إيه / Retention:** from the retention table; orders/invoices for the period required by law; **backups expire on their own schedule (e.g. 7 days on the server + 30 days off-site, as `devops-engineer` set it) and deleted data disappears from them when they expire.**
7. **حقوقك / Your rights:** know, access, correct, delete, withdraw consent, object to marketing, complain (to the Personal Data Protection Center in Egypt; to an EU authority for EU users). How to use them: in-app button + email. That you may need to confirm identity.
8. **الكوكيز / Cookies:** short, link to the cookie policy.
9. **الأطفال / Children:** the app isn't for under-`[age]`s, or how parental consent works.
10. **الأمان / Security:** a true, short sentence (encryption in transit, access limited to staff who need it). No "100% secure".
11. **التغييرات / Changes:** version, "last updated" date, how important changes are announced (email/in-app notice).

Mention **the Egyptian Personal Data Protection Law No. 151 of 2020** by name where you describe rights; **no article numbers**. GDPR only when the app is in scope.

## 3. Terms of use

Short and specific to the product: who can use it (age), the account (accuracy, keeping the password safe), what's not allowed, orders/prices/payment (for stores: prices include VAT `[confirm]`, delivery fees shown before payment), cancellation and returns (link the returns page), user content (licence to display it, removal), service availability (no promise of 100% uptime), limitation of liability **without** clauses that contradict consumer law (you can't waive the legal right to return or a refund), suspension for abuse, governing law and courts (`[Egyptian law, courts of …]`, ask), contact, version and date.

**Subscriptions and digital products (SaaS, courses, downloads):**
- The terms state the price, the billing period, that the plan **renews automatically**, and **how to cancel** (in the app, as easy as subscribing; no "email us to cancel"). What happens at cancellation (access until the end of the paid period, refunds if any) is stated plainly.
- Remind the customer before a renewal or the end of a free trial that turns into a paid plan (the timing and any legal duty per country: verify the current text). An auto-renewal the customer never saw becomes a chargeback or a complaint.
- **Don't copy the 14-day physical-goods return text.** Write the digital-content withdrawal rule per country, marked "verify the current text". In the EU, the right to withdraw is lost only if the customer gave express consent and acknowledged losing it before the download or stream started; without that the right stays. The cancel and renewal flow itself belongs to `payments-engineer`.

## 4. Cookie policy and banner rules

**Inventory cookies first:** strictly necessary (session, cart, CSRF, consent choice), analytics (GA4, PostHog, Clarity), marketing (Meta Pixel, TikTok, Google Ads), functional (language).

**Banner rules:**
- **Nothing non-essential runs before the choice.** Scripts are added only after opt-in (or a vendor consent mode that sends no identifiers before consent; check current docs). `analytics-engineer` wires this into the tools; you set the rule.
- **Two equal buttons on the first layer: "Accept all" / "Reject all"** (Arabic: «موافق على الكل» / «رفض الكل»), same size and weight, plus "Settings" with categories **unticked**. No pre-ticked boxes, no "by continuing to browse you accept".
- **Reopenable:** a "Cookie settings / إعدادات الكوكيز" link in the footer; withdrawing is as easy as accepting.
- **Widgets and embeds count too.** A chat widget, YouTube or Google Maps iframe loads only after consent for its category, or as a click-to-load placeholder ("اضغط لتشغيل الفيديو": YouTube's privacy-enhanced `youtube-nocookie.com`, a static map image with a link). Self-host fonts instead of loading them from Google's servers.
- **Server-side ad events follow the same choice** (rights-retention-consent.md §4): "Reject all" in the browser means no identifiers to the ad platform from the order webhook either.
- **Store the choice** (categories, timestamp, banner version), and ask again when the categories change.
- **Egypt:** the 2026 guidance describes prior explicit consent for cookies and SDKs too; use the same banner for Egyptian users ("verify the current text"). Elsewhere outside the EU, at least a clear choice.
- Looks (placement, colours, mobile) belong to `ux-designer`; an annoying full-screen wall is a UX problem, not a legal requirement.

**Cookie policy:** a table per cookie/tool: name, provider, purpose, category, duration; how to change the choice.

## 5. Store pages (Egypt e-commerce)

Show these before the customer pays (the remote-contracting rules of Consumer Protection Law 181/2018; verify the current text):
- **Seller identity page ("من نحن / بيانات البائع"):** legal name, address, phone, email, **commercial register number**, **tax card number**. Placeholders until the user gives them.
- **Prices:** final price including VAT and all fees; **delivery fee shown before payment**; currency.
- **Order confirmation** sent to the customer; how to correct or change an order.
- **Returns and refunds page ("الاسترجاع والاستبدال"):**
  - right to return within **14 days of receiving** the order, no reason needed (remote purchases);
  - condition (original state, packaging, invoice), how to request (in-app/WhatsApp/email), who pays return shipping (law: the customer unless agreed otherwise; many stores offer free returns: ask the user);
  - **refund within 7 days** of receiving the returned item, to the original payment method (cash-on-delivery refunds: wallet/InstaPay/bank transfer: ask which);
  - the exceptions that really apply to this store (custom-made items, opened software/recordings, items damaged by misuse, hygiene products if the regulations allow: verify);
  - defective or wrong items: exchange/refund at the store's cost (don't write a number of days for defects without verifying).
  - The refund **flow** (Paymob/Fawry refund calls, order states) belongs to `payments-engineer`; this page is the text.
- **Shipping page ("الشحن والتوصيل"):** areas served, delivery times per area, fees, what happens if nobody is home, late delivery (the customer may withdraw at no cost).
- **Complaints:** how to complain and the response time the store commits to; the Consumer Protection Agency exists as the escalation path.
- **Digital products or subscriptions** don't use the physical returns page as is: see the subscriptions and digital products rules in §3.
- Arabic is the default for Egyptian customers; English as a second language if the store uses it.

## 6. Versioning and announcing changes

- Every legal page carries **version + "last updated" date** (`آخر تحديث: YYYY-MM-DD`). Keep old versions (git history is fine; a `/legal/privacy/v1` archive if users accepted terms).
- Store which terms/privacy version a user accepted at signup (`terms_version`, `accepted_at`).
- Material changes (new purpose, new processor type, marketing, transfers) are **announced** (email or in-app notice) before they apply; new consent where the change needs it.
- **B2B apps:** a public sub-processor list with a date, and business customers notified before a new provider receives their customers' data (rights-retention-consent.md §10).
- Link the pages from the footer, signup, checkout and the app's settings; mobile stores need the privacy policy URL.
