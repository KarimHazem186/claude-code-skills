# Reliability on real phones: offline, storage, crashes, performance, keyboard, RTL

Read this in Build or Fix mode when adding offline behaviour, storing sessions, adding crash reporting, fixing "slow / crashes / works on Android not iOS", keyboard or safe-area bugs, or Arabic RTL in React Native. Library names are common choices, not requirements: **check each library's current docs for your Expo SDK**.

---

## 1. Network: timeouts, retries, offline

- **Timeout on every request** (e.g. `AbortController` with 10–15 s); never an endless spinner.
- **Retries with backoff** only for safe requests (GET, or writes with an idempotency key). Don't retry 4xx errors.
- **Detect offline** with `@react-native-community/netinfo`; show a small banner and keep showing cached data.
- **TanStack Query** handles most of this: `retry`, `staleTime`, `onlineManager` wired to NetInfo, `focusManager` wired to `AppState`, and persistence:

```ts
// app/_layout.tsx (excerpt)
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(!!s.isConnected)));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: 1000 * 60 * 60 * 24, staleTime: 30_000, retry: 2 },
    mutations: { retry: 3 },                      // paused while offline, resumed on reconnect
  },
});
const persister = createAsyncStoragePersister({ storage: AsyncStorage }); // cached data only, never tokens
```

Cached server data (order lists, menus) in AsyncStorage is fine; tokens and secrets are not. Persist only what the user may see offline, and clear it on logout.

## 2. Offline writes: queue, optimistic UI, rollback, no duplicates

Pattern for "mark order delivered" with a weak signal:

```ts
const markDelivered = useMutation({
  mutationKey: ['markDelivered'],
  mutationFn: ({ orderId, requestId }: { orderId: string; requestId: string }) =>
    api.post(`/orders/${orderId}/deliver`, { requestId }),           // server: conditional update + unique requestId
  onMutate: async ({ orderId }) => {
    await queryClient.cancelQueries({ queryKey: ['orders'] });
    const previous = queryClient.getQueryData<Order[]>(['orders']);
    queryClient.setQueryData<Order[]>(['orders'], (old) =>
      old?.map((o) => (o.id === orderId ? { ...o, status: 'delivered', pendingSync: true } : o)));
    return { previous };
  },
  onError: (err, _vars, ctx) => {
    queryClient.setQueryData(['orders'], ctx?.previous);              // rollback
    showToast(messageFor(err));                                       // e.g. "This order was cancelled"
  },
  onSettled: () => queryClient.invalidateQueries({ queryKey: ['orders'] }),
});
// call with a requestId made once per tap: markDelivered.mutate({ orderId, requestId: Crypto.randomUUID() })
```

Server side (Supabase/Postgres example):

```sql
update orders set status = 'delivered', delivered_at = now()
where id = $1 and driver_id = auth.uid() and status = 'on_the_way'
returning id;   -- 0 rows → already delivered (return 200, no-op) or not allowed / cancelled (return 409)
```

- The **same `requestId` on every retry** (generated at tap time, stored with the queued mutation) or a conditional update makes a retry harmless.
- To keep queued mutations across an app kill, persist paused mutations (TanStack Query supports it with `setMutationDefaults` + `resumePausedMutations`; check current docs).
- Show the item as "waiting to sync" until the server confirms; never pretend it's done.
- Full offline-first (local SQLite/WatermelonDB/PowerSync-style sync with conflict rules) only when the app must work offline for hours with many edits; it's a big design decision for `system-designer`.

## 3. Tokens and secure storage

- `expo-secure-store` uses iOS Keychain / Android Keystore-backed storage. Use it for refresh/access tokens and small secrets the user owns.
- Historically iOS rejected SecureStore values above about 2 KB; sessions (e.g. a Supabase session JSON) can be bigger. Options: store only the refresh token in SecureStore, or store the session encrypted in AsyncStorage with the encryption key in SecureStore (Supabase has shown this pattern; **check the current Supabase React Native guide**).
- Plain `AsyncStorage.setItem('token', …)` is readable on rooted/jailbroken devices and in backups: not for tokens.
- **Supabase session refresh while backgrounded:** in React Native the client can't tell when the app is in the background, so sessions expire or refresh at the wrong time. Add the documented listener once (e.g. in `lib/supabase.ts`):

  ```ts
  import { AppState } from 'react-native';
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh();
  });
  ```
- Clear tokens, cached user data and the push token on logout. Never `console.log` tokens (logs end up in crash reports and device logs).
- Biometric unlock (`expo-local-authentication`) protects opening the app; it doesn't replace server auth.

## 4. Crashes and error handling

- **Error boundary at the root:** with Expo Router, `export function ErrorBoundary({ error, retry })` in a layout file shows a friendly screen with "Try again". Elsewhere, `react-error-boundary`.
- **Crash reporting** (Sentry has an Expo guide; check current setup): upload source maps on EAS builds and updates so stack traces are readable; scrub tokens, emails and phone numbers; tag the release and update id.
- Crash on start, usual causes: an env var missing in that build profile (`undefined` API URL), a native module used but not in the build (Expo Go vs dev build), an OTA update with mismatched native code (runtime version), a top-level `await`/throw in the root layout, a font or asset that failed to load while the splash screen waits forever.
- Android "app not responding" (ANR): heavy work on the JS thread at startup, huge JSON parsing, synchronous storage loops.

## 5. Startup time and app size

- Keep `SplashScreen.preventAutoHideAsync()` short: load fonts and the cached session in parallel, then hide; never wait on the network before the first screen.
- Lists: `FlatList` (or FlashList) with `keyExtractor`, memoized rows, no `ScrollView` + `map` for long lists; paginate from the API (`speed-engineer` owns the query side).
- Images: `expo-image` with caching and sized thumbnails from the server; don't ship big PNGs in the bundle.
- Size: remove unused native packages (each adds native code), compress assets, AAB on Play splits per device. Check the build size in the EAS build page.
- Hermes is the default engine; production builds are much faster than development mode, so measure on a release build on a mid-range Android phone.

## 6. Keyboard and safe areas

- Wrap the app in `SafeAreaProvider`; use `SafeAreaView` (from `react-native-safe-area-context`) or `useSafeAreaInsets` per screen; test on a notched iPhone, an Android with gesture navigation and one with buttons.
- **Edge-to-edge on Android:** apps targeting Android 15+ draw behind the status and navigation bars, newer Android versions remove the opt-out, and recent Expo SDKs turn edge-to-edge on by default. After an SDK or target-API bump, check every fixed bottom element (tab bar, "Checkout" button, FAB, bottom sheet) with 3-button navigation and with gesture navigation; pad it with `useSafeAreaInsets().bottom`.
- Forms: `KeyboardAvoidingView` (`behavior="padding"` on iOS; check Android `softwareKeyboardLayoutMode`) or `react-native-keyboard-controller`; the submit button and the focused input must stay visible; `keyboardShouldPersistTaps="handled"` on scroll views with buttons.
- Correct `keyboardType`, `autoComplete`, `textContentType` (OTP autofill), `returnKeyType` per field. Form rules and messages are `ux-designer`'s.
- **OTP autofill from SMS:** iOS offers the code above the keyboard with `textContentType="oneTimeCode"`, no extra code. On Android, try `autoComplete="sms-otp"` first (it depends on the phone's autofill service). For reliable Android autofill use Google's **SMS User Consent API** (shows a one-tap "allow" prompt, no app hash, and works with the same SMS that ends in `@example.com #123456` for the website) or the **SMS Retriever API** (no prompt, but the SMS must carry an 11-character hash of your app; with Play App Signing the release hash comes from Google's signing key, so debug and release hashes differ; check the current format). Both need native code: in Expo that means a config plugin or a community library in a development build (check the current library and that it supports your SDK). Never request `READ_SMS`/`RECEIVE_SMS` for this: Google Play allows SMS permissions only for default SMS apps and a few exceptions (check the current policy). Both APIs need Google Play services, so on Huawei phones the user types the code; that must still work.

## 7. RTL in React Native

- `I18nManager.allowRTL(true)` and `I18nManager.forceRTL(isArabic)`; **the change applies only after a full reload** (`Updates.reloadAsync()` from `expo-updates`, or ask the user to restart). Switching language in-app = save choice → set RTL → reload.
- Expo config can declare RTL support (`extra.supportsRTL` / `expo-localization` plugin options; check current docs for your SDK).
- Use `start`/`end` (`marginStart`, `paddingEnd`, `textAlign: 'auto'`) instead of left/right; flip directional icons (back arrows) with `I18nManager.isRTL`; numbers, phone numbers and code stay LTR inside Arabic text.
- Test both directions on both platforms: iOS and Android differ in some RTL behaviours (text input alignment, `row-reverse` interplay).

## 7b. Accessibility and large text

**What goes wrong:** an older user with the phone's largest font gets cut-off Arabic buttons and can't reach "Confirm"; icon-only buttons are read as just "button" by TalkBack.

- Icon-only buttons get a translated `accessibilityLabel` and `accessibilityRole="button"` (and `accessibilityState={{ disabled }}` when disabled); images that carry meaning get a label, decorative ones `accessible={false}`.
- **Large text:** test at the largest system font size on Android and iOS. Layouts grow instead of clipping (no fixed heights on text rows, `flexWrap`, scrollable screens). Cap scaling only on fixed-size UI (a tab bar label, a badge) with `maxFontSizeMultiplier` (e.g. 1.3); never `allowFontScaling={false}` app-wide.
- Touch targets at least ~44–48 pt (`hitSlop` for small icons).
- Do one **TalkBack** (Android) and **VoiceOver** (iOS) pass of the main flow: every control is announced with a name, the order makes sense, and errors are announced (`AccessibilityInfo.announceForAccessibility`).
- Wording and contrast rules are `ux-designer`'s; you apply them in RN.

## 8. "Works on Android, not iOS" (and the reverse)

Check in this order: HTTP vs HTTPS (iOS blocks cleartext by default), permissions and purpose strings, platform-specific files (`.ios.tsx`/`.android.tsx`) or `Platform.OS` branches, a native module missing on one platform, date parsing (`new Date('2026-12-08 10:00')` differs; use ISO strings or date-fns), fonts (name differences), shadows (`elevation` vs `shadow*`), keyboard behaviour, push credentials (APNs vs FCM). Read native logs: `adb logcat` for Android, Xcode / Console.app for iOS.

## 9. Device cases to hand to `qa-engineer`

- Fresh install, upgrade from the previous store version, OTA update applied on next launch
- A build below the server's minimum version shows the "Update the app" screen and its button opens the store page; the same build offline still opens
- Airplane mode: open app, view cached list, do an action, reconnect → sent once
- Permission denied, then "don't ask again", then granted from Settings
- Push with app in foreground, background and killed; tap opens the right screen
- Deep link while logged out → login → lands on the linked screen
- Small Android (5"), notched iPhone, tablet if supported; Arabic and English; large font size
- Logout clears tokens, cache and push token; account deletion end to end
