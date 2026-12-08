#!/usr/bin/env node
// mobile-check.mjs: part of the mobile-engineer skill.
// READ-ONLY. Scans an Expo / React Native project (and the config files of a Flutter project) for
// mistakes AI-written mobile apps often have: secrets in the app (EXPO_PUBLIC_*, app.json extra,
// eas.json env, service-role JWTs, hardcoded secret keys), signing keys and service-account files in
// the repo, tokens in plain AsyncStorage, tokens in console.log, http:// or localhost API URLs in
// production config, cleartext traffic enabled, missing iOS permission purpose strings, expo-updates
// without runtimeVersion, push token requests without projectId, and no error boundary.
// It never changes a file, never uses the network and needs no packages. It prints file:line and
// variable names only, never secret values.
//
// How to run (Node 18+):
//   node <skill>/scripts/mobile-check.mjs [project-folder] [--max=15]
//
// Everything here is a HEURISTIC: it finds candidates, not verdicts. Read the code behind each
// finding before reporting it. Store consoles (review status, Data safety, credentials) can't be
// seen from the repo.

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.');
const MAX = Number((args.find((a) => a.startsWith('--max=')) ?? '--max=15').split('=')[1]) || 15;
const SKIP = new Set(['node_modules', '.git', '.expo', '.expo-shared', 'dist', 'build', 'out', 'coverage', '.next', '.gradle', 'Pods', 'DerivedData', '.dart_tool', '.idea', '.vscode', '.turbo', '.cache', 'web-build']);

// ------------------------------------------------------------------ files
const files = [];
(function walk(dir, depth = 0) {
  if (depth > 12) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, depth + 1); }
    else if (e.isFile()) files.push(p);
  }
})(root);
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const read = (f) => { try { const s = fs.statSync(f); return s.size > 1_500_000 ? '' : fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const isTest = (r) => /(\.|-)(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(__tests__|__mocks__|tests?|e2e|fixtures?)\//.test(r);
const isConfigFile = (r) => /(^|\/)(babel|metro|jest|eslint|prettier|tailwind|postcss|webpack)\.config\.[cm]?[jt]s$/.test(r);
const code = files.filter((f) => SRC_EXT.test(f) && !/\.d\.ts$|\.min\.js$/.test(f) && !isTest(rel(f)) && !isConfigFile(rel(f)))
  .map((f) => ({ f, r: rel(f), raw: read(f) }));

const findings = new Map();
function add(rule, severity, why, where, text = '') {
  if (!findings.has(rule)) findings.set(rule, { severity, why, items: [] });
  const list = findings.get(rule).items;
  if (list.some((i) => i.where === where)) return;
  list.push({ where, text: mask(String(text).replace(/\s+/g, ' ').trim()).slice(0, 120) });
}
// Never print anything that could be a secret value.
function mask(t) {
  return t.replace(/\b(Token|Bearer|Basic)\s+[^\s'"`,)]+/gi, '$1 ***')
    .replace(/eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g, '<jwt hidden>')
    .replace(/[A-Za-z0-9_\-]{20,}/g, (w) => (/[a-z]/.test(w) && /\d/.test(w) ? '***' : w));
}
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
}

// ------------------------------------------------------------------ project facts
let pkg = {};
try { pkg = JSON.parse(read(path.join(root, 'package.json')) || '{}'); } catch {}
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const has = (d) => Object.prototype.hasOwnProperty.call(deps, d);
const isFlutter = fs.existsSync(path.join(root, 'pubspec.yaml'));
const isRN = has('expo') || has('react-native');

const appJsonFile = files.find((f) => rel(f) === 'app.json');
const appConfigFile = files.find((f) => /^app\.config\.[cm]?[jt]s$/.test(rel(f)));
const easJsonFile = files.find((f) => rel(f) === 'eas.json');
const appJsonSrc = appJsonFile ? read(appJsonFile) : '';
const appConfigSrc = appConfigFile ? stripComments(read(appConfigFile)) : '';
const configText = appJsonSrc + '\n' + appConfigSrc; // all app config as text (app.config.ts isn't JSON)
let appJson = null;
try { appJson = appJsonSrc ? JSON.parse(appJsonSrc) : null; } catch {}
let easJson = null;
try { easJson = easJsonFile ? JSON.parse(read(easJsonFile)) : null; } catch {}

// ------------------------------------------------------------------ secret naming
const SECRET_NAME = /SERVICE_?ROLE|SECRET|PRIVATE_?KEY|PRIVATE|ADMIN_?KEY|PASSWORD|PASSWD|OPENAI|ANTHROPIC|GEMINI_API|STRIPE_SECRET|PAYMOB_(API|SECRET|HMAC)|HMAC|WEBHOOK|SK_LIVE|DATABASE_URL|DB_URL|MONGO(DB)?_URI|SMTP|TWILIO_AUTH|AWS_SECRET|JWT_SECRET/i;
const looksSecretName = (n) => SECRET_NAME.test(n) && !(/ANON|PUBLISHABLE/i.test(n)) && !(/_URL$/i.test(n) && !/DATABASE_URL|DB_URL|MONGO/i.test(n));

// Decode a JWT payload locally (no printing) to spot Supabase service_role keys.
function jwtRole(tok) {
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const o = JSON.parse(json);
    return typeof o.role === 'string' ? o.role : null;
  } catch { return null; }
}
const JWT_RE = /eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}/g;
const HARD_SECRET_RE = /\b(sk_live_[A-Za-z0-9]{8,}|rk_live_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}|sk-(?:proj-)?[A-Za-z0-9_\-]{20,}|sk-ant-[A-Za-z0-9_\-]{20,}|sb_secret_[A-Za-z0-9_\-]{8,})/g;

function scanValuesForSecrets(r, src) {
  for (const m of src.matchAll(JWT_RE)) {
    if (jwtRole(m[0]) === 'service_role')
      add('service-role-key-in-app', 'Critical', 'A Supabase service_role JWT is in the project files the app is built from (value not shown). It bypasses every RLS policy: anyone who unpacks the app owns the database. Rotate it in Supabase now, move the call to an Edge Function/backend, and use only the anon key in the app.', `${r}:${lineOf(src, m.index)}`, '<service_role jwt hidden>');
  }
  for (const m of src.matchAll(HARD_SECRET_RE))
    add('hardcoded-secret', 'Critical', 'A secret API key is written in a file that ends up in (or next to) the app (value not shown). Everything in a mobile app can be extracted. Rotate it and call that API from your server.', `${r}:${lineOf(src, m.index)}`, m[1].slice(0, 8) + '… (hidden)');
}

// ------------------------------------------------------------------ .env files
const envFiles = files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f) && !/\.example$|\.sample$|\.template$/.test(f));
for (const f of files.filter((f) => /(^|[\\/])\.env(\.[\w.-]+)?$/.test(f))) {
  const r = rel(f);
  const src = read(f);
  src.split('\n').forEach((l, i) => {
    const m = l.match(/^\s*(?:export\s+)?(EXPO_PUBLIC_\w+)\s*=/);
    if (m && looksSecretName(m[1].replace(/^EXPO_PUBLIC_/, '')))
      add('secret-in-expo-public', 'Critical', 'A secret-looking variable has the EXPO_PUBLIC_ prefix: its value is inlined into the app bundle for anyone to read. Rename it without the prefix, use it only on your server, and rotate it if a build was shared.', `${r}:${i + 1}`, m[1]);
    const lh = l.match(/^\s*(?:export\s+)?(EXPO_PUBLIC_\w*(API|BASE|SERVER|BACKEND)\w*URL\w*)\s*=\s*['"]?(http:\/\/[^\s'"]+)/i);
    if (lh && /\.env\.production/.test(r)) {
      const local = /localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|0\.0\.0\.0/.test(lh[3]);
      add(local ? 'localhost-in-production' : 'http-api-url', 'High', local
        ? 'The production env points the API at localhost / an emulator or LAN address: on users\' phones every request fails. Use the real HTTPS API URL.'
        : 'The production API URL uses http://: traffic (including tokens) is readable on public Wi-Fi, and iOS blocks it by default. Use HTTPS.', `${r}:${i + 1}`, lh[1]);
    }
  });
  if (envFiles.includes(f)) scanValuesForSecrets(r, src);
}

// ------------------------------------------------------------------ app.json / app.config: extra, cleartext, permissions, updates
if (configText.trim()) {
  const cfgName = appConfigFile ? rel(appConfigFile) : 'app.json';
  const cfgSrc = appConfigFile ? appConfigSrc : appJsonSrc;
  // secrets in extra
  const extraIdx = cfgSrc.search(/["']?extra["']?\s*:/);
  if (extraIdx >= 0) {
    const block = cfgSrc.slice(extraIdx, extraIdx + 2000);
    for (const m of block.matchAll(/["']?([A-Za-z_][\w]*)["']?\s*:\s*(["'`]|process\.env\.)/g)) {
      if (looksSecretName(m[1]) || /^(apiSecret|secretKey|serviceRoleKey|serviceKey|privateKey|adminKey|openaiKey|openAiKey|stripeSecret)$/i.test(m[1]))
        add('secret-in-app-config-extra', 'Critical', 'A secret-looking key sits in app config "extra": it ships inside the app and is readable with Constants.expoConfig. Keep secrets on your server.', `${cfgName}:${lineOf(cfgSrc, extraIdx + m.index)}`, `extra.${m[1]}`);
    }
  }
  scanValuesForSecrets(cfgName, cfgSrc);
  // cleartext
  for (const m of cfgSrc.matchAll(/["']?usesCleartextTraffic["']?\s*:\s*true/g))
    add('cleartext-enabled', 'High', 'Android cleartext (http://) traffic is enabled in app config. Tokens and data travel unencrypted. Use HTTPS in preview/production; if a dev server needs HTTP, enable it only in the development profile.', `${cfgName}:${lineOf(cfgSrc, m.index)}`, 'usesCleartextTraffic: true');
  for (const m of cfgSrc.matchAll(/["']?NSAllowsArbitraryLoads["']?\s*:\s*true/g))
    add('cleartext-enabled', 'High', 'iOS App Transport Security is disabled (NSAllowsArbitraryLoads). Apple may ask why at review, and traffic can be unencrypted. Use HTTPS.', `${cfgName}:${lineOf(cfgSrc, m.index)}`, 'NSAllowsArbitraryLoads: true');
  // localhost / http in config (not in development-only blocks)
  for (const m of cfgSrc.matchAll(/["'`](http:\/\/[^"'`\s]+)["'`]/g)) {
    const url = m[1];
    if (/w3\.org|schemas\.|xmlns/.test(url)) continue;
    const ctx = cfgSrc.slice(Math.max(0, m.index - 200), m.index);
    if (/development|__DEV__|APP_VARIANT\s*===?\s*['"]dev/i.test(ctx)) continue;
    const local = /localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|0\.0\.0\.0/.test(url);
    add(local ? 'localhost-in-production' : 'http-api-url', 'High', local
      ? 'App config hardcodes a localhost / emulator / LAN URL that isn\'t limited to development: store builds will call an address that doesn\'t exist on users\' phones.'
      : 'App config uses an http:// URL: unencrypted, and blocked by iOS by default. Use HTTPS.', `${cfgName}:${lineOf(cfgSrc, m.index)}`, url);
  }
  // expo-updates without runtimeVersion
  if (has('expo-updates') && !/runtimeVersion/.test(configText))
    add('updates-without-runtime-version', 'High', 'expo-updates is installed but app config has no runtimeVersion: an OTA update made after a native change can reach builds that don\'t have that native code and crash them on start. Set runtimeVersion (policy appVersion and bump on native changes, or fingerprint; check current Expo docs).', cfgName, 'runtimeVersion missing');
}

// permission purpose strings
const PERMS = [
  { mod: ['expo-camera', 'expo-barcode-scanner', 'react-native-vision-camera'], keys: ['NSCameraUsageDescription', 'cameraPermission'], what: 'camera' },
  { mod: ['expo-image-picker', 'expo-media-library'], keys: ['NSPhotoLibraryUsageDescription', 'photosPermission'], what: 'photo library' },
  { mod: ['expo-location'], keys: ['NSLocationWhenInUseUsageDescription', 'locationWhenInUsePermission', 'locationAlwaysAndWhenInUsePermission'], what: 'location' },
  { mod: ['expo-contacts'], keys: ['NSContactsUsageDescription', 'contactsPermission'], what: 'contacts' },
  { mod: ['expo-calendar'], keys: ['NSCalendarsUsageDescription', 'calendarPermission'], what: 'calendar' },
  { mod: ['expo-av', 'expo-audio'], keys: ['NSMicrophoneUsageDescription', 'microphonePermission', 'recordAudioAndroid'], what: 'microphone', needUse: /Audio\.Recording|useAudioRecorder|requestRecordingPermissionsAsync|RecordingPresets/ },
  { mod: ['expo-local-authentication'], keys: ['NSFaceIDUsageDescription', 'faceIDPermission'], what: 'Face ID' },
];
if (isRN && configText.trim()) {
  const allCode = code.map((c) => c.raw).join('\n');
  for (const p of PERMS) {
    const used = p.mod.find((m) => has(m) || new RegExp(`from\\s+['"]${m}['"]`).test(allCode));
    if (!used) continue;
    if (p.needUse && !p.needUse.test(allCode)) continue;
    const cfgName = appConfigFile ? rel(appConfigFile) : 'app.json';
    const texts = [];
    for (const k of p.keys)
      for (const m of configText.matchAll(new RegExp(`["']?${k}["']?\\s*:\\s*["'\`]([^"'\`]*)["'\`]`, 'g'))) texts.push({ k, t: m[1] });
    if (!texts.length)
      add('missing-purpose-string', 'Medium', 'A module that asks for a sensitive permission is used, but app config has no custom iOS purpose string for it (only the generic default text). Apple rejects vague texts (guideline 5.1.1). Add a specific reason in the plugin options or ios.infoPlist; it needs a new build.', cfgName, `${used} → ${p.what} (${p.keys[0]})`);
    for (const { k, t } of texts) {
      // A useful text says what the feature does with the data; very short texts never do (length only, so Arabic works too).
      if (t.trim().length < 30) {
        const src = appConfigFile ? appConfigSrc : appJsonSrc;
        const idx = src.indexOf(t);
        add('vague-purpose-string', 'Medium', 'A permission purpose string is too vague ("Location needed", "Allow access to photos"). Apple rejects texts that don\'t explain why the app needs the data (guideline 5.1.1). Say what the feature does with it, e.g. "Used to find your delivery address on the map". It needs a new build.', `${cfgName}${idx >= 0 ? ':' + lineOf(src, idx) : ''}`, `${k}: "${t}"`);
      }
    }
  }
}
if (isRN && has('expo-notifications') && configText.trim() && !/googleServicesFile/.test(configText) && !fs.existsSync(path.join(root, 'android', 'app', 'google-services.json')))
  add('push-no-fcm-config', 'Medium', 'expo-notifications is used but app config has no android.googleServicesFile: Android builds can\'t receive remote push without Firebase (FCM V1). Add google-services.json (client config, fine to ship), set android.googleServicesFile, upload the FCM V1 service-account key with `eas credentials`, then make a new build.', appConfigFile ? rel(appConfigFile) : 'app.json', 'android.googleServicesFile missing');

// ------------------------------------------------------------------ eas.json profiles
if (easJson && easJsonFile) {
  const src = read(easJsonFile);
  for (const [name, prof] of Object.entries(easJson.build ?? {})) {
    if (/^dev/i.test(name) || prof?.developmentClient) continue;
    for (const [k, v] of Object.entries(prof?.env ?? {})) {
      const idx = src.indexOf(`"${k}"`, src.indexOf(`"${name}"`));
      const where = `${rel(easJsonFile)}:${idx >= 0 ? lineOf(src, idx) : 1}`;
      if (/^EXPO_PUBLIC_/.test(k) && looksSecretName(k.replace(/^EXPO_PUBLIC_/, '')))
        add('secret-in-expo-public', 'Critical', 'A secret-looking EXPO_PUBLIC_ variable is set in an eas.json build profile: it is inlined into the app bundle. Keep secrets on your server.', where, `${name}.env.${k}`);
      else if (!/^EXPO_PUBLIC_/.test(k) && looksSecretName(k))
        add('secret-in-eas-json', 'High', 'A secret-looking value is written in eas.json (committed to git). Use EAS environment variables with secret visibility for build-time secrets, and never read runtime API secrets in the app.', where, `${name}.env.${k}`);
      if (typeof v === 'string' && /^http:\/\//.test(v)) {
        const local = /localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|0\.0\.0\.0/.test(v);
        add(local ? 'localhost-in-production' : 'http-api-url', 'High', local
          ? `The "${name}" build profile points at a localhost / emulator / LAN address: installed builds can't reach it. Use the real HTTPS API URL.`
          : `The "${name}" build profile uses an http:// URL: unencrypted and blocked by iOS by default. Use HTTPS.`, where, `${name}.env.${k}`);
      }
      if (typeof v === 'string') scanValuesForSecrets(rel(easJsonFile), `${k}=${v}`);
    }
  }
  if (has('expo-updates') && !/"channel"\s*:/.test(src))
    add('updates-without-channel', 'Low', 'expo-updates is used but no build profile sets a "channel": you can\'t send an update to preview builds first and production later.', rel(easJsonFile));
}

// ------------------------------------------------------------------ native files: AndroidManifest, Info.plist
for (const f of files.filter((f) => /AndroidManifest\.xml$/.test(f) && !/[\\/]debug[\\/]/.test(f))) {
  const src = read(f);
  const m = src.match(/android:usesCleartextTraffic\s*=\s*"true"/);
  if (m) add('cleartext-enabled', 'High', 'AndroidManifest enables cleartext (http://) traffic for all builds. Use HTTPS; keep any HTTP exception in the debug manifest only.', `${rel(f)}:${lineOf(src, m.index)}`, 'usesCleartextTraffic="true"');
}
for (const f of files.filter((f) => /Info\.plist$/.test(f))) {
  const src = read(f);
  const m = src.match(/<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/);
  if (m) add('cleartext-enabled', 'High', 'Info.plist disables App Transport Security (NSAllowsArbitraryLoads): traffic can be unencrypted and Apple may question it. Use HTTPS.', `${rel(f)}:${lineOf(src, m.index)}`, 'NSAllowsArbitraryLoads');
}

// ------------------------------------------------------------------ key files and service accounts in the repo
let gitignore = '';
try { gitignore = read(path.join(root, '.gitignore')); } catch {}
for (const f of files) {
  const r = rel(f);
  if (/\.(jks|keystore|p8|p12|mobileprovision)$/i.test(r) && !/debug\.keystore$/.test(r))
    add('signing-key-in-repo', 'High', 'A signing key / certificate file is inside the project folder. If it is committed, anyone with the repo can sign as you (or it gets lost with the laptop). Keep it in EAS credentials or a password manager, add it to .gitignore, and back it up outside the repo.', r, path.extname(r));
  if (/\.json$/i.test(r) && !/package(-lock)?\.json$|tsconfig|app\.json$|eas\.json$/.test(r)) {
    const src = read(f);
    if (/"type"\s*:\s*"service_account"/.test(src) && /"private_key"\s*:/.test(src))
      add('service-account-in-repo', 'High', 'A Google service-account key file (with a private key) is in the project: FCM V1 / Play publishing credentials. Upload it with `eas credentials`, keep it out of git and never import it in app code.' + (gitignore ? '' : ' There is no .gitignore.'), r, 'service_account private_key (hidden)');
  }
}

// ------------------------------------------------------------------ source code
let hasErrorBoundary = false;
let pushTokenCalls = 0;
for (const { r, raw } of code) {
  const src = stripComments(raw);
  if (/export\s+(function|const)\s+ErrorBoundary\b|componentDidCatch|react-error-boundary|Sentry\.wrap\(|Sentry\.ErrorBoundary|ErrorBoundary/.test(src)) hasErrorBoundary = true;

  // secrets in code
  for (const m of src.matchAll(/process\.env\.(EXPO_PUBLIC_\w+)/g))
    if (looksSecretName(m[1].replace(/^EXPO_PUBLIC_/, '')))
      add('secret-in-expo-public', 'Critical', 'App code reads a secret-looking EXPO_PUBLIC_ variable: the value is inlined into the bundle. Move the call that needs it to your server.', `${r}:${lineOf(src, m.index)}`, m[1]);
  scanValuesForSecrets(r, raw);

  // tokens in AsyncStorage
  for (const m of src.matchAll(/AsyncStorage\.(setItem|multiSet)\s*\(\s*([^,\n]{0,80})/g)) {
    // Split the key into words (camelCase, snake_case, kebab-case) so "authorFilter" or "onboarding_seen" don't count.
    const words = m[2].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/);
    if (words.some((w) => ['token', 'tokens', 'jwt', 'refresh', 'session', 'password', 'secret', 'credential', 'credentials'].includes(w)))
      add('token-in-async-storage', 'High', 'A token/session/password is saved in plain AsyncStorage (unencrypted, readable on rooted devices and in backups). Use expo-secure-store, or store it encrypted with the key in SecureStore if it is too large.', `${r}:${lineOf(src, m.index)}`, `AsyncStorage.${m[1]}(${m[2].trim()}`);
  }
  // tokens in logs
  for (const m of src.matchAll(/console\.(log|info|warn|error|debug)\s*\(([^\n]*)/g)) {
    if (/\b(token|accessToken|access_token|refreshToken|refresh_token|jwt|password|session\.access|authorization)\b/i.test(m[2]) && !/pushToken|expoPushToken|push token/i.test(m[2]))
      add('token-logged', 'Medium', 'A token/password goes to console.log: it ends up in device logs and crash reports. Remove it.', `${r}:${lineOf(src, m.index)}`, `console.${m[1]}(…)`);
  }
  // hardcoded localhost / http API URLs in code (not guarded by __DEV__)
  for (const m of src.matchAll(/["'`](https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|0\.0\.0\.0)[^"'`\s]*)["'`]/g)) {
    const line = src.split('\n')[lineOf(src, m.index) - 1] ?? '';
    const ctx = src.slice(Math.max(0, m.index - 160), m.index);
    if (/__DEV__|NODE_ENV|development/.test(line) || /if\s*\(\s*__DEV__\s*\)\s*\{?[^}]*$/.test(ctx)) continue;
    add('localhost-in-production', 'High', 'A localhost / emulator / LAN URL is hardcoded in app code without a __DEV__ guard: store builds will call an address that doesn\'t exist on users\' phones. Read the API URL from EXPO_PUBLIC_API_URL per build profile.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  for (const m of src.matchAll(/["'`](http:\/\/(?!localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|0\.0\.0\.0)[a-z0-9.\-]+\.[a-z]{2,}[^"'`\s]*)["'`]/gi)) {
    if (/w3\.org|schemas\.|xmlns|example\.(com|org)/i.test(m[1])) continue;
    add('http-api-url', 'Medium', 'An http:// URL in app code: unencrypted, and blocked by iOS by default. Use HTTPS.', `${r}:${lineOf(src, m.index)}`, m[1]);
  }
  // push token without projectId
  for (const m of src.matchAll(/getExpoPushTokenAsync\s*\(([^)]*)\)/g)) {
    pushTokenCalls++;
    if (!/projectId/.test(m[1]))
      add('push-token-no-project-id', 'Medium', 'getExpoPushTokenAsync is called without { projectId }. Pass the EAS project id (Constants.expoConfig.extra.eas.projectId) or token requests can fail in development and store builds.', `${r}:${lineOf(src, m.index)}`, m[0]);
  }
  if (/getExpoPushTokenAsync/.test(src) && !code.some((c) => /setNotificationChannelAsync/.test(c.raw)))
    add('push-no-android-channel', 'Low', 'Push tokens are requested but no Android notification channel is created (setNotificationChannelAsync). Create the channel before asking permission so Android 13+ shows the prompt and notifications have the right importance.', r);
}

if (isRN && code.length > 3 && !hasErrorBoundary)
  add('no-error-boundary', 'Low', 'No error boundary found (Expo Router ErrorBoundary export, react-error-boundary or Sentry.wrap): one render error shows a white screen or closes the app with no report.', 'project');

// ------------------------------------------------------------------ report
const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const stack = isFlutter ? 'Flutter (config files only)' : has('expo') ? `Expo ${deps.expo}` : has('react-native') ? `React Native ${deps['react-native']}` : 'not a mobile project?';
const extras = ['expo-router', 'expo-updates', 'expo-notifications', 'expo-secure-store', '@react-native-async-storage/async-storage', '@sentry/react-native', '@tanstack/react-query', '@react-native-community/netinfo'].filter(has);
console.log('mobile-check (read-only) — ' + root);
console.log(`Detected: ${stack} | eas.json: ${easJson ? Object.keys(easJson.build ?? {}).join('/') || 'no profiles' : 'none'} | modules: ${extras.join(', ') || 'none of note'} | source files: ${code.length}`);
const sorted = [...findings.entries()].sort((a, b) => order[a[1].severity] - order[b[1].severity] || b[1].items.length - a[1].items.length);
if (!sorted.length) console.log('\nNo pattern findings.');
for (const [rule, { severity, why, items }] of sorted) {
  console.log(`\n[${severity}] ${rule} — ${items.length} found\n  ${why}`);
  for (const it of items.slice(0, MAX)) console.log(`  - ${it.where}${it.text ? '  ' + it.text : ''}`);
  if (items.length > MAX) console.log(`  … and ${items.length - MAX} more (use --max=${items.length})`);
}
console.log('\nNot checkable from the repo: store review status and rejection notes, App Privacy / Data safety answers, Play closed-test progress, push credentials uploaded to EAS, keystore backups, and whether account deletion works end to end.');
process.exitCode = 0;
