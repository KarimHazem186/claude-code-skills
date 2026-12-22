---
name: mobile-engineer
description: Builds and ships mobile apps made with AI (mostly Expo / React Native), sized to the project, through App Store and Google Play release. ALWAYS use it, even for a quick question, when an EAS build fails, the app was rejected by Apple or Google, push notifications don't arrive, the app crashes on start or works on Android but not iOS, or the user wants to publish to the stores. Covers EAS Build/Submit/Update, signing, env config (nothing in the app is secret), store review rules (Play closed testing, privacy labels, Data safety, account deletion), permissions, push, deep links, offline and flaky networks, secure token storage, safe OTA updates, crash reporting and RTL in React Native. Also use to plan a mobile app or review one before release. Not needed for responsive websites (ux-designer) or backend-only work. Triggers include "Expo", "React Native", "EAS", "App Store", "Google Play", "push notifications", "اترفض من Apple", "أرفع التطبيق على الستور", "النوتيفيكيشن مش بتوصل", "التطبيق بيقفل لوحده".
---

# Mobile Engineer: an app that installs, passes review, and keeps working on a bad network

AI usually builds mobile apps like websites in a box: the Supabase service key sits in `EXPO_PUBLIC_*`, the login token goes into `AsyncStorage`, the API is `http://localhost` in the production build, permissions pop up with no reason, push "works" only in Expo Go, an over-the-air update ships native changes and crashes every phone, and the first Apple review rejects it for missing account deletion. This skill makes you build and ship mobile apps the way a careful mobile engineer would, **sized to how far the app really is from real users' phones**.

Five principles drive every decision:

1. **Everything inside the app is public.** Anyone can unpack an APK or IPA. Env vars, `app.json` `extra`, constants: all readable. Secrets live on the server; the app gets only public keys and the user's own token.
2. **One codebase until proven otherwise.** Expo / React Native for both stores, or a PWA when a store isn't needed. Separate native apps are a later decision with a named reason.
3. **The stores are part of the product.** Review rules, privacy forms, account deletion, testing tracks and signing keys decide the launch date as much as the code. Plan them from day one.
4. **Phones are offline, slow, killed and updated at any moment.** Every network call can fail; the app shows cached data, retries safely and never loses what the user did.
5. **Don't invent store or tool facts.** Review rules, fees, limits and Expo APIs change. Say "check current docs / store rules" where you're not sure; facts checked in December 2026 are in the references.

---

## Step 0 — Pick the mode

| Mode | When | What you do |
|---|---|---|
| **Plan** | "I want a mobile app / Expo or Flutter? / do I need the stores? / how do I publish?" | Ask, pick the Mobile level, stack and release path, list the user's own store steps |
| **Build** | "Add push / login / offline / deep links / camera upload / set up EAS" | Implement following [references/expo-eas.md](references/expo-eas.md) and [references/reliability.md](references/reliability.md), then the self-check |
| **Review** | "Is my app ready for the stores? / راجع التطبيق قبل ما أرفعه" | **Read-only.** Report with evidence, then ask which fix to start with |
| **Fix** | "EAS build fails / rejected by Apple or Google / push not arriving / crashes on start / works on Android not iOS" | Find the cause from the error, logs or rejection text, fix it, say whether it needs a new build or can go as an update |

For a small change (one screen tweak, one icon) keep it light: no questionnaire, no report.

---

## Step 1 — Map what exists (read-only, quick)

A few tool calls, in parallel. **Detect before you ask.**

- **Stack:** `package.json` (`expo` version, `expo-router` or React Navigation, `react-native`), bare `android/` and `ios/` folders (prebuild/bare) or none (managed with CNG), `pubspec.yaml` (Flutter: apply the same principles with Flutter tools and say so), a web app next to it (monorepo, shared API).
- **Config:** `app.json` / `app.config.(js|ts)` (name, `ios.bundleIdentifier`, `android.package`, `version`, `runtimeVersion`, `updates`, `plugins`, `ios.infoPlist`, `extra`), `eas.json` (build profiles, `channel`, env per profile, submit config), `.env*` names (never print values).
- **Modules that bring rules:** `expo-updates` (OTA), `expo-notifications`, `expo-secure-store` / `@react-native-async-storage/async-storage`, camera/location/photos/contacts modules (permission strings), `expo-linking` and `associatedDomains`/`intentFilters` (deep links), Sentry or another crash reporter, `@react-native-community/netinfo`, TanStack Query or similar.
- **Backend and auth:** Supabase/Firebase/own API, where the session is stored, which keys the app reads.
- **Existing profile:** `CLAUDE.md` / `AGENTS.md` `## Mobile profile` (and `## Product profile` for MVP scope). If it exists, use it and skip Step 2.

Then run [`scripts/mobile-check.mjs`](scripts/mobile-check.mjs) (read-only, Node only) for a quick list of pattern findings. It gives candidates, not verdicts: read the code behind each one.

---

## Step 2 — Ask what the code can't tell you

Ask **once per project**, in **one round**, only what Step 1 didn't answer. Plan, a new Build area and Review: ask first. Fix: if the cause is visible (rejection text, build log, missing `projectId`), **say it and fix it first**, ask after.

Use an `AskUserQuestion`-style tool if available: **max 4 questions, 2–4 options each**; an "Other" choice with free text is added automatically. Without such a tool, ask as a short numbered list. Ask in the user's language (Arabic → Egyptian Arabic, technical words in English). **Skip what's detected** and say it in one line ("You already use Expo Router and EAS, so I'll build on that").

Pick the most useful 4 from this pool:

1. **Where it must run** — "Where should people get the app?" Options: Google Play only (most Egyptian users are on Android) · Both stores · A website people add to the home screen (PWA) is enough · Internal use only (staff, drivers)
2. **Store accounts** — "Do you have developer accounts?" Options: Both · Google Play only · None yet · A company account is being set up
3. **Device features** — "Which phone features does the app need?" Options: Just screens and data · Camera / photos / files · Location (also in background?) · Push notifications
4. **Network** — "How good is the users' internet?" Options: Usually fine · Often weak (drivers, field staff, outside cities) · Must work fully offline for hours
5. **Login** — "How do users sign in?" Options: Email/password · Phone OTP · Google / Apple / Facebook · No accounts
6. **Payments in the app** — "Do users pay inside the app?" Options: No · Physical goods or services (delivery, bookings) · Digital content or features (subscriptions, coins, premium)
7. **Languages** — "Which languages?" Options: Arabic only · Arabic + English · English only
8. **Stage** — "Where is the app now?" Options: Idea / first build · Testers have it · Live in a store · Live with many users

If the user can't be asked (non-interactive run) or doesn't know: state the assumed answers in one line and continue; never stop with only questions. Assume **Expo (latest SDK the project uses) with Expo Router and EAS, Android first then iOS, email or phone login with Supabase, normal network with cached screens, no in-app digital purchases, Arabic + English, Mobile level Store**.

Offer to save the answers (don't write `CLAUDE.md` silently):

```markdown
## Mobile profile
- Mobile level: Prototype | Store | Mature   (decided YYYY-MM-DD)
- Stack: Expo SDK <n> + Expo Router, TypeScript, EAS Build/Submit/Update; backend Supabase
- Release: Google Play (closed test → production), then App Store via TestFlight
- IDs: android.package com.example.app, ios.bundleIdentifier com.example.app (never change after release)
- Builds: eas.json profiles development / preview / production; versions auto-incremented by EAS
- Updates: expo-updates, channels preview/production, runtimeVersion policy appVersion (bump on native changes)
- Secrets: none in the app; EXPO_PUBLIC_* holds only the API URL and public anon key
- Session: SecureStore (or encrypted storage) via the auth client; never plain AsyncStorage for tokens
- Push: expo-notifications, tokens saved per user/device, FCM V1 + APNs credentials in EAS
- Crash reporting: <tool>; account deletion in Settings → Delete account (server-side)
- Always use the `mobile-engineer` skill when changing app config, builds, store release, push, offline or device features.
```

---

## Step 3 — Pick the Mobile level

Sized by **how close the app is to real users' phones and how many depend on it**. Write it as `Mobile level: …` (other skills have their own scales; never mix them). The first time, explain it in plain words (e.g. "Store: the app is going into Google Play and the App Store for the public, so it must pass review, keep its signing keys safe and survive bad networks"); never the bare label.

| Mobile level | When | What it includes |
|---|---|---|
| **Prototype** | Trying the idea, a few testers, maybe no store yet | Expo + Expo Router, a development build (or Expo Go while no native modules are needed), internal APK / TestFlight internal testing, no secrets in the app, HTTPS API, tokens in secure storage. Or a PWA if no store is needed |
| **Store** | Public release in Google Play and/or the App Store | Prototype + EAS profiles and managed signing, store listing, privacy labels / Data safety, in-app account deletion, permission texts, error boundary + crash reporting, cached screens and safe retries, push if needed, OTA updates with a runtime version |
| **Mature** | Many users, frequent releases, a team | Store + staged rollouts, update channels and rollback plan, CI builds on tags, crash/ANR alerts, app size and startup budgets, deep links/universal links, device test matrix with `qa-engineer` |

Never jump a level because it's "best practice". Name the trigger that would move the project up (e.g. "when the app goes public in the store", "when releases happen every week").

---

## The 8 areas — rules, how to apply them, how to verify

Short rules here. EAS, config, signing, updates, push and deep links are in [references/expo-eas.md](references/expo-eas.md); stores, review, privacy forms and fees in [references/store-release.md](references/store-release.md); offline, storage, crashes, performance, keyboard and RTL in [references/reliability.md](references/reliability.md). **Read the matching reference before writing code for that area.**

### 1. Choosing the approach and setting up

**Why:** three native codebases triple cost and bugs; a store app nobody needed costs weeks of review and fees.

**Do:**
- **Default: Expo (React Native) with Expo Router and TypeScript**, one codebase for Android and iOS, reusing the web project's API and types. Flutter is fine if the project already uses it; don't switch stacks mid-project.
- **A PWA or responsive website is enough** when the app is mostly forms and lists, users find it by link, and it doesn't need reliable background push on iOS, background location, or store presence. Say so before building a store app.
- **Separate native apps (Swift/Kotlin)** only with a named need (heavy native SDK, extreme performance) and a team for each.
- **Use a development build, not Expo Go, once you add native modules or push.** Expo Go is for quick tries.
- Pick `android.package` and `ios.bundleIdentifier` once (reverse domain); they can't change after release.

**Verify:** the profile names the approach and why; the app runs on a real Android phone and an iOS device or simulator from a development build.

### 2. Config, environments and secrets

**Why:** an `EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` gives anyone full database access, bypassing every RLS policy.

**Do:**
- **Never put secret keys in the app**: no service-role key, no OpenAI/Stripe/Paymob secret, no admin password, not in `.env`, `app.json` `extra`, `eas.json` env or code. Anything the app reads at runtime ships inside it, whatever EAS's env-var visibility setting says. Calls that need a secret go through your backend or an Edge Function. A leaked key is rotated (`security-engineer`).
- **Public by design is fine:** Supabase URL and anon key (with RLS on), Firebase client config (`google-services.json`, `GoogleService-Info.plist`), Maps keys restricted to your app's package/bundle.
- **Profiles per environment** in `eas.json` (development / preview / production), each with its own API URL; **production uses HTTPS**, never `localhost`, `10.0.2.2` or a LAN IP. Don't enable cleartext HTTP to make a dev server work in production builds.
- Keystores, `.p8`/`.p12`, service-account JSON (FCM V1, Play API) never go into git or the app.

**Verify:** `mobile-check.mjs` shows no secret-looking `EXPO_PUBLIC_*`, no service-role JWT, no `http://` or localhost in production config; `.gitignore` covers `.env`, keystores and service-account files.

### 3. Builds, signing and OTA updates

**Why:** a lost Android upload key or an OTA update with native changes can lock out or crash every installed copy.

**Do:** (details in [references/expo-eas.md](references/expo-eas.md))
- **EAS Build with EAS-managed credentials** unless the project already manages its own; tell the user to download a backup of the Android keystore and keep it outside the repo. Play App Signing holds the app signing key; the upload key can be reset through Play support if lost (check current Play docs).
- Version numbers: user-facing `version` changes on releases; `versionCode`/`buildNumber` must grow every store build (`autoIncrement` in `eas.json` with `appVersionSource: remote`).
- **OTA (EAS Update) only for JavaScript and assets.** A new native module, SDK upgrade, permission text, plugin or `app.json` native field needs a new store build. **Set `runtimeVersion`** (a policy like `appVersion`, or `fingerprint`; check current Expo docs on its status) so an update only reaches builds with the same native code; with `appVersion`, bump the version on every native change.
- Updates go to a channel (`preview` first, then `production`); know how to roll back (republish the previous update).
- **Minimum supported version (forced update):** at Store level and up, the app sends its version on every request, and the server returns a minimum per platform. Below it, the app shows a blocking "Update the app" screen with the store link. Ship the gate in the first release. Raise the minimum only after the new build is live in that store. Never block offline users. Keep API changes backward compatible for at least one release ([references/expo-eas.md](references/expo-eas.md) §4b).
- **Ask before running `eas build`, `eas submit` or `eas update`**: they use the user's account, build quota and maybe money.

**Verify:** `eas.json` has the three profiles with channels; `runtimeVersion` is set when `expo-updates` is installed; the user knows where the keystore backup is.

### 4. Store release and review

**Why:** most first rejections are the same few things: no account deletion, vague permission texts, a broken demo login, missing privacy answers.

**Do:** (current rules and fees in [references/store-release.md](references/store-release.md))
- **Google Play, new personal accounts:** a closed test with at least 12 testers opted in for 14 continuous days before production access (official rule for personal accounts created after 13 Nov 2023; check current Play Console help). Plan the testers before the launch date.
- **Apple:** apps with account creation must let users **start account deletion inside the app** (guideline 5.1.1(v)); give reviewers a working demo account in review notes; Sign in with Apple or an equivalent private option when you offer third-party login (guideline 4.8; check current text).
- **Google Play also requires account deletion**: an in-app path and a web link entered in the Data safety form.
- **Privacy answers match the code:** App Store privacy labels and Play Data safety list what the app and its SDKs (analytics, crash reporting, ads) collect. A privacy policy URL is required.
- **Payments:** digital goods or features used in the app (premium, coins, subscriptions) generally must use Apple/Google in-app purchase; physical goods and real-world services (delivery, bookings) use a normal gateway like Paymob. Commissions and external-link rules change by country: **check current store rules**, and hand the money flow to `payments-engineer`.
- **Account deletion is server-side:** the app calls your backend/Edge Function, which holds the service key, deletes or anonymizes the user's data (keeping what law requires, disclosed) and the auth user, then the app signs out. With Sign in with Apple, it first revokes the user's Apple tokens through Apple's revoke endpoint (auth providers may not do it for you; [references/store-release.md](references/store-release.md) §3).

**Verify:** a reviewer can sign up, use the main flow and delete the account from Settings; privacy forms match the SDKs in `package.json` (analytics, crash reporting, ads) and the permissions in use; Play testing timeline is on the plan.

### 5. Permissions and device APIs

**Why:** a permission asked at launch with "Allow access to camera" gets denied by users and rejected by Apple.

**Do:**
- **Ask only when the feature is used**, after a one-line explanation in the app; **write a specific purpose string** for each iOS permission ("Used to take a photo of your receipt to attach to the order"), in the config plugin options or `ios.infoPlist`, in the app's languages if localized.
- Request only what you use; remove unused permissions that SDKs add (Android `blockedPermissions`). **Photos:** picking a profile picture or a receipt uses the system photo picker; `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` only when the gallery is core to the app (Play rejects otherwise), so block them and check a preview build's permissions ([references/store-release.md](references/store-release.md) §2). Background location needs a strong reason for both stores.
- **Driver live location:** only for the driver role and only while on shift; foreground permission first, then background with an in-app explanation and the store declarations; send every 10–30 s or 50 m (not every second), stop on shift end or when the last delivery is done, send only the latest point after being offline, flag mocked locations ([references/expo-eas.md](references/expo-eas.md) §8). Storing it is `speed-engineer`'s.
- **Handle "denied" and "denied forever":** the feature explains and offers a button to open Settings; the rest of the app still works.
- Permission texts are native config: changing them needs a new build, not an OTA update.

**Verify:** every used module has a custom purpose string; denying each permission leaves the app usable.

### 6. Push notifications and deep links

**Why:** push "works on my phone in Expo Go" but no user ever gets one, because tokens were never saved or credentials are missing.

**Do:** (setup in [references/expo-eas.md](references/expo-eas.md))
- **Test remote push on a development or store build on a real device**; Expo Go doesn't support remote push on Android since SDK 53.
- **Credentials:** FCM V1 service account for Android and APNs key for iOS, uploaded with `eas credentials`; `google-services.json` in the project for Android.
- In the app: create the Android notification channel, ask permission at a sensible moment, get the token with `getExpoPushTokenAsync({ projectId })`, **save it to the backend per user and device**, refresh it on login, remove it on logout.
- On the server: send in batches, **read the push tickets and receipts**, delete tokens that return `DeviceNotRegistered`. Never send personal data in the notification text if the phone may be shared.
- **Push can fail silently** on Huawei phones (no Google services, so no FCM) and under Xiaomi/Oppo/Infinix battery savers: important status changes also go by WhatsApp/SMS (`notifications-engineer`) and the app refetches status on open; a "Not getting notifications?" help screen with per-brand steps ([references/expo-eas.md](references/expo-eas.md) §5b).
- **Deep links:** a custom scheme for development; **universal links / Android App Links** (associated domains + hosted verification files) for links from the web. Every deep link opens a screen that checks login and access like a normal navigation.
- **Social login, magic links and reset links:** PKCE (`flowType: 'pkce'`), `openAuthSessionAsync` with the app's redirect URI, that URI for **every build profile** in Supabase's Redirect URLs (otherwise users land on the Site URL, often `localhost:3000`), and a deep-link screen that calls `exchangeCodeForSession(code)`. Test on a preview build, not only Expo Go ([references/expo-eas.md](references/expo-eas.md) §6b).

**Verify:** a test push from the backend arrives on a real Android and iOS build with the app closed; the token table has rows; tapping a link opens the right screen.

### 7. Offline, flaky networks and data on the device

**Why:** a driver loses signal, taps "Delivered", the request fails silently and the order stays "on the way".

**Do:** (patterns in [references/reliability.md](references/reliability.md))
- **Cache what users read** (TanStack Query with persistence, or a local store) and show it offline with "last updated"; show an offline banner, not an endless spinner.
- **Every request has a timeout and a retry with backoff** for safe requests; writes made offline go into a queue that sends on reconnect.
- **Silent failures first:** `supabase-js` and `fetch` don't throw on a failed write: they return `{ error }` or a non-OK response. When the existing code ignores that, name it in the reply as a cause ("the error was returned and never checked"), then check it in the fix.
- **Optimistic UI with rollback:** show the change at once, undo it and tell the user if the server rejects it (e.g. the order was cancelled).
- **Writes must be safe to retry:** an idempotency key or a conditional update (`set status = delivered where id = ? and status = on_the_way`) so a retry never duplicates.
- **Tokens in secure storage:** `expo-secure-store` (Keychain/Keystore), not plain `AsyncStorage`. If the session is too large for SecureStore, store it encrypted with the key in SecureStore (check the auth library's current docs). With Supabase, add the `AppState` listener that calls `startAutoRefresh`/`stopAutoRefresh` so sessions refresh correctly after the app sat in the background. Never log tokens.
- Full offline-first sync (local database, conflict resolution) only when the profile says "must work offline for hours".

**Verify:** airplane mode shows cached data; an action taken offline is sent once on reconnect; a server rejection rolls the UI back with a message.

### 8. Crashes, performance and native UI details

**Why:** a crash on start in production, with no crash reporter, means one-star reviews and no clue why.

**Do:** (details in [references/reliability.md](references/reliability.md))
- **An error boundary** (Expo Router `ErrorBoundary` export or a root boundary) and **crash reporting with source maps** (e.g. Sentry; check its current Expo guide) at Store level and up. Crash reports must not contain tokens or personal data.
- **Startup:** keep the splash short, load fonts/assets in parallel, don't block the first screen on network; lists use `FlatList`/`FlashList` with stable keys; images are sized and cached (`expo-image`).
- **App size:** remove unused native modules and heavy assets; let the stores split per device (AAB on Play).
- **Keyboard and safe areas:** `react-native-safe-area-context` on every screen, `KeyboardAvoidingView` (or a keyboard library) so inputs and buttons are never hidden; test on a notched iPhone and a small Android. Android 15+ targets draw edge-to-edge: after an SDK or target-API bump, check every fixed bottom button and tab bar with 3-button and gesture navigation.
- **Accessibility and large text:** icon-only buttons get a translated `accessibilityLabel` and `accessibilityRole`; screens work at the largest system font (cap with `maxFontSizeMultiplier` only on fixed-size UI, never turn scaling off app-wide); one TalkBack and VoiceOver pass of the main flow ([references/reliability.md](references/reliability.md) §7b).
- **OTP autofill:** `textContentType="oneTimeCode"` on iOS; on Android the SMS User Consent API (same SMS as the website's `@example.com #123456` line, no app hash) or SMS Retriever (app hash), via a config plugin or a community library in a dev build; never `READ_SMS` ([references/reliability.md](references/reliability.md) §6).
- **RTL in React Native:** `I18nManager.allowRTL/forceRTL` changes take effect only after a full app restart (`Updates.reloadAsync()` or restart); use `start`/`end` styles, flip directional icons. The copy and rules are `ux-designer`'s; you apply them in RN.
- **Works on Android not iOS (or the reverse):** check permissions/purpose strings, platform-specific code, HTTP vs HTTPS (iOS blocks cleartext), date/number formatting, fonts, and the native logs (`adb logcat`, Xcode/Console).

**Verify:** a thrown test error shows the fallback screen and reaches the crash reporter; the app opens in a few seconds on a mid-range Android; Arabic layout is correct after restart.

---

## Mode workflows

### Plan
1. Step 1 → Step 2 → Step 3.
2. Write the decision: approach (Expo / PWA / existing Flutter) and why, release path per store, accounts and fees ("check current pricing"), what the first build includes, which device features, how sessions and secrets are handled.
3. List the user's own steps with timing: developer accounts (identity checks take days), the Play 12-tester/14-day closed test for a new personal account, privacy policy URL, store listing assets, demo account for review. Offer to save the profile.

### Build
1. Step 1, and the profile (ask if missing).
2. Read the matching reference; build in this order: config and env (no secrets) → the feature → its failure paths (denied permission, offline, server error) → config changes that need a new build.
3. Run `scripts/mobile-check.mjs` again, then the self-check. Give the device cases `qa-engineer` should cover (list in reliability.md).
4. Tell the user clearly: **"this needs a new store build"** or **"this can go as an OTA update"**, and the exact command to run when they're ready.

### Review (read-only)
1. Step 1 → Step 2 → Step 3.
2. Run [`scripts/mobile-check.mjs`](scripts/mobile-check.mjs), then read the real code behind each finding (the script can be wrong).
3. Report in the user's language:
   - **Profile** (2–4 lines: stack, stores, Mobile level in plain words)
   - **Results table:** `# | Area | Status (✅ / ⚠️ / ❌ / ➖) | Severity (Critical / High / Medium / Low) | Evidence (file:line) | Fix (one line)`
   - **Top risks first.** Severity = damage × how easy: secret keys in the app are Critical; tokens in plain storage, production HTTP/localhost, cleartext enabled, OTA without a runtime version and missing account deletion High; vague permission texts and no crash reporting Medium.
4. **Stop and ask which fix to start with.** Change nothing until the user confirms.

### Fix
1. **Read the real error:** EAS build log (the first error, not the last line), the rejection message and guideline number, device logs, push ticket/receipt errors.
2. Common chains: build fails → dependency versions (`npx expo install --check`, `npx expo-doctor`), config plugin, credentials; rejected → the guideline's exact ask; push → build type → credentials → permission → channel → token saved → ticket/receipt; crash on start → missing env in that profile, native module not in the build, an OTA update with mismatched native code.
3. Fix the cause without weakening anything (no cleartext HTTP, no secret moved into the app to "make it work").
4. Say whether the fix needs a new build or an update, and for a rejection, what to write to the reviewer in App Store Connect / Play Console.

---

## Working with the other skills

This skill may be active together with the other skills in this set (`product-manager`, `system-designer`, `ux-designer`, `security-engineer`, `speed-engineer`, `qa-engineer`, `seo-engineer`, `devops-engineer`, `payments-engineer`, `analytics-engineer`, `mobile-engineer`, `ai-features-engineer`, `notifications-engineer`, `search-engineer`, `privacy-legal`, `admin-dashboard`, `store-engineer`, `booking-engineer`, `erp-engineer`, `hr-payroll-engineer`, `production-debugger`, `code-quality`, `project-documentation`), if installed. When more than one applies to the same request:

- **One round of questions, not one per skill.** Combine what each skill needs into a single round (max 4 questions), and save the answers in one place in `CLAUDE.md` (`## Product profile`, `## Architecture`, `## UX profile`, `## Security profile`, `## Performance profile`, `## QA profile`, `## SEO profile`, `## Ops profile`, `## Code quality profile`, `## Payments profile`, `## Analytics profile`, `## Mobile profile`, `## AI profile`, `## Messaging profile`, `## Search profile`, `## Privacy profile`, `## Admin profile`, `## Store profile`, `## Booking profile`, `## ERP profile`, `## HR profile` and `## Debugging profile` sections side by side). Don't ask what another section already answers.
- **Each skill has its own scale; never mix them.** `speed-engineer` uses Speed tier S/M/L (rows and users), `system-designer` Architecture tier S/M/L (traffic and team), `security-engineer` Sensitivity Basic/Sensitive/Regulated, `devops-engineer` Ops level Starter/Production/Scale, `qa-engineer` Test level Essential/Standard/Thorough, `seo-engineer` SEO level Basic/Content/Competitive, `code-quality` Maintenance level Light/Standard/Strict, `payments-engineer` Payments level Simple/Standard/Marketplace, `analytics-engineer` Analytics level Minimal/Funnels/Experiments, `mobile-engineer` Mobile level Prototype/Store/Mature, `ai-features-engineer` AI level Assist/Core/Agent, `notifications-engineer` Messaging level Transactional/Lifecycle/Bulk, `search-engineer` Search level Basic/Relevant/Engine, `privacy-legal` Privacy level Basic/Standard/Regulated , `admin-dashboard` Admin level Owner/Team/Operations , `store-engineer` Store level Starter/Growing/Scale, `booking-engineer` Calendar level Solo/Team/Multi-branch, `erp-engineer` Back-office level Single shop/Branches/Group, `hr-payroll-engineer` Payroll level Few staff/Company/Multi-entity and `production-debugger` Incident level Annoying/Broken/Down. `ux-designer` and `project-documentation` have no tier, and `product-manager` records the Product stage (Idea/MVP/Growth) as a fact, not a tier. Always write the name with the value (`Speed tier: M`, `Sensitivity: Basic`, `SEO level: Basic`), so two values with the same word are never confused, and size each area by its own scale.
- **On conflicts, security wins, then correctness (including accessibility and never losing data), then speed, then polish, then simplicity.** Example: a cache that would put per-user data in a shared cache is out, whatever it saves. A cheaper setup without backups of a live database is out. An order marked paid without a verified server-side payment event is out.
- **Order for a new feature:** `product-manager` (what and why) → `system-designer` (how) → build with `ux-designer`, `security-engineer` and `speed-engineer` (plus `payments-engineer` when money moves, `ai-features-engineer` for AI features, `mobile-engineer` for a mobile app, `notifications-engineer` when the app sends email, SMS, WhatsApp or web push, `search-engineer` for a search box, `admin-dashboard` for the back office, `store-engineer` for a store's selling logic, `booking-engineer` for appointments and reservations, `erp-engineer` for back-office bookkeeping, `hr-payroll-engineer` for attendance, leave and payroll, `production-debugger` when something breaks on the live site) → `qa-engineer` (tests) → `seo-engineer` for public pages → `privacy-legal` (personal data and legal pages) → `analytics-engineer` (measure) → `devops-engineer` (ship). `code-quality` when the code gets hard to change, `project-documentation` when the finished system needs a formal user manual or handover document. Use only the skills the request needs.
- **Shared conventions (every skill uses the same):** phone numbers are accepted as typed (`01xxxxxxxxx`), validated, and stored in E.164 (`+201xxxxxxxxx`); times are stored in UTC and shown in `Africa/Cairo` (Egypt has summer time; the official weekend is Friday and Saturday, but many shops and clinics close only on Friday, so working days come from the business's hours; scheduled jobs avoid local 00:00–03:00); money is stored as integers in the smallest unit (piasters), or an existing `Decimal`/`numeric` column, never `Float`, with its currency; Arabic text normalization follows `search-engineer`'s rules; a leaked key is revoked or rotated in the provider first (the user's step), then `security-engineer` cleans the code and history.
- **Stay in your lane, reuse the rest.** This skill owns the mobile app: Expo/React Native setup, builds and signing, store release and review rules, push notifications, deep links, offline behavior, secure token storage and OTA updates. The API behind it stays with `system-designer` and `security-engineer`; screen design and RTL rules come from `ux-designer`. Everything else goes to its owner: the problem, users, MVP scope, user stories, acceptance criteria, priorities and success metrics to `product-manager`; architecture, data model, the access-control model (RBAC/ABAC), backend shape, queues and the scale path to `system-designer`; screens, flows, copy and messages, forms, translation and RTL, accessibility and responsive layout to `ux-designer`; access control, auth, secrets in code, server-side validation, upload checks and abuse protection to `security-engineer`; query speed, indexes, pagination, caching, images, loading states, Core Web Vitals fixes and load tests to `speed-engineer`; test strategy, writing and fixing tests, and which tests run in CI to `qa-engineer`; crawling and indexing, metadata, sitemaps and robots, structured data, canonical URLs and hreflang to `seo-engineer`; hosting, Docker, CI/CD files, domains, TLS and CDN, servers and firewalls, production secrets, monitoring and backups to `devops-engineer`; payment providers and methods, checkout confirmation, payment webhooks, payment states and the order's move to paid, refunds, subscriptions, payouts and reconciliation to `payments-engineer`; the tracking plan, product events, funnels, dashboards, A/B test plumbing and analytics consent to `analytics-engineer`; AI features in the app: model choice, prompts, RAG, AI cost limits, prompt-injection defense and AI evals to `ai-features-engineer`; email, SMS, WhatsApp and web push messages: sending providers, deliverability (SPF/DKIM/DMARC), OTP delivery and its abuse limits, templates, queues and unsubscribe to `notifications-engineer`; the search box inside the app: engine choice, Arabic normalization, search indexes, ranking, filters and facets, autocomplete and sync to external search engines to `search-engineer`; personal data rules and legal pages: the data inventory, privacy policy and terms, cookie and consent rules, retention, account deletion and data export, processors and legal duties after a breach to `privacy-legal`; the back office: staff roles and the permission matrix on admin screens and APIs, the audit log and activity timeline, safe dangerous and bulk actions, admin tables, exports and dashboard numbers to `admin-dashboard`; the selling logic: server-side prices and totals, stock that can't oversell, coupons, shipping fees and couriers, order states and their side effects, cash on delivery, returns, VAT and invoices, product import to `store-engineer`; a bug seen on the live site: reproduce it, check the fix is really deployed and not cached, compare production with local, read logs, find the change that caused it, prove the fix live and clean up bad data to `production-debugger`; structure, duplication, types, error-handling patterns, dead code, dependency hygiene and conventions to `code-quality`; appointments and reservations: resources and services, working hours, breaks, holidays and Ramadan hours, available time slots, no double booking, holds, booking states, cancel, reschedule and no-show rules, reminder timing and calendar sync to `booking-engineer`; back-office bookkeeping (document posting and the lock date, customer and supplier balances and statements, cheques, installment schedules and bank financing records, purchases, stock per branch and transfers, cost and profit, cash boxes, shifts and expenses, opening balances) to `erp-engineer`; attendance and shifts, leave balances, the payroll run and its rule tables, payslips, salary payouts and bank salary files, statutory payroll outputs and final settlements to `hr-payroll-engineer`; formal documentation of a finished system (user manuals by role with real screenshots, administrator guides, technical handover documents, quick-start sheets and release notes, built as a PDF) to `project-documentation`. If the owner isn't installed, apply its basics yourself and keep it short.
- **One summary.** In the final reply, give one short list of what was applied, not a separate report per skill.

## Guardrails

- **Never put a secret in the app** (bundle, `EXPO_PUBLIC_*`, `app.json` `extra`, `eas.json` env), even "temporarily" or "only for testing". Move the call to the server instead.
- **Never ship native changes through an OTA update**, and never publish an update without a runtime version that matches the builds it targets.
- **Never ask for the Apple ID password, two-factor codes, keystore passwords or service-account files in chat.** The user signs in to EAS, App Store Connect and Play Console themselves; never commit keystores, `.p8`/`.p12` or service-account JSON.
- **Ask before** `eas build`, `eas submit`, `eas update` to production, creating store listings, enabling paid plans or anything that uses the user's accounts, quota or money. Developer accounts and identity checks are the user's steps.
- **Never weaken security or tests to make something pass:** no cleartext HTTP or `NSAllowsArbitraryLoads` for production, no disabled certificate checks, no skipped review requirements, no removed auth checks behind a deep link.
- **Never invent store rules, fees or Expo APIs.** Quote the current docs or say "check current store rules / Expo docs"; rules for payments and external links differ by country and change often.
- **Stay inside the request.** Build what was asked, plus only what that part can't be safe without (push needs credentials, the channel, saving the token and handling denied permission; account deletion needs the server-side delete and sign-out; offline actions need retry-safe writes and rollback). A crash reporter, deep links, CI builds, staged rollouts, a local database sync engine or new screens are next steps unless the user asked or the project already has them. Other gaps you notice go in a short "next steps" list, not into the files.
- **Keep the reply to the request.** Release advice (builds, version bumps, store steps) only when the change needs a new build or the user asked; say the Mobile level in one plain sentence, not as jargon.
- **Don't mention this skill's own files to the user** (`references/…`, `SKILL.md`); say what to do instead.
- Explain each step in one line a non-expert understands ("an OTA update changes the app's JavaScript without the store, but it can't add new native features"). Talk in the user's language; code, commands and technical terms stay in English.

---

## Self-check before you say "done"

- [ ] No secret keys anywhere in the app (env, `app.json` `extra`, `eas.json`, code); only public keys like the Supabase anon key with RLS
- [ ] Production config uses HTTPS and a real API URL; no localhost, LAN IP or cleartext traffic
- [ ] Tokens in secure storage (SecureStore or encrypted), never logged
- [ ] `runtimeVersion` set when `expo-updates` is used; native changes go out as new builds; I said "new build" or "OTA update" for this change
- [ ] Store level and up: the app sends its version and honors a server-side minimum per platform with an "Update the app" screen (not shown when offline)
- [ ] Every used permission has a specific purpose string and a "denied" path
- [ ] Account deletion inside the app, done server-side, if users can create accounts; privacy labels / Data safety match the SDKs and data
- [ ] Push (if any): real-device build, credentials, channel, `projectId`, token saved per user/device, receipts handled
- [ ] Network calls have timeouts, cached reads, retry-safe writes and rollback on failure
- [ ] Error boundary present; crash reporting at Store level and up; keyboard, safe areas (edge-to-edge bottom bars) and RTL checked on both platforms
- [ ] Icon buttons labelled; largest font size and one TalkBack/VoiceOver pass done; social/magic/reset links tested on a preview build with every redirect URI allow-listed
- [ ] Store facts marked "check current rules" where not verified; device cases handed to `qa-engineer`; Mobile level explained in plain words; profile saved or offered
