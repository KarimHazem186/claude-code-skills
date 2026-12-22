# mobile-engineer

A Claude skill that makes Claude build, review and ship mobile apps the way a careful mobile engineer would: mostly Expo / React Native (Flutter noted), from project setup to Google Play and the App Store, sized to how close the app is to real users' phones.

AI usually builds mobile apps like websites in a box: the Supabase service key sits in `EXPO_PUBLIC_*`, the login token goes into plain `AsyncStorage`, the production build calls `http://localhost`, permissions pop up with no reason, push "works" only in Expo Go, an over-the-air update ships native changes and crashes every phone, and Apple rejects the first submission for missing account deletion. This skill makes Claude **keep every secret out of the app, plan the store rules from day one, and make the app survive bad networks and updates**.

## What it covers

| Area | Examples |
|---|---|
| **1. Approach and setup** | Expo + Expo Router + TypeScript by default, a PWA when no store is needed, separate native apps only with a named reason, development builds instead of Expo Go, bundle id / package chosen once |
| **2. Config, environments, secrets** | Nothing in the app is secret, `EXPO_PUBLIC_*` only for public values (Supabase anon key, API URL), `eas.json` profiles, HTTPS in production, no cleartext traffic, keystores and service-account files out of git |
| **3. Builds, signing, OTA updates** | EAS Build with managed credentials and a keystore backup, auto-incremented build numbers, EAS Update for JavaScript only, `runtimeVersion` so updates never reach builds with different native code, channels and rollback, a minimum supported version with an "Update the app" screen |
| **4. Store release and review** | Google Play closed test (12 testers, 14 days) for new personal accounts, Apple account deletion (5.1.1(v)), demo accounts, Sign in with Apple rules and token revocation on deletion, Play photo/video permission policy, 16 KB page size, privacy labels and Data safety, in-app purchase vs a normal gateway |
| **5. Permissions and device APIs** | Asking in context, specific purpose strings, handling "denied", removing unused permissions, the system photo picker instead of `READ_MEDIA_*` |
| **6. Push and deep links** | FCM V1 and APNs credentials, Android channels, `projectId`, saving tokens per user/device, push tickets and receipts, universal links / App Links, social login and magic/reset links with PKCE and allow-listed redirect URIs per build profile |
| **7. Offline and data on the device** | Cached lists, timeouts and retries, offline write queue, optimistic UI with rollback, retry-safe updates, tokens in SecureStore, Supabase auto-refresh tied to `AppState` |
| **8. Crashes, performance, native UI** | Error boundary and crash reporting, startup time and app size, keyboard, safe areas and Android edge-to-edge, accessibility and large text, RTL in React Native (needs a restart), "works on Android not iOS" checklist |

## Mobile levels

| Mobile level | For | Includes |
|---|---|---|
| **Prototype** | Trying the idea with a few testers | Expo + development build or internal APK/TestFlight, no secrets in the app, HTTPS, secure token storage (or a PWA) |
| **Store** | Public release in Google Play / the App Store | + EAS profiles and signing, store forms, account deletion, permission texts, crash reporting, offline-safe screens, push, safe OTA updates |
| **Mature** | Many users, frequent releases, a team | + staged rollouts, update channels with rollback, CI builds, crash alerts, size/startup budgets, deep links, device test matrix |

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Plan** | "I want a mobile app", "Expo or Flutter?", "how do I publish to the stores?" | Picks the level and approach, lists your store steps and the real timeline |
| **Build** | "Add push notifications", "make it work offline", "add login", "set up EAS" | Builds it, and tells you whether it needs a new store build or can go as an update |
| **Review** | "Is my app ready for the stores?", "راجع التطبيق قبل ما أرفعه" | Read-only report with evidence, then asks what to fix first |
| **Fix** | "اترفض من Apple", "EAS build fails", "النوتيفيكيشن مش بتوصل", "crashes on start" | Reads the real error or rejection, fixes the cause, says what to send to the reviewer |

## The questions it asks first

One round, at most 4, each with options (plus "Other"), skipping what the code already shows:

- **Where it must run:** Google Play only · both stores · a PWA is enough · internal use
- **Store accounts:** both · Google Play only · none yet
- **Device features:** just screens · camera/photos · location · push
- If needed: network quality, login method, payments in the app, languages, current stage

## Safety

- No secret ever goes into the app (bundle, `EXPO_PUBLIC_*`, `app.json` `extra`, `eas.json`), not even "for testing".
- Native changes never go out as OTA updates; updates always carry a matching runtime version.
- It never asks for your Apple ID password, 2FA codes, keystore passwords or service-account files in chat, and it asks before running `eas build`, `eas submit` or a production `eas update`.
- Store rules, fees and Expo APIs are never invented: it says "check current store rules / Expo docs" where unsure.
- It pushes back on oversized plans (three native apps for an MVP) and suggests one codebase or a PWA.

## The checking script

[`scripts/mobile-check.mjs`](scripts/mobile-check.mjs) is read-only and needs only Node (no packages). It prints file:line and variable names, never secret values.

```powershell
node "$HOME\.claude\skills\mobile-engineer\scripts\mobile-check.mjs" .
```

It finds:
- secret-looking `EXPO_PUBLIC_*` variables, secrets in `app.json` `extra` or `eas.json`, Supabase service-role JWTs (decoded locally), hardcoded secret API keys
- keystores, `.p8`/`.p12` files and Google service-account keys inside the project
- tokens saved in plain `AsyncStorage` or printed with `console.log`
- `http://` and localhost / emulator / LAN API URLs in production config or unguarded code, cleartext traffic enabled (Android and iOS)
- missing or vague iOS permission purpose strings for the modules in use
- `expo-updates` without `runtimeVersion` or without channels
- push setup gaps: no `projectId`, no Android channel, no `googleServicesFile`
- no error boundary

It doesn't flag public-by-design values (Supabase anon key, Firebase `google-services.json`, development-only URLs). Store consoles (review status, Data safety answers, uploaded push credentials) can't be seen from the repo, so the script reminds you to check them.

## Test results

5 test cases, each answered once with the skill and once without, graded blind:

| Case | With skill | Without |
|---|---|---|
| Rejected by Apple: account deletion and permission texts (Arabic) | 6/6 | 6/6 |
| Push notifications not arriving on Android | 6/6 | 6/6 |
| Reviewing an Expo app before release | 7/7 | 7/7 |
| Pushing back on three separate native apps for an MVP (Arabic) | 6/6 | 6/6 |
| Offline support for a drivers' order list | 6/7 | 7/7 |
| **Total** | **31/32** | **32/32** |

The difference here is small: the model already knows Expo well. The blind grader preferred the skill's answer twice, called two a tie and preferred the other once. The one miss (not naming the ignored Supabase error as a cause) is now a rule in the skill, not yet re-tested. In a trigger test with neutral prompts it was picked for "Apple rejected my app under 5.1.1(v)" and "notifications don't arrive on Android", and not for near-misses: a product page broken on a phone went to `ux-designer` and putting the app's backend on a VPS to `devops-engineer`.

## Files

```
mobile-engineer/
├── SKILL.md                     rules, questions, Mobile levels, modes, self-check
├── references/
│   ├── expo-eas.md              setup, app config and eas.json, signing, EAS Update and runtimeVersion, minimum app version, push, push fallbacks for Huawei and battery savers, deep links, social login and magic/reset links, Flutter notes, background location for drivers
│   ├── store-release.md         accounts and fees, Google Play testing and policies (photo picker, 16 KB pages), Apple review rejections (Sign in with Apple token revocation), privacy forms, payments (checked Dec 2026)
│   └── reliability.md           offline and retries, optimistic UI, secure storage and session refresh, crashes, startup and size, keyboard and edge-to-edge, accessibility and large text, OTP autofill, RTL, device test cases
└── scripts/
    └── mobile-check.mjs         read-only mobile checker
```

## Install

Run these from the folder that *contains* the `mobile-engineer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\mobile-engineer "$HOME\.claude\skills\"
```

Start a new Claude Code session afterwards so it loads.
