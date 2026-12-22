# Store release: accounts, testing, review, privacy forms, payments

Read this in Plan mode (release path and timeline), before a first submission, and in Fix mode when an app was rejected. Facts were checked in December 2026 against Apple's and Google's public pages and may change: **check the current App Review Guidelines, Play Console Help and policy pages before relying on any detail.** Never present a fee, deadline or rule as certain if you haven't seen it in the current official page.

---

## 1. Accounts and fees (the user's steps)

| Store | Account | Fee (check current pricing) | Notes |
|---|---|---|---|
| Google Play | Play Console developer account, **personal** or **organization** | One-time registration fee (reported as USD 25) | Identity verification; organization accounts need business details (often a D-U-N-S number; check current requirements). New personal accounts have the testing rule below |
| Apple App Store | Apple Developer Program, individual or organization | Yearly membership (reported as USD 99/year) | Organization enrollment needs a legal entity and a D-U-N-S number; individual accounts show the person's name as the seller |
| Expo / EAS | Expo account | Free plan with a monthly build quota; paid plans for more/faster builds | Check expo.dev/pricing |

Identity checks can take days. Start them before the code is "done". Never ask for passwords or 2FA codes; the user signs in.

## 2. Google Play

**Testing rule for new personal accounts (official Play Console Help):** personal developer accounts created after 13 November 2023 must run a **closed test with at least 12 testers who stayed opted in for at least 14 continuous days** before they can apply for production access. Practical advice:
- Recruit more than 12 (people drop out), real people with Android phones and Google accounts; share the opt-in link.
- Testers should actually open and use the app during the 14 days; Google asks questions about the test when you apply. Push a couple of updates during the test.
- Whether organization accounts are exempt is commonly reported but **check current Play Console Help** before telling the user.
- Put this on the timeline: first production release ≈ account verification + 14+ days of testing + review.

Other Play requirements:
- **Target API level:** new apps and updates must target a recent Android API level (in 2026: Android 16 / API 36 for new apps and updates from 31 Aug 2026; check current page). Recent Expo SDKs set this; old SDKs may block uploads, so upgrade the SDK. After the bump, check fixed bottom buttons under edge-to-edge (reliability.md §6).
- **16 KB memory page size:** apps targeting Android 15+ must support 16 KB page sizes (check the current Play page for dates). Recent Expo SDKs comply; if Play Console flags it, the cause is usually an old native library or a prebuilt `.so`: upgrade that library.
- **Photo and video permissions:** apps that need photos only once or occasionally (a profile picture, a receipt) must use the system photo picker and must not declare `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`; only apps whose core purpose needs broad gallery access may, with a declaration (check current policy wording). Use `expo-image-picker` (on recent versions it opens the Android photo picker; check its docs), add the two permissions to `android.blockedPermissions` unless the gallery is core, and check the permissions of a preview build (Play Console → App bundle explorer, or `aapt dump permissions app.apk`), because libraries such as media-library can add them.
- **AAB** (Android App Bundle) for new apps; Play App Signing.
- **Data safety form** (App content): what data the app and its SDKs collect/share, encryption in transit, deletion. Must match reality, including analytics and crash SDKs.
- **Account deletion:** if users can create an account in the app, provide (a) a way to request deletion inside the app (or an in-app link to the web page) and (b) a **web page** where users can request deletion without reinstalling, entered in the Data safety form. Disclose any data kept for legal/fraud reasons.
- Privacy policy URL, content rating questionnaire, target audience (children → extra rules), ads declaration, sensitive permissions declarations (background location, SMS, call log, all-files access, exact alarms: each needs a reason form or is restricted).
- Tracks: internal testing (quick, small group) → closed → open → production; staged rollout percentage for production.

## 3. Apple App Store

Most common first-submission rejections and what to do:

| Guideline (check current text) | What it means | Fix |
|---|---|---|
| **5.1.1(v) Account deletion** | Apps that support account creation must let users **initiate deletion inside the app**. Deletion needn't be instant, but must not be needlessly hard; for non-regulated apps don't force email/phone/support flows | Settings → Delete account → confirm → server deletes the data and auth user (or schedules it and says when) → sign out. Mention where it is in review notes |
| **5.1.1 Purpose strings** | Permission texts must explain clearly why the data is needed | Specific `NS…UsageDescription` per permission, e.g. "Used to scan the QR code on your table to open its menu" |
| **2.1 App completeness / demo account** | Reviewer couldn't log in, crashed, placeholder content | Working demo account (and OTP bypass for that account only, if phone login) in review notes; backend live; no "coming soon" screens |
| **4.8 Login services** | Third-party login (Google/Facebook) needs an equivalent option that limits data to name/email, allows a private email, no ad tracking without consent; Sign in with Apple meets it | Add Sign in with Apple (or confirm your email login qualifies; check current text) |
| **3.1.1 In-app purchase** | Digital content/features used in the app must use Apple IAP (country rules vary) | See section 5 |
| **4.2 Minimum functionality** | A wrapped website with nothing app-like | Real native value (offline, push, device features), or ship as a PWA |
| **5.1.2 / App privacy** | Privacy labels must match what the app and SDKs collect; tracking needs App Tracking Transparency | Fill App Privacy in App Store Connect honestly; ATT prompt only if you track across apps |

- TestFlight: internal testers immediately; external testers after a light beta review.
- Replying to a rejection: fix, submit a new build if native/config changed (purpose strings are native config), and reply in App Store Connect saying exactly what changed and where to find it (e.g. "Settings → Account → Delete account").
- **Sign in with Apple and account deletion:** apps that offer Sign in with Apple must also revoke the user's Apple tokens when the account is deleted (Apple's REST "revoke tokens" endpoint), or the review can fail under 5.1.1(v) and the user's Apple ID still lists the app. The server needs the user's Apple refresh token (from exchanging the authorization code at sign-in) and a client secret JWT signed with your Sign in with Apple key; the delete function calls revoke **before** deleting the auth user. Supabase and other auth providers may not do this for you: check their current docs and add it to the delete function by hand if needed.
- Privacy manifests and required-reason APIs: Expo and most libraries ship their own; if Apple emails about missing reasons, update the SDK/libraries or add the reasons per current Expo docs.

## 4. Store listing basics

Name, short and full description (Arabic and English listings if both audiences), screenshots for required device sizes, app icon, feature graphic (Play), privacy policy URL, support URL/email, category, content rating. Copy and screenshots are `ux-designer`'s; you make sure they exist before submission.

## 5. Payments inside the app

- **Digital goods and features used inside the app** (premium plan, coins, unlocking content, subscriptions): generally must use **Apple In-App Purchase / Google Play Billing**. Store commission applies (reduced-rate programs exist for small developers; check current rates).
- **Physical goods and real-world services** (food delivery, rides, bookings, products shipped): use a normal gateway (Paymob, Fawry, Kashier, COD). Store billing is not used for these.
- **External purchase links and alternative billing** are allowed in some countries (e.g. US storefront changes in 2025, EU programs) with different terms and fees; they don't automatically apply to Egypt. **Check current store rules for each storefront.**
- RevenueCat or similar can wrap IAP for both stores (check its pricing). Receipts/entitlements are verified server-side; the money flow belongs to `payments-engineer`.

## 6. Egypt notes

- Most Egyptian users are on Android; Google Play first is a common, cheaper start. iOS users matter more for higher-income audiences.
- Collecting personal data is subject to Egypt's Personal Data Protection Law (Law 151 of 2020): **check legal requirements** for consent, privacy policy and data location; don't cite articles.
- Phone OTP via SMS costs money per message and is a fraud target; rate-limit it (`security-engineer`).

## 7. Pre-submission checklist

- [ ] Bundle id / package final; version and build number raised
- [ ] Production profile: HTTPS API, no secrets, no dev menus or test buttons
- [ ] Demo account works; backend in production mode
- [ ] Account deletion in the app (and web page for Play)
- [ ] Specific purpose string for every permission used; unused permissions removed
- [ ] Privacy policy URL; App Privacy / Data safety answers match SDKs and data
- [ ] Play: closed test 12+ testers × 14 days done (new personal account); target API level OK; no Play Console 16 KB warning; no `READ_MEDIA_*` unless the gallery is core
- [ ] Apple: Sign in with Apple or equivalent if third-party login (and its tokens revoked on account deletion); no IAP rule problem
- [ ] Crash-free on a real Android and iPhone; screenshots and listing in each language
