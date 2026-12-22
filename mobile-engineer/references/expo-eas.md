# Expo and EAS: setup, config, signing, updates, push, deep links

Read this in Build or Fix mode before changing app config, `eas.json`, builds, OTA updates, push notifications or deep links. Facts were checked in December 2026 (latest Expo SDK then: 58; the New Architecture is always on since SDK 55). Expo moves fast: **check the docs for the SDK version in `package.json`** (docs.expo.dev/versions/vXX) before copying an API.

---

## 1. Project setup

- New project: `npx create-expo-app@latest` (TypeScript + Expo Router template). Keep the Expo-managed workflow with Continuous Native Generation (no committed `android/`/`ios/`) unless the project already has native folders.
- Install native packages with `npx expo install <pkg>` (picks versions that match the SDK). Run `npx expo install --check` and `npx expo-doctor` when a build fails after adding packages.
- **Development build** (`eas build --profile development`, or `npx expo run:android`) once you use native modules not in Expo Go, push notifications, or custom config plugins. Expo Go is only for quick tries.
- Expo Router: files in `app/` are screens; `app/_layout.tsx` is the root (providers, auth gate, error boundary); `app/(tabs)/…` for tabs; route groups for logged-in vs public screens. Protect logged-in screens in the layout, and still protect the data with RLS/API checks (`security-engineer`).
- Upgrading the SDK: one SDK at a time, follow the upgrade guide, run `npx expo install --fix`, rebuild (an SDK upgrade is always a new store build, never an OTA update).

## 2. Config and environments

`app.config.ts` lets one file serve all profiles:

```ts
// app.config.ts
import type { ExpoConfig } from 'expo/config';

const profile = process.env.APP_VARIANT ?? 'production'; // set per profile in eas.json

const config: ExpoConfig = {
  name: profile === 'production' ? 'MyShop Delivery' : `MyShop Delivery (${profile})`,
  slug: 'myshop-delivery',
  version: '1.2.0',
  runtimeVersion: { policy: 'appVersion' },        // see section 4
  updates: { url: 'https://u.expo.dev/<project-id>' },
  ios: {
    bundleIdentifier: profile === 'production' ? 'com.example.myshop' : `com.example.myshop.${profile}`,
    infoPlist: { NSCameraUsageDescription: 'Used to take a photo of the delivered order as proof of delivery.' },
  },
  android: {
    package: profile === 'production' ? 'com.example.myshop' : `com.example.myshop.${profile}`,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json', // client config, public by design
  },
  plugins: [
    'expo-router',
    ['expo-image-picker', { photosPermission: 'Used to choose a photo of your receipt to attach to the order.' }],
  ],
  extra: { eas: { projectId: '<project-id>' } },  // NO secrets in extra: it ships in the app
};
export default config;
```

Each package / bundle id must be registered as an app in the Firebase project (one `google-services.json` can hold several clients), or the development and preview builds fail with "No matching client found for package name". Or pick the file per profile: `GOOGLE_SERVICES_JSON` set per profile in eas.json or as an EAS file env var (same for `GoogleService-Info.plist` on iOS).

`eas.json`:

```json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "development": { "developmentClient": true, "distribution": "internal", "channel": "development",
                     "env": { "APP_VARIANT": "development", "EXPO_PUBLIC_API_URL": "http://10.0.2.2:3000" } },
    "preview":     { "distribution": "internal", "channel": "preview",
                     "env": { "APP_VARIANT": "preview", "EXPO_PUBLIC_API_URL": "https://staging-api.example.com" } },
    "production":  { "autoIncrement": true, "channel": "production",
                     "env": { "APP_VARIANT": "production", "EXPO_PUBLIC_API_URL": "https://api.example.com" } }
  },
  "submit": { "production": {} }
}
```

Rules:
- `EXPO_PUBLIC_*` values are inlined into the JavaScript bundle. **Only public values**: API URL, Supabase URL and anon key, Sentry DSN, restricted Maps key.
- EAS environment variables (set in the dashboard or `eas env:create`) have visibility settings; whatever the app reads at runtime still ships in the app. Secret visibility is for build-time values (e.g. a Sentry auth token for uploading source maps), never for runtime API secrets.
- Development may use `http://10.0.2.2` (Android emulator → host) or a LAN IP; preview and production use HTTPS. Don't turn on `usesCleartextTraffic` or `NSAllowsArbitraryLoads` for production builds.
- `.gitignore`: `.env*` (except `.env.example`), `*.jks`, `*.keystore`, `*.p8`, `*.p12`, `*.mobileprovision`, service-account JSON files.

## 3. Builds and signing

- `eas build --platform android --profile production` → an AAB for Play. `--platform ios` → an IPA for App Store Connect. `--profile preview` with `distribution: internal` → an installable APK / ad hoc build for testers.
- **Credentials:** let EAS generate and store the Android keystore and iOS certificates/profiles (`eas credentials` to view or download). Tell the user to download a keystore backup and keep it somewhere safe outside the repo. With Play App Signing, Google holds the app signing key and your keystore is the upload key; a lost upload key can be reset through Play Console support (check current docs).
- iOS builds need a paid Apple Developer account; the user signs in when EAS asks. Never ask for the password or 2FA codes in chat.
- Version numbers: `appVersionSource: remote` + `autoIncrement` lets EAS raise `versionCode`/`buildNumber` on each production build. Raise `version` (user-facing) yourself per release.
- `eas submit -p android|ios` uploads the build. Android submit needs a Play service-account JSON key (a secret: keep it out of git) and the first upload of a new app is usually done by hand in Play Console (check current docs).
- The EAS free plan has a monthly build quota and slower queues; **check current pricing** (expo.dev/pricing) before promising build counts. Local builds (`eas build --local`, or Android Studio/Xcode) are an option.
- Build fails: read the **first** error in the log phase that failed (install dependencies, prebuild, Gradle, Xcode). Usual causes: package version mismatch with the SDK, a config plugin error, missing env var in that profile, missing credentials, a native library needing a newer min SDK.

## 4. OTA updates (EAS Update)

- `npx expo install expo-updates`, `eas update:configure`, then `eas update --channel preview --message "..."`.
- **Only JavaScript, styles, images and other assets go by update.** Anything native (new native package, SDK upgrade, config plugin, permission strings, icons/splash in native config, `app.json` native fields) needs a new build and store release.
- **`runtimeVersion`** decides which builds can take an update: an update only reaches builds with the same runtime version.
  - `policy: "appVersion"`: runtime = `version`. **Bump `version` on every native change**, or an update built for new native code will reach old builds and crash.
  - `policy: "fingerprint"`: computed from the native project automatically; fewer mistakes, more builds. Expo's docs describe it as beta/experimental in places: check current docs before choosing.
  - A fixed string is the easiest to get wrong; avoid it.
- Channels: build profiles point to a channel; publish to `preview`, test on a preview build, then publish the same to `production`. Roll back by republishing the previous update (`eas update:republish`) or with the rollback command in current docs.
- Updates download in the background and apply on next launch by default; a critical fix can check with `Updates.checkForUpdateAsync()` and ask to restart.
- Store rules still apply to updates: no changing the app's main purpose by update.

### 4b. Minimum supported version (forced update)

OTA can't fix native changes, and many users never update from the store. After an API change, old builds still in people's hands crash or send broken data. Give the server a way to say "this version is too old".

1. **The app sends its version on every request**, e.g. headers `X-App-Version: 1.4.0` and `X-App-Platform: android`. Read it with `expo-application` (`Application.nativeApplicationVersion`; check current docs).
2. **The server keeps a minimum per platform** (a config row or env value: `min_version_android`, `min_version_ios`) and returns it from a small public endpoint (`GET /app-config` → `{ minVersion, latestVersion, storeUrl }`). It can also answer old versions on any call with a clear code (e.g. `426` or `{ code: 'app_update_required' }`) instead of failing in strange ways.
3. **The app checks on start and on return to foreground.** Below the minimum → a full-screen "Update the app" screen (translated, `ux-designer` copy) with a button that opens the store page; no way past it. Below `latestVersion` but above the minimum → a dismissible "New version available" banner at most.
4. **Offline:** never block a user just because the check failed. Use the last minimum saved on the device; if there is none, let them in.

```ts
// lib/version.ts: true when `current` is older than `minimum` ('1.9.9' < '1.10.0')
export function isBelow(current: string, minimum: string) {
  const a = current.split('.').map(Number), b = minimum.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}
// Store links: Android https://play.google.com/store/apps/details?id=com.example.myshop
//              iOS     https://apps.apple.com/app/id<your-app-store-id>   (open with Linking.openURL)
```

Rules that prevent locking everyone out:
- **The gate must ship in the first store release.** It only works in builds that already contain it.
- **Raise the minimum only after the new build is live in that store and the rollout is complete.** Apple review and Play staged rollouts finish at different times, so keep one minimum per platform. Raising it too early shows an update screen for a version users can't download yet.
- **Keep API changes backward compatible for at least one release** (add fields, don't rename or remove them), and use forced update only for breaking or security fixes. API versioning belongs to `system-designer`.
- The OTA `runtimeVersion` (above) and the minimum app version are separate checks. Updates stay safe without the gate, and the gate is for builds that OTA can't fix.

## 5. Push notifications (expo-notifications)

Order of work:
1. **Credentials:** Android needs FCM V1: a Firebase project, `google-services.json` in the app (`android.googleServicesFile`), and a Google service-account key uploaded with `eas credentials` (the legacy FCM API stopped working in June 2024). iOS needs an APNs key; EAS can create it during `eas build` or `eas credentials`.
2. **A development or store build on a real device** (Expo Go has no remote push on Android since SDK 53; emulators need Google Play services; check docs for simulator support).
3. In the app:

```ts
// lib/push.ts
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

export async function registerForPush(userId: string) {
  if (!Device.isDevice) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Default', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const status = current.granted ? current.status : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;          // app keeps working; offer Settings later

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('EAS projectId missing in app config');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

  await api.post('/push-tokens', { token, platform: Platform.OS }); // server upserts (userId from auth, token unique)
  return token;
}
```

4. Set `Notifications.setNotificationHandler` for foreground display; handle taps with `addNotificationResponseReceivedListener` (or Expo Router's linking) to open the right screen.
5. On the server: `push_tokens` table (user id, token unique, platform, updated_at); send through the Expo push service in batches (or FCM/APNs directly); **check tickets and, later, receipts**; delete tokens with `DeviceNotRegistered`; on logout delete the device's token.
6. Don't put private data in the notification body (lock screen); send an id and load details after the tap.

Not arriving? Walk it: build type (Expo Go?) → credentials uploaded for this app id → permission granted → Android channel exists → `projectId` passed → token saved for this user → server sends to that token → ticket status → receipt error (`InvalidCredentials`, `DeviceNotRegistered`, `MessageTooBig`) → phone settings (battery saver, notifications off for the app).

### 5b. When push can't arrive: phones without Google services, aggressive battery savers

- **Huawei models launched since late 2019 (Mate 30 onward) have no Google Mobile Services**, so FCM (and the Expo push token on Android, which goes through FCM) doesn't work on them; the token call fails or returns nothing. Getting push there means Huawei's own HMS Push Kit, which needs native work and its own server sending (no simple Expo setting; check the current options). For most apps the answer is the fallback below, not HMS.
- **Xiaomi/Redmi, Oppo, Realme, Vivo, Infinix and Tecno** (common in Egypt) ship battery savers that may stop background apps, especially after the user swipes the app away, so pushes arrive late or not at all until the app is opened again.
- **So push is never the only channel for something important.** Order and booking status changes and payment results also go by WhatsApp/SMS/email (`notifications-engineer`) for the events that matter, and the app **loads the current status when it opens or comes to the foreground** (`AppState` → refetch), instead of relying on a push to update it.
- Send time-sensitive pushes with `priority: 'high'` in the Expo push message and an Android channel with high importance for them (not for marketing), and `channelId` set to that channel in the message.
- If users report missing notifications, add a small help screen: "Not getting notifications?" with per-brand steps (allow autostart, battery: no restrictions, lock the app in recents; dontkillmyapp.com lists them per brand) and a button to `Linking.openSettings()`. These are the user's own phone settings. Don't add the `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` permission for this: Google Play allows it only for a few kinds of apps (check the current policy).
- Test on at least one Xiaomi or Oppo-family phone with the app swiped away, and know whether your users have Huawei phones (analytics device models).

## 6. Deep links and universal links

- `scheme: "myapp"` in config gives `myapp://orders/123` (Expo Router maps it to `app/orders/[id].tsx`). Fine for development and OAuth redirects.
- Links from the web, email or WhatsApp should be **universal links (iOS) / App Links (Android)**: `ios.associatedDomains: ["applinks:example.com"]`, `android.intentFilters` with `autoVerify: true`, plus the verification files hosted on the domain (`/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json` with the signing certificate SHA-256 from Play App Signing). Hosting those files is `devops-engineer`'s; the content is yours.
- Every linked screen checks login and access like normal navigation; never trust ids or "role" from the link.
- Test with `npx uri-scheme open` / `adb shell am start -d` and from a real message app.

### 6b. Social login, magic links and password reset inside the app

**What goes wrong:** Google login works in development, but the store build lands on `localhost:3000` (Supabase's Site URL, used when the redirect isn't allowed) or hangs in the browser sheet; a password-reset email opens the website instead of the app.

```ts
// lib/supabase.ts: createClient(url, anonKey, { auth: { storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: 'pkce' } })

// lib/auth-links.ts
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();                       // needed on web, harmless on native
export const redirectTo = (path: string) => Linking.createURL(path); // myapp://auth/callback in builds, exp://…/--/auth/callback in Expo Go

export async function signInWithProvider(provider: 'google' | 'apple' | 'facebook') {
  const back = redirectTo('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: back, skipBrowserRedirect: true } });
  if (error) throw error;
  const res = await WebBrowser.openAuthSessionAsync(data.url, back);   // closes itself when it sees `back`
  if (res.type === 'success') await completeFromUrl(res.url);          // 'cancel' / 'dismiss': do nothing
}

export async function completeFromUrl(url: string) {
  const { queryParams } = Linking.parse(url);
  const code = queryParams?.code;
  if (typeof queryParams?.error_description === 'string') throw new Error(queryParams.error_description);
  if (typeof code !== 'string') return false;
  const { error } = await supabase.auth.exchangeCodeForSession(code);   // PKCE: the verifier is on this device
  if (error) throw error;
  return true;
}

// email links: the same exchange, opened by the deep link (app/auth/callback.tsx and app/auth/reset.tsx call completeFromUrl)
export const sendMagicLink = (email: string) => supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo('auth/callback') } });
export const sendReset = (email: string) => supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo('auth/reset') }); // reset screen asks for the new password
```

- **Allow-list every redirect:** Supabase → Authentication → URL Configuration → Redirect URLs gets the app's URI for every build profile (`myapp://**`, plus `myapp-dev://**` if the dev build uses another scheme, and `exp://**` only while testing in Expo Go). The provider console (Google, Facebook, Apple) lists Supabase's own callback URL, not the app's.
- **PKCE email links only work on the phone that asked for them** (the verifier is stored there). If the user opens the email on a laptop, the website handles it; say so on the "check your email" screen.
- Gmail and some mail apps don't open custom schemes from links. For magic and reset links prefer a **universal link / App Link** (`https://example.com/auth/callback`, §6) that opens the app when installed and a web page otherwise.
- Native Google Sign-In or Sign in with Apple (`signInWithIdToken`) avoids the browser sheet but needs its own client ids per platform; check current Supabase and library docs before switching.
- Test on a **preview or production profile build on a real phone**, not only Expo Go: the scheme, bundle id and redirect URI differ.

Tested with node (Expo and Supabase modules mocked): the OAuth call gets `skipBrowserRedirect` and the app's redirect URI, a returned `?code=` is exchanged once, a URL without a code returns `false`, `?error_description=` throws, and the magic and reset links carry `auth/callback` and `auth/reset`.

## 7. Flutter (if the project uses it)

Same principles, different tools: `--dart-define`/`flutter_dotenv` values are public, so no secrets; `flutter_secure_storage` for tokens; `firebase_messaging` for push; Codemagic or Fastlane or local builds instead of EAS; Shorebird for code push (check its current store-rule notes). Don't migrate a working Flutter app to Expo without a reason.

## 8. Background location for drivers and couriers

Read this when a delivery, courier or field-staff app tracks the driver's position. Option names below are from the Expo Location docs (checked December 2026); check the docs for your SDK version.

**Permissions and store rules**
- Only the driver role asks, and only when they start a shift, never at launch or for customers. Ask foreground first (`requestForegroundPermissionsAsync`), then background (`requestBackgroundPermissionsAsync`) on a separate step after an in-app screen that says what is collected, when ("only while you are on shift") and why. Google Play expects this prominent disclosure before the system prompt, plus a background-location declaration form (and usually a video) in Play Console; Apple reviews the "Always" purpose string (`store-release.md`).
- Config plugin: `["expo-location", { "locationAlwaysAndWhenInUsePermission": "…", "isIosBackgroundLocationEnabled": true, "isAndroidBackgroundLocationEnabled": true }]`. Android 14+ also needs the location foreground service permission, which the plugin adds when background location is enabled. Not available in Expo Go: use a development build.
- If the driver refuses "Always" (or picked "Allow once" on iOS), the shift can still run while the app is open; explain and offer `Linking.openSettings()`.

**Sending**
```ts
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';   // npx expo install expo-location expo-task-manager

const LOCATION_TASK = 'driver-location';

// defineTask at the top level of a file imported at startup (not inside a component)
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const { locations } = data as { locations: Location.LocationObject[] };
  const last = locations[locations.length - 1];                    // send only the newest point
  await sendPosition({ lat: last.coords.latitude, lng: last.coords.longitude,
    recordedAt: last.timestamp, mocked: last.mocked ?? false });   // server upserts one row per driver
});

await Location.startLocationUpdatesAsync(LOCATION_TASK, {
  accuracy: Location.Accuracy.Balanced,
  timeInterval: 15_000,            // Android only
  distanceInterval: 50,            // meters
  foregroundService: { notificationTitle: 'On shift', notificationBody: 'Your location is shared with dispatch' },
  activityType: Location.ActivityType.AutomotiveNavigation, // iOS hint. Leave pausesUpdatesAutomatically off: once iOS pauses, it doesn't resume by itself
});
// shift end, logout, or last delivery done:
if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
```
- Every 10–30 s or 50 m is enough for a map and an ETA; every 1–2 s drains the battery and floods the database. `Balanced` accuracy is usually enough; `High` costs more battery.
- **Stop tracking** on shift end and logout, and check on app start (if the driver is off shift but the task is running, stop it). The server also ignores points from drivers who are off shift.
- **Offline:** keep only the latest point and send it when the network returns; don't queue hundreds of old points. The server ignores a point older than the stored one.
- **Mock locations:** `LocationObject.mocked` is `true` for Android mock providers. The expo-location 58 types also list iOS (locations simulated by Xcode or a spoofing tool), but earlier docs listed it as Android only: check the installed version's `Location.types.d.ts` before relying on it on iOS. Send it with the point (the server stores `recordedAt` as `recorded_at` and `mocked` as `is_mock`); the server flags it and impossible jumps (e.g. 5 km in 10 s) to the manager as a warning, not an automatic block.
- **Battery savers** on Xiaomi, Oppo, Infinix and similar phones can stop the task (§5b): the same per-brand help screen applies, and dispatch shows "last update hh:mm" so a stale position is visible.
- Who may see positions (only the customer of the active order until delivery, admins for on-shift drivers) is `security-engineer`'s; how the server stores them (one row per driver, sampled history, retention) is `speed-engineer`'s and `privacy-legal`'s.
