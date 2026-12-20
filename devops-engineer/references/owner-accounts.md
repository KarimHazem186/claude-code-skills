# The owner's accounts: domain, access, spending limits, things that expire

Read this when setting up or reviewing a project that real customers use, when the user asks who should own the accounts, when a bill jumped overnight, or when something stopped working with no deploy to blame (an expired domain, card or token).

Everything here is **the owner's own step** in the provider's dashboard. You give the checklist; you never log in, never ask for passwords, recovery codes or card details, and never change billing for them. Menus, plan features and prices change: every item ends with "check the provider's current settings and pricing".

---

## 1. Domain: the one account that takes everything down with it

When the domain lapses, the site, the email sending domain, OAuth redirect URLs, payment callback URLs and app deep links all stop at once. A domain that is dropped can be bought by someone else, who then receives the password-reset emails for every account that used it.

Owner checklist (give it as numbered steps):

1. The domain is registered in the **business's name and account**, not the freelancer's or the developer's. If it isn't, ask the current holder to transfer it (registrar "change of owner" or an account-to-account push).
2. **Auto-renew on**, with a card that won't expire before the renewal date. For the main domain, renew for several years at once.
3. **Registrar lock (transfer lock) on**, and **2FA on** the registrar account.
4. The registrar's contact email is an inbox the owner reads (renewal and transfer warnings go there).
5. The expiry date goes in the runbook's "things that expire" table with a reminder 30 days before.

Check the registrar's current settings and pricing; some country domains (`.eg`, `.com.eg` and others) renew through a local registry with its own steps.

## 2. Every production account belongs to the business (bus factor)

The typical loss: a freelancer or the developer opened GitHub, Vercel, Supabase, Cloudflare, the registrar, Google Workspace, the payment provider and the store accounts under their own email. They leave, or the owner loses the phone with the 2FA app and has no recovery codes, and the business is locked out of its own production.

Owner checklist:

1. List every account production depends on: code host, hosting, database, DNS/registrar, email sending, payment provider, app stores, error tracking, the AI provider, the backup destination.
2. Each is **owned by a business email the owner controls** (e.g. `admin@example.com`, a shared mailbox, not a person's private email). Others are invited as members, not owners.
3. **2FA on** every one; prefer an authenticator app or a passkey over SMS.
4. **Recovery codes saved offline** (printed, or in a password manager the business owns), not only on one phone.
5. **A second owner or admin** added where the provider allows it, so one lost phone or one person leaving doesn't lock the business out.
6. Write the list in the runbook: account, owning email, 2FA yes/no, second admin, **where** the recovery codes are kept. Never the codes or passwords themselves.
7. When someone leaves: remove their access, rotate the secrets they could see (`security-engineer` for the code side), and update the list.
8. **The code is the business's too.** The repository lives in the business's GitHub (or GitLab) organization from day one, and a freelancer pushes every milestone there, not as zips or to a personal repo. Who owns the code and IP, and when ownership passes (e.g. on payment of each milestone), is written in the contract (a lawyer drafts it); a dispute over an unpaid milestone is then a contract question, not a lockout.

Check each provider's current team and ownership settings; some only allow one owner per plan.

## 3. Spending limits on usage-billed platforms (denial of wallet)

A bot hits an unauthenticated function, the image optimizer or a public bucket, or a render loop calls the API, and usage billing runs up overnight. Rate limits and auth fix the cause (`security-engineer`, `speed-engineer`); a cap stops the bill while you fix it.

Owner checklist, on day one:

| Platform | What to turn on (check the provider's current docs for what it actually does) |
|---|---|
| Vercel | Spend Management: a monthly amount, notifications, and the option to pause projects when it's reached |
| Netlify, Railway, Render, Fly.io | Their usage limits or billing alerts, where offered |
| Supabase | Keep the spend cap on (paid plans) unless the app truly needs overage; usage alerts |
| Firebase / Google Cloud, AWS, Azure | A **budget alert** emailed to the owner. A budget alerts; it does **not** stop spending on its own |
| Cloudflare | Billing notifications; know where "Under Attack" mode and the WAF rate limits are |
| AI providers | Monthly limit in the provider console (details in `ai-features-engineer`) |

Plus:
- Billing emails go to an inbox the owner reads.
- Know, before you need it, where the platform's attack/bot protection switch is (Vercel's attack challenge mode / firewall, Cloudflare's "Under Attack" mode).
- Public functions and image optimization have a rate limit or allowed sources set in the app (image domains/remote patterns list, auth on API routes).
- A cap that pauses the project is an outage you chose: set it above normal usage with headroom, and alert before it's reached.

Prices, limits and what each cap does change: check each provider's current settings and pricing.

## 4. Things that expire

Each is a silent outage with no deploy to blame. Keep this table in the runbook and give each line an owner who gets a reminder 30 days before:

| Item | Typical expiry | Where to renew |
|---|---|---|
| Domain | Yearly, or what was paid for | Registrar |
| The card on each billing account | Card expiry date | Each provider's billing page; when a card fails, some providers suspend or delete projects after a grace period |
| TLS certificate (only if not automatic) | 90 days (Let's Encrypt) or yearly | The proxy or provider; automatic renewal is the fix |
| Provider tokens with an expiry | Varies: temporary Meta/WhatsApp tokens, Google OAuth apps still in "Testing" status (refresh tokens expire quickly), personal access tokens | Use a long-lived token type where the provider offers one (e.g. a system-user token); check each provider's current docs |
| Apple certificates and provisioning profiles | Yearly (the APNs `.p8` auth key does not expire) | Apple Developer account (`mobile-engineer`) |
| Apple Developer / Google Play membership | Apple yearly | Store accounts |
| Plan quotas | Free-tier DB size, storage, monthly emails or function calls; free projects that pause when idle | The plan page; alert at 80% |

Check each provider's current docs for the real expiry and quota numbers.
