# Claude Code skills

Twenty-one personal Claude Code skills that work as a set. Each folder is installed by copying it into `~/.claude/skills/`.

A typical order for a new feature: `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS or WhatsApp, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change.

| Skill | What it does |
|---|---|
| [`product-manager`](product-manager/README.md) | Turns an idea into a clear problem, one primary user and a small MVP; user stories with acceptance criteria, priorities, success metrics; pushes back on building everything at once. |
| [`speed-engineer`](speed-engineer/README.md) | Keeps apps fast under real users: indexes and N+1, pagination, images, caching, loading UX. Supports Postgres/Supabase, Prisma, Drizzle, MySQL, SQL Server, MongoDB. |
| [`system-designer`](system-designer/README.md) | Designs systems like a senior engineer: requirements and numbers first, simplest design that fits, trade-offs, scale path, ADRs. |
| [`security-engineer`](security-engineer/README.md) | Keeps apps from leaking users' data: access control/RLS, secrets, auth, input, webhooks. Triggers on security-sensitive work only. |
| [`ux-designer`](ux-designer/README.md) | Makes apps easy to use for real people: forms and validation (browser + server), translation and Arabic/RTL, accessibility, every screen size, upload and rate-limit messages, consistent design. |
| [`devops-engineer`](devops-engineer/README.md) | Gets apps online and keeps them running: hosting choice (PaaS, VPS, cloud), Docker, CI/CD, domains and HTTPS, server setup, secrets, monitoring, backups with a tested restore, cost. Sized by Ops level. |
| [`qa-engineer`](qa-engineer/README.md) | Tests that fail when the feature breaks: risk-first test plan, unit, integration against a real test DB, Playwright E2E, flaky tests, regression tests, manual QA checklists. Sized by Test level. |
| [`seo-engineer`](seo-engineer/README.md) | Gets public pages found in Google: indexing, robots and sitemaps, server rendering, metadata, canonical URLs, hreflang for Arabic/English, structured data, safe URL migrations. Sized by SEO level. |
| [`payments-engineer`](payments-engineer/README.md) | Gets money flows right: provider choice in Egypt (Paymob, Fawry, Kashier, cash on delivery) or abroad, server-side totals, verified webhooks, no double charges, refunds, subscriptions, reconciliation. Sized by Payments level. |
| [`analytics-engineer`](analytics-engineer/README.md) | Makes the numbers trustworthy: a short tracking plan tied to real metrics, one naming scheme, purchases and signups sent from the server, funnels, A/B test plumbing, no personal data in events, consent only where needed. Sized by Analytics level. |
| [`mobile-engineer`](mobile-engineer/README.md) | Builds and ships Expo / React Native apps: EAS builds and updates, signing, App Store and Google Play review rules, push notifications, offline use, secure token storage, nothing secret in the app. Sized by Mobile level. |
| [`ai-features-engineer`](ai-features-engineer/README.md) | Adds AI features safely and cheaply: chatbots, summaries, RAG over your documents, agents with tools; server-side keys, per-user limits and spend caps, prompt injection defense, tenant isolation in retrieval, evals. Sized by AI level. |
| [`notifications-engineer`](notifications-engineer/README.md) | Gets email, SMS and WhatsApp messages delivered and safe: SPF/DKIM/DMARC so mail stays out of spam, OTP limits against SMS bills exploding, sending through a queue with no duplicates, bounces, unsubscribe, Arabic RTL email. Sized by Messaging level. |
| [`search-engineer`](search-engineer/README.md) | Makes the search box inside the app find the right results, fast and safely: Arabic normalization (احمد finds أحمد), trigram and full-text indexes in Postgres, ranking, filters, debounce, and Meilisearch/Typesense/Algolia only when they're worth it, with safe keys and sync. Sized by Search level. |
| [`privacy-legal`](privacy-legal/README.md) | Handles personal data lawfully and writes the legal pages from the real code: data inventory, privacy policy, terms, returns and seller pages for stores, cookie banner rules, account deletion and export, retention, marketing consent and what the law requires after a leak, for Egypt (PDPL 151/2020, Consumer Protection Law), the Gulf and the EU. Drafts for a lawyer to review; never claims "compliant". Sized by Privacy level. |
| [`admin-dashboard`](admin-dashboard/README.md) | Builds and hardens the back office, sized to the team: staff sign-in with 2FA, a permission matrix checked on the server for every admin page, API and action, an append-only audit log of who changed what, user activity timelines, safe deletes and bulk edits, fast server-side tables, exports and KPIs in the business time zone. |
| [`store-engineer`](store-engineer/README.md) | Gets a store's selling logic right: prices and totals computed on the server, stock that can't oversell, coupons that can't be overused, shipping by governorate and couriers, order states with side effects once, cash on delivery, returns, VAT and invoices, safe Excel import. |
| [`booking-engineer`](booking-engineer/README.md) | Gets appointments and reservations right (clinics, salons, tutors, courts, tables): no double booking enforced by the database, slots built in Cairo time with summer time handled, working hours, breaks, holidays and Ramadan hours, holds with deposits, cancel and no-show rules, reminders at the right time. |
| [`erp-engineer`](erp-engineer/README.md) | Gets the back-office bookkeeping of business systems right (shops with branches, distributors, car dealers, pharmacies): every balance built from documents that are posted once and never edited, a lock date for closed months, customer and supplier statements, cheques that bounce, installments that add up, purchases, stock per branch and transfers, cost and profit, cash shifts and expenses, opening balances, and reports that match the accountant's. |
| [`production-debugger`](production-debugger/README.md) | Finds and fixes a bug seen on the live site and proves the fix live: reproduce first, check production really runs the fix (deploy, CDN and Next.js caches), compare production with local, read logs safely, find the change that caused it, smallest fix with a regression test, rollback or hotfix, clean up bad data. |
| [`code-quality`](code-quality/README.md) | Keeps an AI-built codebase easy to change: structure, duplication, types, error handling, dead code and unused packages, conventions, safe small refactors. Not a diff bug-hunter (that's the built-in `/code-review`). |

Install or update all twenty-one (PowerShell, from this folder):

```powershell
foreach ($n in "product-manager","system-designer","ux-designer","security-engineer","speed-engineer","qa-engineer","seo-engineer","devops-engineer","payments-engineer","analytics-engineer","mobile-engineer","ai-features-engineer","notifications-engineer","search-engineer","privacy-legal","admin-dashboard","store-engineer","booking-engineer","erp-engineer","production-debugger","code-quality") { Copy-Item -Recurse -Force ".\$n" "$HOME\.claude\skills\" }
```

Test results live in the `*-workspace/` folders, which are not committed.

## License

[MIT](LICENSE): free to use, copy, modify and share, including in commercial projects. Keep the copyright notice.
