# Which privacy and consumer laws apply, and what they require

Read this before you name any law, deadline, fine, regulator or duty to the user: in Plan mode, before writing a privacy policy or terms, when the user asks "do we have to…", in Fix mode after a leak ("what do we legally have to do"), and when the app has users outside Egypt. **Use only what is written here or what you verify again with a web search.** Never invent an article number, a fine, a deadline or an authority name. When this file says "verify", say "verify the current text" to the user too. Checked December 2026; the sources are listed at the end of each section.

This is practical background for building software, not legal advice. Anything with real legal exposure (a breach, a regulator letter, a licence application, a B2B contract) goes to a lawyer.

---

## 1. Egypt: Personal Data Protection Law No. 151 of 2020 (PDPL)

**Status.**
- The law was issued in 2020. Its **executive regulations** were issued by **Ministerial Decree No. 816 of 2025**, published on **1 November 2025** (several firms say the text only became publicly available in late December 2025).
- The law gave businesses **one year** after the regulations to comply. That grace period ended on **31 October / 1 November 2026** (sources differ by a day). **As of December 2026 the law is fully enforceable.**
- One article cites the decree as "81 of 2025"; most sources say 816. Use 816 and say "verify" if the number matters.

**Regulator.** The **Personal Data Protection Center** (PDPC; مركز حماية البيانات الشخصية). Write it by name; don't invent other authorities.

**Who it covers.** Anyone who collects or processes personal data of people in Egypt (controllers, processors and "holders"), electronically. Treat every Egyptian app that stores names, phones, emails or addresses as covered.

**Duties that hit a normal app (all sizes, not only "Regulated").**

| Duty | What the sources say | How to say it to the user |
|---|---|---|
| **Licence / permit** | Controllers and processors need a **licence or permit from the PDPC**. Type, duration and fee depend on who you are, the nature and volume of the data. Separate licences/permits for **sensitive data**, **cross-border transfer**, **direct electronic marketing** and **visual surveillance in public places**. The Center also approves collection mechanisms and the consent method. | "Under the Egyptian law, businesses that process personal data need a licence from the Personal Data Protection Center. Whether and which licence applies to you is a question for a lawyer; I'll prepare the data inventory they'll ask for." |
| **DPO** | Controllers/processors appoint a qualified, independent **Data Protection Officer** and **register** them with the PDPC; the DPO handles data subject requests and is the contact point. Sources describe 3 DPO categories; no size threshold or exemption was found. | "The law expects a named data protection officer registered with the Center. For a small team this is often one of the founders or an outside service; confirm with a lawyer." |
| **Breach notice** | Notify the **PDPC within 72 hours** of becoming aware (immediately if national security is involved); notify **affected people within 3 working days** after notifying the PDPC. No "serious harm" threshold, unlike GDPR. The report covers what happened, approximate number of records, likely impact, what was done. | Put both deadlines in the breach note. |
| **Cross-border transfer** | Sending personal data **outside Egypt needs a PDPC licence or permit**, plus an adequate destination (the Center is expected to keep a "white list") or, where not adequate, explicit consent and a listed purpose. **Cloud hosting counts.** Further guidance from the Center is expected. | Supabase, Vercel, Resend, PostHog, Cloudinary, OpenAI and Google Drive usually store data outside Egypt. Say so plainly in the processors list (country column) and flag it for the lawyer; don't panic the user and don't move hosting on your own. |
| **Sensitive data** | Health (physical, mental, genetic), **biometric**, **financial**, religious, political and security data, and **children's data**. Needs a specific licence/permit, **written explicit consent** and stronger security. | Ask before storing any of it; "financial data" makes card or bank data even more of a no. Salaries and employee bank accounts are financial data too. **Fingerprint or face attendance:** the device keeps the templates, the app stores only punches (`hr-payroll-engineer`). |
| **Children** | Under 15: written consent from a guardian. 15 and over: the child or guardian gives written consent (Chambers). | If the app may have under-15 users, it's Regulated level. |
| **Direct electronic marketing** | Prior **explicit consent**; each message identifies the sender, says it's marketing, gives a valid contact address and an **easy way to refuse/withdraw**; **keep consent records for 3 years** from the last marketing message; profiling-based ads need prior explicit consent; marketing has its own licence/permit. | Marketing consent is a separate, unticked checkbox with a stored record. |
| **Cookies / SDKs** | Chambers' 2026 guide: cookies, SDKs and similar identifiers need **prior, explicit, valid consent**; dark patterns invalidate consent. | Treat non-essential cookies and pixels as opt-in in Egypt too (say "verify the current text"). |
| **Retention and records** | Keep data no longer than the purpose needs; the regulations add retention planning and **registers of data subject requests, retention decisions and data kept for legal reasons**. | Retention table + a log of deletion/export requests. |

**Penalties.** Fines from **EGP 50,000 to EGP 5 million** depending on the offence, doubled for repeat offences; prison (minimum 3 months) for some offences such as unlawful processing of sensitive data or unlawful transfers; warnings, licence suspension or revocation; civil compensation with no cap (A&O Shearman, Chambers). **Don't put fine amounts in replies or pages**: sources summarise the ranges differently and per-offence amounts vary. To the user say only "fines that can reach millions of pounds, and prison for some offences (verify the current text with a lawyer)".

**Not verified (say so if asked):**
- The **deadline to answer a data subject request** (access, deletion, correction). None of the sources gave one. Say "the law gives people these rights; the exact response deadline is in the executive regulations: verify it with a lawyer", and answer fast anyway (aim for days, not weeks).
- DPO exemptions or size thresholds, licence fees, which licence category a small app needs.
- Article numbers: **don't cite any PDPL article number.** Name the law instead.

Sources: A&O Shearman, "Egypt Personal Data Protection Law: grace period ends and full compliance is required" (2026) · Chambers, Data Protection & Privacy 2026, Egypt · CMS, "Egypt's PDPL: Executive regulations issued" · Baker McKenzie, "Egypt: important data protection update" (Jan 2026) · Kennedys, "the compliance countdown has begun" (2026) · Andersen Egypt, data breach note · Latham & Watkins, "Egypt's Personal Data Protection Regime vs the GDPR".

---

## 2. Egypt: Consumer Protection Law No. 181 of 2018 (online stores)

**Status.** In force since **14 December 2018**; replaced Law 67 of 2006. Executive regulations: **Prime Minister's Decree No. 822 of 2019**. The Arabic text prevails over any translation. Regulator: the **Consumer Protection Agency** (جهاز حماية المستهلك).

**What an online store must handle** (the remote-contracting chapter, "Article 37 and following"; the details below come from Egyptian news and legal summaries of the law, **verify the current text before publishing a policy**):

- **Before the order, show:** the seller's name, address, phone, email, **commercial register number** and **tax card number**; the product's essential features; **the full price including all fees, taxes and shipping**; how long the offer lasts; warranty; delivery date and place; service/maintenance details.
- **Confirm** the order to the customer; the customer may correct or change it within **7 working days** of accepting (unless a longer period is agreed).
- **Withdrawal for remote purchases:** the customer may return **within 14 days of receiving** the goods **without giving a reason** (reported as Article 40).
- **Refund within 7 days** of the product being returned (for services, from the contract date).
- **Return shipping:** reported as paid by the consumer unless the contract says otherwise; if the seller delivered late, the customer may withdraw at no cost.
- **No right of return** (reported as Article 41): service fully used within the period; goods made to order or to the customer's specs; recordings, software or publications with opened packaging; goods damaged by the customer's misuse; cases where withdrawal conflicts with the product's nature or trade custom, or is abusive, as set by the executive regulations.
- **Not covered by the remote-contract rules** (reported): banking and financial services, capital-market services, flight, train and hotel bookings.
- **General in-store right (Article 17):** exchange or return within 14 days with a refund, product in its original condition, with the receipt. A longer period for **defective** goods is reported by some sources (30 days); **not verified, don't write a number for defects without checking**.
- **Fines** for breaching the remote-contract rules are reported as EGP 10,000–500,000 or the value of the product; don't put them in replies or user-facing pages; say "fines that can reach hundreds of thousands of pounds (verify the current text)".

The store's own policy may be **more generous** than the law (e.g. free return shipping), never less.

Sources: WIPO Lex entry for Law 181/2018 (dates, Decree 822/2019, Arabic prevails) · Al Mal News, «حماية المستهلك» يكشف الشروط الواجب اتباعها من المورد في التعاقد عن بعد · Parlmany, «5 حالات لا يحق فيها للمستهلك استرداد مشترياته» (Nov 2026) · Andersen Egypt and Mondaq summaries of Law 181/2018.

---

## 3. Saudi Arabia and UAE (short: when they apply)

- **Saudi PDPL** (Personal Data Protection Law, regulator **SDAIA**). Fully enforceable since **14 September 2024**; SDAIA has issued enforcement decisions. It also covers processing of personal data of people in Saudi Arabia by entities outside it (SDAIA is actively looking at foreign companies; verify the exact scope test). Breach notice to SDAIA **within 72 hours** of becoming aware (current text ties it to possible harm; a proposed amendment would drop that condition). Some controllers must register in the national register of controllers. **Applies when the app targets or has real users in Saudi Arabia** (Saudi customers, SAR prices, shipping to KSA).
- **UAE PDPL** (Federal Decree-Law No. 45 of 2021). In force since January 2022 but its **executive regulations were still not published as of mid-2026**, so details and penalties are unclear; DIFC and ADGM free zones have their own data laws. Applies when the app processes data of people in the UAE. Say "the UAE law exists but its detailed rules aren't out yet; verify before relying on it".

For both: when an Egyptian app actually sells there, it's Regulated-level work with a local lawyer. Default advice: apply the same good practice (inventory, consent, deletion, breach plan) and flag the country.

Sources: Clyde & Co, "Enforcement of the Saudi PDP Law is live" (Mar 2026) · Baker McKenzie, Saudi breach notification guidance · Akin Gump, SDAIA proposed amendments · Morgan Lewis, "UAE establishes Federal Authority for AI and Data" (Jun 2026) · Chambers Data Protection 2026, UAE.

---

## 4. EU: GDPR (when an Egyptian app is in scope)

**When it applies (GDPR Article 3(2)):** a business with no EU establishment is covered when it **offers goods or services to people in the EU** (EU language or currency, shipping to the EU, EU marketing) or **monitors their behaviour** in the EU (tracking, profiling). A few EU visitors who find an Egyptian Arabic store by chance usually don't make it "targeting"; an English site selling to Germany does. Non-EU businesses in scope may need an **EU representative** (Article 27).

**Hosting in the EU doesn't bring GDPR by itself.** A non-EU business that is not otherwise subject to the GDPR doesn't become subject to it just because its processor (a VPS or cloud region in Frankfurt, say) is in the EU (EDPB Guidelines 3/2018 on territorial scope). The EU hosting **does** still count as a transfer of Egyptian users' data out of Egypt under the PDPL (section 1).

**What it requires, in short:**
- **Lawful basis** for each purpose (Article 6): contract (to deliver the order), legal obligation (invoices), legitimate interests (fraud prevention, basic security logs) or consent (marketing, non-essential cookies, ads).
- **Information** to people (Articles 13–14): who you are, purposes and bases, recipients, transfers, retention, rights, how to complain.
- **Rights:** access, rectification, erasure, restriction, portability, objection; answer **within one month** (extendable in some cases) (Article 12).
- **Processors** need a written contract with the Article 28 terms (a **DPA**); most providers publish one.
- **Breach:** notify the supervisory authority **within 72 hours** unless unlikely to result in a risk (Article 33); tell the people affected without undue delay when the risk is high (Article 34).
- **Transfers** out of the EU need a Chapter V basis (adequacy decision, Standard Contractual Clauses…). Egypt has no EU adequacy decision; for EU users' data, the providers' SCCs in their DPAs are the usual tool.
- **Records of processing (ROPA)** (Article 30) and **DPIA** for high-risk processing (Article 35). A DPO (Article 37) only for core large-scale monitoring or sensitive data.

## 5. EU: cookie consent (ePrivacy Directive Article 5(3) + GDPR consent)

- Storing or reading non-essential cookies, local storage, pixels or SDK identifiers needs **prior consent**; strictly necessary ones (login session, cart, security, the consent choice itself) don't.
- **No tracking before consent:** GA4, Meta Pixel, TikTok pixel, Hotjar, Clarity and similar load **after** opt-in (or run in a cookieless/consent mode that sends no identifiers; check the vendor's current docs).
- **Pre-ticked boxes are not consent** (GDPR recital 32; CJEU Planet49, C-673/17, 2019).
- **Reject as easy as accept:** the EDPB cookie banner taskforce report (January 2023) records that most EU authorities want a "reject all" option on the **first layer**; links instead of a reject button and misleading colours were flagged. Withdrawing must be as easy as giving consent (a "cookie settings" link in the footer).
- Keep a **consent record** (what was chosen, when, banner/policy version).
- The EU **Digital Omnibus** (proposed November 2025) would move cookie rules into the GDPR; as of June 2026 the Council text had dropped the core cookie changes and it was **still in negotiation, not in force**. Don't design around it.

Sources: GDPR (Regulation (EU) 2016/679) · EDPB Guidelines 3/2018 on the territorial scope of the GDPR (final version Nov 2019) · ePrivacy Directive 2002/58/EC · CJEU press release 125/19 on Planet49 (1 Oct 2019) · EDPB, Report of the work undertaken by the Cookie Banner Taskforce (17 Jan 2023) · CJEU C-673/17 Planet49 · European Parliament legislative train, Digital Omnibus; Usercentrics summary of the Council text (Jun 2026).

---

## 6. App stores (pointer only; `mobile-engineer` owns the forms)

- **Google Play:** apps that let users create an account must offer **account deletion inside the app and a web link** where users can request deletion without reinstalling; the link goes in the **Data safety** form; deleting the account must delete the associated data, and any data kept for legal/security reasons must be disclosed. The Data safety form must match what the app really collects and shares.
- **Apple (App Store Review Guideline 5.1.1(v)):** since 30 June 2022, apps that support account creation must let users **initiate account deletion within the app**; no phone/email-only flows outside regulated industries; tell the user if deletion takes time. An app with Sign in with Apple also revokes the user's Apple tokens when the account is deleted (`mobile-engineer` store-release).
- This skill gives the **data facts** (what is collected, shared, kept, deleted); `mobile-engineer` fills in the forms and builds the mobile UI.

Sources: Google Play Console Help, "Understanding Google Play's app account deletion requirements" · Android Developers Blog, "Giving people more control over their data" (Apr 2023) · Apple, "Offering account deletion in your app" and App Review guideline 5.1.1(v).

## 7. WhatsApp marketing (for pushback on bought lists)

WhatsApp Business Platform requires **opt-in before** business-initiated messages (marketing, utility, authentication) outside the 24-hour customer-service window; the business is responsible for getting opt-in in a way that complies with the law; users can block or report, which lowers the number's quality rating and can restrict or ban it. A bought list has no opt-in, so it breaks both the Egyptian PDPL marketing rules and WhatsApp's policy. Sources: Meta for Developers, "Get opt-in for WhatsApp"; WhatsApp Business Messaging Policy.
