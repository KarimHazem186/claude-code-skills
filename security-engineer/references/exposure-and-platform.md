# Exposure and platform

Read this when a table, page, file or function is readable without login or by every user (public profiles, store pages, reviews, guest order status, invoices, share links), when adding database functions (RPC), uploads or storage buckets, when the app uses Firebase, when it fetches URLs that users give it, when writing `'use server'` files, CORS or cookie-session API routes (CSRF), Supabase Realtime channels or Edge Functions, links users enter (a website or listing URL), when an outside tool (n8n, Zapier, a POS) needs access, when adding Google Maps or Places, when encrypting a field (national ID, bank account, provider keys), or in an audit's dependency check. AWS accounts, IAM, S3 bucket policies and IMDS have their own file: [aws-access.md](aws-access.md).

## 1. A public read exposes every column

RLS filters rows, not columns. A `select` policy `using (true)` on `profiles`, `stores` or `reviews` returns **every column** (phone, email, address, `cost_price`) to anyone with the anon key: `supabase.from('profiles').select('*')` in the browser console. The page only showing the name doesn't matter.

**Fix, best first:**

1. **Split the table:** public fields in the public table, private fields in an owner-only table.

```sql
create table public.profiles (          -- readable by everyone
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_url text
);
create table public.profile_private (   -- owner only
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text,                            -- E.164, +201xxxxxxxxx
  address text
);
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
create policy "anyone reads profiles" on public.profiles for select to anon, authenticated using (true);
create policy "owner reads private" on public.profile_private for select to authenticated
  using (user_id = (select auth.uid()));
```

2. **Column grants** when splitting is too big a change right now. The client must then list the columns (`select('id, display_name')`); `select('*')` fails for those roles.

```sql
revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_url) on public.profiles to anon, authenticated;
```

A `security_invoker` view does **not** hide columns: the caller still needs read access to the base table, so they can query the table directly. A view without `security_invoker` bypasses RLS (audit check 5), so don't use that either.

**Server code and API JSON:** pick fields explicitly. In Next.js, a server component that passes a whole row (`<Profile user={user} />`) to a `'use client'` component serializes **every field** into the page HTML, including `password_hash`, `phone` and `cost_price`. The same goes for `res.json(user)` and `{...user}` in an API. Select only the needed columns, or map to a small object (`{ id, name, avatarUrl }`) before returning.

## 2. Pages and files opened without login

Guest order status, invoice/receipt PDFs, tracking pages and share links reached at `/orders/10234` or `/invoice/10234.pdf` with sequential ids let anyone walk through every customer's name, phone and address. Common in COD stores with guest checkout. (Order and invoice pages themselves belong to `store-engineer`; booking cancel links and calendar feeds to `booking-engineer`.)

- **Keyed by a long random token, never the order number:** 32 random bytes, stored as a hash, compared by the hash.

```js
import { randomBytes, createHash } from 'node:crypto';
const token = randomBytes(32).toString('base64url');               // goes in the link
const tokenHash = createHash('sha256').update(token).digest('hex'); // goes in the database
// lookup: where token_hash = sha256(token from URL) and expires_at > now() and revoked_at is null
```

- **Minimum personal data:** masked phone (`+2010•••••678`, `privacy-legal`'s `maskPhone()`), area or city instead of the full address, no email.
- **Expires** (for example 30 days after delivery) and **can be revoked** (a new link replaces the old one).
- **A wrong or expired token returns 404**, the same as a missing order, and the endpoint is rate-limited.
- Logged-in customers still open their orders through the normal owner check, not the token.

## 3. Database functions: anon can call them by default

Postgres gives `EXECUTE` on new functions to `public`, and Supabase also grants it to `anon` and `authenticated` by default. So every function in `public` can be called by visitors through `/rest/v1/rpc/<name>`, including a `security invoker` function that takes `p_user_id`, or a `security definer` admin helper.

Every new function in an exposed schema gets an explicit revoke and grant, in the same migration:

```sql
revoke execute on function public.redeem_coupon(uuid, text) from public, anon;
grant execute on function public.redeem_coupon(uuid, text) to authenticated;
-- server-only helpers: revoke from public, anon, authenticated and grant to service_role
```

The function still checks `auth.uid()` inside, and never trusts a user id passed as a parameter. Audit check 6 in `scripts/audit-access.sql` lists functions `anon` can execute. Functions that should be public (a store's product search) are fine to leave callable, but say so in a comment.

## 4. Storage and upload content

- **Check the file's first bytes on the server**, not the `Content-Type` header or the extension. Both are chosen by the client: an HTML or SVG file renamed `photo.png` passes them. Bucket `allowed_mime_types` also checks the declared type, so it's a first filter only.

```js
const SIGNATURES = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  'application/pdf': (b) => b.toString('latin1', 0, 5) === '%PDF-',
};
export function detectType(buf) {
  return Object.keys(SIGNATURES).find((t) => SIGNATURES[t](buf)) ?? null; // null = reject
}
// const buf = Buffer.from(await file.arrayBuffer()); if (!detectType(buf)) return 400
```

  A library such as `file-type` covers more formats; ask before adding the dependency.
- **Strip EXIF/GPS from user photos before storing them.** A photo taken on a phone usually carries the GPS position where it was taken (often the seller's or patient's home), the phone model and the time. Anyone who downloads a listing, avatar or review photo can read it. Re-encode on the server; with `sharp` (often already installed with Next.js; check `package.json`, and ask before adding it), metadata is dropped unless you call `withMetadata()`/`keepExif()`:

```js
import sharp from 'sharp';

export async function cleanPhoto(buf) {            // buf: the upload, after detectType() accepted it
  return sharp(buf, { limitInputPixels: 40_000_000 }) // refuse "decompression bomb" images
    .rotate()                                      // apply the EXIF orientation to the pixels first
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })                         // re-encoded output: no EXIF, GPS, XMP or ICC
    .toBuffer();
}
// store cleanPhoto(buf) under <user_id>/<uuid>.webp; never store the original
```

  Tested with sharp 0.35: a JPEG with GPS EXIF came out with no EXIF/XMP/ICC; without `.rotate()` a portrait phone photo is stored sideways; adding `.withMetadata()` keeps the EXIF (don't). If the browser uploads straight to Supabase Storage, upload to a private `incoming/` path and have a server route or function clean it into the real path (re-encoding in the browser with a canvas also drops EXIF, but the server copy is the one to trust). Check the current sharp docs for option names in the installed version. PDFs and documents keep their own metadata (author, software); if that matters, say so rather than promise it's gone.
- **Serve user files as downloads** (`Content-Disposition: attachment`, plus `X-Content-Type-Options: nosniff`) unless they are images you re-encoded (resizing through an image library re-encodes; see `speed-engineer` for image handling). Supabase: `createSignedUrl(path, 60, { download: true })`.
- **Public buckets get no `select` policy on `storage.objects`.** Public URLs work without one, and a select policy lets anyone **list** every file name (which often contain names, IDs or order numbers).
- **Signed URLs last minutes, not days:** `createSignedUrl(path, 60)` (seconds) when the page opens the file. A signed URL valid for a year is a public link.
- ID cards, prescriptions, receipts and contracts always go in a private bucket with owner-scoped policies.
- **Direct-to-storage uploads: the limit lives at the storage side.** To avoid the serverless body limit, the browser often uploads straight to storage and your server never sees the bytes, so a check in the browser (or a `maxSize` prop) is all that stands between you and a 5 GB file or someone hosting their files on your account. Enforce it where the file lands:
  - **Supabase Storage:** set the bucket's file size limit and allowed MIME types (dashboard bucket settings, or `createBucket(name, { public: false, fileSizeLimit: '5MB', allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] })`; check the current docs for your plan's maximum). Let the server choose the path after auth with `createSignedUploadUrl(path)`; the browser uploads with `uploadToSignedUrl(path, token, file)`.
  - **Amazon S3:** a presigned **POST** with a `content-length-range` condition, an exact `Content-Type` and a key the server chose (a presigned PUT has no size condition unless you sign the length). Code, bucket policies and Block Public Access: [aws-access.md](aws-access.md) §4.
  - **Cloudflare R2:** no presigned POST (only GET, HEAD, PUT and DELETE; check the current R2 docs). Presign a PUT with the exact `ContentType` signed, keep the expiry short, and after the upload check the stored size with a `HEAD` and delete anything too large; small files can go through your server instead.
  - **Cloudinary:** signed uploads only in production: your server creates the signature after auth, for the folder, public id and allowed formats it chooses. An **unsigned preset** can be used by anyone who reads it from the page. Check the current Cloudinary docs for size limits on uploads.
  - Before attaching the uploaded object to a record, check its stored size and type on the server (object metadata, and the first bytes for anything served back), and clean up objects that were never attached.

## 5. Firebase: the rules are the RLS

Anyone with the app's public Firebase config can call Firestore, Realtime Database and Storage directly. The security rules are the only thing between them and the data. A 2025 leak of users' ID photos from a dating-safety app came from an open Firebase Storage bucket.

- **No `allow read, write: if true`** (test mode, or test mode with a date that keeps getting extended), and **no plain `if request.auth != null` on private data**: anyone can sign up.
- Every private path checks the owner, on reads against `resource.data` and on writes against `request.resource.data`, including which fields may change. Storage paths are scoped to the user (`users/{uid}/...` with `request.auth.uid == uid`).
- Test the rules with the Firebase emulator before launch, and look at the rules in the console for each database and bucket, not just one.
- Rule syntax and features change: **check Firebase's current security rules docs** before writing them. Firebase Admin SDK on the server bypasses rules, so that code does its own checks (SKILL.md area 1).

## 6. Framework advisories and npm installs

- **In every audit, compare the exact installed versions** (`next`, `react`, `react-dom`, the auth library) with current critical security advisories (the GitHub advisory database, `npm audit`, the framework's security page) and say plainly when one applies. Example: CVE-2025-29927 let a single `x-middleware-subrequest` header skip Next.js middleware on affected self-hosted versions; compare with the advisory for the fixed versions. Apps whose only auth check is middleware were fully open.
- **Don't rely on middleware alone** (SKILL.md area 3). On a VPS behind nginx, also strip that header at the proxy: `proxy_set_header x-middleware-subrequest "";`.
- **Install scripts run code on `npm install`.** In 2025, worms and hijacked maintainer accounts published malicious versions of popular packages that stole `.env` files and npm/GitHub tokens on install.
  - Don't upgrade to a version published in the last few days; let it age (some package managers have a minimum release age setting; check the current docs).
  - Consider `ignore-scripts=true` in `.npmrc`, then allow the few packages that really need a build step. Check what your package manager does by default (some no longer run dependency scripts unless allowed).
  - `npm ci` with a committed lockfile in CI and deploys (`devops-engineer` owns this).
  - **If a known-compromised version was installed** on a machine: treat every secret on it as leaked (`.env` files, npm and GitHub tokens, cloud keys). Rotating them is the user's step in each provider; then remove the package version and reinstall from a clean lockfile.

## 7. SSRF: check the address you actually connect to

A check on the hostname string is bypassed by a public URL that redirects to `http://169.254.169.254/` (cloud metadata, which can hold the server's cloud credentials), by a DNS name that resolves to `127.0.0.1`, and by forms like `http://2130706433/`, `http://0/`, `http://[::1]/` or `http://[::ffff:127.0.0.1]/`. This hits link previews, "import image from URL", webhooks you call and AI agent fetch tools.

Rules: https only; resolve the host and check every resolved IP (v4 and v6); connect to the checked IP; follow redirects manually and re-check each hop (max 3); cap size and time; never return the raw response, status or error text to the user.

```js
import dns from 'node:dns';
import net from 'node:net';
import https from 'node:https';

const v4 = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) v4.addSubnet(ip, bits, 'ipv4');
const v6 = new net.BlockList(); // separate list: v6 rules can also match IPv4 addresses
for (const [ip, bits] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) v6.addSubnet(ip, bits, 'ipv6');

export function isBlockedIp(ip) {
  if (net.isIP(ip) === 4) return v4.check(ip, 'ipv4');
  if (net.isIP(ip) !== 6) return true;
  const mapped = ip.toLowerCase().match(/^::ffff:(.+)$/); // ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (mapped) {
    const tail = mapped[1];
    if (net.isIP(tail) === 4) return v4.check(tail, 'ipv4');
    const [hi, lo] = tail.split(':').map((h) => parseInt(h, 16));
    return v4.check([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'), 'ipv4');
  }
  return v6.check(ip, 'ipv6');
}

// Passed as `lookup`, so the socket connects to the exact address checked here.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (addresses.some((a) => isBlockedIp(a.address))) return callback(new Error('blocked address'));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

export function safeGet(rawUrl, { maxBytes = 2_000_000, timeoutMs = 5000 } = {}) {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:') throw new Error('https only');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && isBlockedIp(host)) throw new Error('blocked address'); // IP literals skip lookup
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: safeLookup, timeout: timeoutMs }, (res) => {
      // No automatic redirects: return the target; the caller calls safeGet again (max 3 hops).
      if (res.statusCode >= 300 && res.statusCode < 400) {
        res.resume();
        return resolve({ redirect: res.headers.location ? new URL(res.headers.location, url).href : null });
      }
      let size = 0;
      const chunks = [];
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) req.destroy(new Error('too large'));
        else chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
```

Global `fetch` has no `lookup` option, so a check before `fetch(url)` leaves a gap (DNS can answer differently the second time); use `https.get` as above. On a cloud VM, also turn on the provider's metadata protection as the user's step: on AWS, require IMDSv2 with hop limit 1, and remember ECS task credentials at `169.254.170.2` need no token (only an unguessable path), so this check stays ([aws-access.md](aws-access.md) §5).

## 8. Every export in a `'use server'` file is an action

A file that starts with `'use server'` turns each exported async function into a server action: an endpoint the browser can call with any arguments it likes. TypeScript types are not checked at runtime, so `cancelOrder(orderId: string)` can receive an object, `null` or someone else's id. Newer Next.js versions leave unused actions out of the client bundle, but don't rely on that: treat every export as public.

```ts
// app/orders/actions.ts
'use server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth.server';
import { cancelOwnOrder } from '@/lib/orders.server';

const CancelOrder = z.object({ orderId: z.string().uuid() });

export async function cancelOrder(input: unknown) {
  const user = await requireUser();               // 1. who is calling (throws if nobody)
  const { orderId } = CancelOrder.parse(input);   // 2. runtime check of the arguments
  await cancelOwnOrder(orderId, user.id);         // 3. the query filters by owner: where id = $1 and user_id = $2
  return { ok: true };                            // return only what the page needs, never a whole row
}
```

- Helpers (`getOrderForAdmin`, `sendInvoiceEmail`, `recalcTotals`) live in a separate file with `import 'server-only'` at the top and **no** `'use server'`, so they can't be called from the browser.
- Values a form sends in hidden fields, or passes with `.bind(null, id)`, come from the browser like any other argument: check ownership on them too.
- An action that changes money, plans or roles follows the same rules as an API route (area 3, area 4), and its own rate limit if it sends email or SMS.

## 9. CORS: a fixed list of exact origins (and CSRF)

CORS decides which other sites may read your API's responses in a user's browser. With `credentials: true`, an allowed origin reads responses made with the user's cookies. The holes:

- `cors({ origin: true, credentials: true })` (Express `cors` package): reflects any origin, so every site is allowed.
- Copying `req.headers.origin` into `Access-Control-Allow-Origin`: the same.
- Pattern checks: `/myshop\.example/` also matches `https://myshop.example.evil.com`; `origin.endsWith('myshop.example')` also matches `https://evilmyshop.example`. Allowing the origin `null` lets sandboxed iframes and local files in.

```js
// Express: an array of exact strings
app.use(cors({ origin: ['https://myshop.example', 'https://admin.myshop.example'], credentials: true }));

// Next.js route handler or anything without the cors package
const ALLOWED_ORIGINS = new Set(['https://myshop.example', 'https://admin.myshop.example']);
export function corsHeaders(origin) {
  const headers = { Vary: 'Origin' };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}
```

Tested with node: the two listed origins pass; `https://myshop.example.evil.com`, `https://evilmyshop.example`, `http://myshop.example`, `null` and a missing origin get no allow header. Keep the list in env per environment (localhost only in development). A same-origin app (pages and API on one domain) needs no CORS headers at all. CORS is not access control: a server-to-server caller ignores it, so every route still checks the user (area 3).

**CSRF: CORS stops other sites reading, not sending.** Any site can make the visitor's browser POST to `/api/account/email` with their cookie. `SameSite=Lax` blocks most of this, but not when the frontend and API sit on different domains and the cookie is set `SameSite=None`, and not from a sibling subdomain that hosts user content (it counts as "same-site"). Next.js server actions compare `Origin` with the host themselves; route handlers, `pages/api` and Express routes don't. Every state-changing route that relies on a session cookie checks where the request came from:

```js
const APP_ORIGIN = new URL(process.env.APP_URL).origin; // fixed env URL, never the Host header

export function isSameOrigin(req) {
  const site = req.headers.get('sec-fetch-site');        // sent by current browsers
  if (site) return site === 'same-origin';
  return req.headers.get('origin') === APP_ORIGIN;       // fallback; a missing Origin is refused
}
// in POST/PUT/PATCH/DELETE handlers that use the cookie session:
// if (!isSameOrigin(req)) return new Response('Forbidden', { status: 403 });
```

Tested with node: `Sec-Fetch-Site: same-origin` and `Origin: https://myshop.example` pass; `same-site` (a sibling subdomain), `cross-site`, `none`, `Origin: https://shop.myshop.example`, `null`, `https://myshop.example.evil.com` and no headers at all are refused. A CSRF token (the framework's or the auth library's) is the other option. When the API must be called cross-site, send the access token in an `Authorization: Bearer` header instead of a cookie: other sites can't attach it. Never set `SameSite=None` on a session cookie without one of these.

## 10. Supabase Realtime: private channels

Broadcast and Presence channels are public by default: anyone with the anon key (it is in every visitor's browser) who guesses the name `chat:room-123` or `orders:store-7` can listen, and send. Two safe options:

- **Postgres Changes** on a table that has RLS: each subscriber receives only the rows its select policy allows (check the current Supabase docs for the limits at high traffic).
- **Private channels** for Broadcast and Presence: the client opens the channel with `{ config: { private: true } }`, and RLS policies on `realtime.messages` decide who may receive (select) and send (insert). The owner can also turn off public channels in the project's Realtime settings (check the current docs for the setting name).

```js
// (older supabase-js: call `await supabase.realtime.setAuth()` first; check the current docs)
const channel = supabase.channel(`room:${roomId}`, { config: { private: true } });
```

```sql
-- Only members of the room can listen and send on "room:<id>"
create policy "room members receive" on realtime.messages for select to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and exists (
    select 1 from public.room_members m
    where m.user_id = (select auth.uid())
      and 'room:' || m.room_id::text = (select realtime.topic())
  )
);

create policy "room members send" on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and exists (
    select 1 from public.room_members m
    where m.user_id = (select auth.uid())
      and 'room:' || m.room_id::text = (select realtime.topic())
  )
);
```

Test it like any RLS: a second account that is not a member subscribes to the same topic and must get nothing. Never put personal data in a channel name.

## 11. Outside tools (n8n, Zapier, Make, a POS, scripts): their own scoped key

The quick way is pasting `SUPABASE_SERVICE_ROLE_KEY` (or the DB owner's connection string) into the n8n Supabase/Postgres node. That key skips RLS and every rule the app enforces (server totals, stock, posted-document locks, the audit log), and anyone with editor access to the tool can read it. One shared `API_KEY` env var is the next mistake: it never expires, can't be revoked for one caller, and every action is logged as nobody.

Instead, pick one:

- **A scoped app route with a per-caller API key** (the default). The route calls the same server functions the UI uses, so every rule still applies. Each caller gets its own key: a name ("n8n orders sync"), scopes (only the actions it needs, e.g. `orders:read`), the key stored as a hash and shown once, `last_used_at`, and revoke. Its writes go to the audit log as that key, and it has its own rate limit.

```sql
create table api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null unique,
  prefix text not null,                    -- first characters, to recognise the key in the list
  scopes text[] not null,                  -- e.g. {orders:read}
  created_by uuid not null,
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table api_keys enable row level security; -- no policies: only server code reads it
```

```js
import crypto from 'node:crypto';

export function newApiKey() {
  const key = 'myshop_' + crypto.randomBytes(32).toString('base64url'); // shown to the owner once
  return { key, hash: hashKey(key), prefix: key.slice(0, 12) };          // store hash + prefix only
}
export function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');           // random 256-bit key: a fast hash is fine
}
export async function requireApiKey(req, action, db) {
  const m = /^Bearer (myshop_[A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization') ?? '');
  if (!m) return null;                                                     // → 401
  const row = await db.findKeyByHash(hashKey(m[1]));                       // unique index on key_hash
  if (!row || row.revoked_at || !row.scopes.includes(action)) return null; // → 401/403
  await db.touch(row.id);                                                  // last_used_at = now()
  return row;                                                              // row.name goes into the audit log
}
```

  Tested with node: a valid key with the scope passes; the same key for another action, an unknown key, a missing header and a revoked key return `null`.
- **A dedicated database role** when the tool must talk to the database (reports, a BI tool): a login role with `select` (or `execute` on a few functions) on only the tables it needs, never the owner, `postgres` or `service_role`. Writes go through functions that apply the same checks as the app.

In n8n, keep the key in n8n's credentials store, not in a node's text field. If the service-role key was already pasted into a tool, rotate it (the user's step in the Supabase dashboard) and update the app's own env.

## 12. Google Maps and Places keys

The browser key (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) is public by design: anyone can copy it from the page. Unrestricted, it gets used on other sites and billed to the owner's card. The user's steps in Google Cloud Console:

- **Restrict the browser key by HTTP referrer** (`https://myshop.example/*`, `https://www.myshop.example/*`; localhost only on a separate dev key) **and by API** (only the ones used, e.g. Maps JavaScript API and Places API). A mobile app gets its own key restricted to the Android package / iOS bundle id. A server key (geocoding, distance) is server-only, never `NEXT_PUBLIC_`, and restricted by IP where the host has fixed IPs.
- **Set a daily quota cap per API and a billing budget alert.** A budget alert only emails; the quota cap is what stops the spending.
- **Places Autocomplete with session tokens:** one token per search session (created when the user starts typing, ended when they pick a place), so the keystrokes and the place details are billed as one session instead of per request. Debounce input, restrict to Egypt (`componentRestrictions: { country: 'eg' }` or the newer API's equivalent), and request only the fields needed. Check the current Google docs for pricing and the exact option names, which changed with the new Places API.
- Cache geocoding and distance results per address or pin on the server instead of calling them on every cart render (store the result with the address).

## 13. Field-level encryption (national ID, bank account, provider keys)

Asked to "encrypt the national ID", AI usually writes AES-CBC with a fixed IV, a key in the code, or MySQL `AES_ENCRYPT(col, 'key')`. The last one puts the key in the SQL text, so it lands in the general and slow query logs, the Prisma query log and any APM trace. Encrypt in the app instead:

```js
// src/lib/field-crypto.js (server only)
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
// FIELD_KEYS="v2:<base64 32 bytes>,v1:<base64 32 bytes>" newest first, from env or a KMS (never the DB or the code)
// FIELD_HASH_KEY="<base64 32 bytes>" a separate key for the lookup column
const keys = new Map(process.env.FIELD_KEYS.split(',').map((kv) => { const [v, b] = kv.split(':'); return [v, Buffer.from(b, 'base64')]; }));
const current = [...keys.keys()][0];
const hashKey = Buffer.from(process.env.FIELD_HASH_KEY, 'base64');

export function encryptField(plain, aad) {            // aad binds the value to its place: `${tenantId}:employees.national_id`
  const iv = randomBytes(12);                          // a new random IV for every value
  const c = createCipheriv('aes-256-gcm', keys.get(current), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [current, iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function decryptField(stored, aad) {
  const [v, iv, tag, ct] = stored.split(':');
  const d = createDecipheriv('aes-256-gcm', keys.get(v), Buffer.from(iv, 'base64')); // unknown version → throws
  d.setAAD(Buffer.from(aad)); d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'); // tampered → throws
}
export const needsReencrypt = (stored) => !stored.startsWith(current + ':');
export function lookupHash(value, tenantId) {          // normalize, then HMAC: for search and uniqueness
  const n = String(value).replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x6F0).replace(/[\s-]/g, '');
  return createHmac('sha256', hashKey).update(`${tenantId}:${n}`).digest('hex');
}
```

- **Columns:** `national_id_enc varchar(255)` (the `v1:iv:tag:ciphertext` string) and `national_id_hash char(64)` with `@@unique([tenantId, nationalIdHash])`. Search "find employee by national ID" by the hash, never by decrypting every row.
- **Rotation:** add the new key first in `FIELD_KEYS`; new writes use it, old values still decrypt, and a batch job re-encrypts rows where `needsReencrypt` is true. Remove the old key only when no row uses it. The hash key rotates only with a full recompute of the hash column.
- **Never** `AES_ENCRYPT`/`pgp_sym_encrypt` with the key in the query, a fixed IV, ECB/CBC without authentication, or a key in the repo or the database.
- **Decrypt in one server path only**, the one that shows the value. Screens show the last 4 digits (`****4567`); the full "reveal" is permission-checked and written to the audit log. Encrypted values (and their plaintext) never go into logs, exports, the search index (`search-engineer`) or AI prompts (`ai-features-engineer`).
- **Don't encrypt what the app must sum, sort or filter by range**, such as salaries and amounts: hide those by role (role-aware selects and `redact()`, `admin-dashboard` access-and-roles) and keep the database itself private.
- Per-tenant provider keys (payment, SMS, WhatsApp) use the same functions with `aad = ${tenantId}:provider_keys.paymob`.

Tested with node 24: two encryptions of the same value differ; a value written with key `v1` still decrypts after `v2` becomes current and is flagged for re-encryption; a value copied to another tenant's row (different `aad`) and a changed byte both throw; `٢٩٠٠١٠١١٢٣٤٥٦٧` and `2900 1011-234567` give the same hash, and the same number gives different hashes in two tenants. Add a startup check that every key is 32 bytes.

## 14. Supabase Edge Functions with JWT verification off

By default the gateway accepts a call to an Edge Function only with a valid Supabase JWT. To receive a webhook (or because the project uses the newer API keys, below), AI turns that off (`supabase functions deploy fn --no-verify-jwt`, or `verify_jwt = false` under `[functions.fn]` in `supabase/config.toml`). The function is then a public URL unless its code checks the caller. If it also uses the service-role client and reads `user_id` from the body, anyone can call it and act as any user.

- **A function with verification off checks the caller itself, first thing:** the provider's signature on the raw body (payments-engineer for payment webhooks), or a shared secret in a header for cron and internal calls, compared in constant time:

```js
import { createHash, timingSafeEqual } from 'node:crypto';

export function secretEquals(given, expected) {
  if (!expected) throw new Error('secret not configured');           // an unset env var must not match "undefined"
  const a = createHash('sha256').update(String(given ?? '')).digest(); // equal-length buffers whatever the input
  const b = createHash('sha256').update(String(expected)).digest();
  return timingSafeEqual(a, b);
}
// if (!secretEquals(req.headers.get('x-cron-secret'), Deno.env.get('CRON_SECRET'))) return new Response('Unauthorized', { status: 401 });
```

  Tested with node: the right secret passes; a shorter or different one, a missing header and the string `"undefined"` fail; an unset expected secret throws. Use the same helper for cron routes and per-caller API keys anywhere (`===` leaks timing).
- **A function that acts for a user keeps verification on, or verifies the JWT itself.** The gateway check may not work with the newer publishable/secret API keys and asymmetric JWT signing keys, where Supabase may tell you to deploy with `--no-verify-jwt` (check the current Supabase docs). Either way, verify the caller's JWT as the first line of the function and refuse without it: create the client with the request's `Authorization` header and call `supabase.auth.getClaims(token)` or `supabase.auth.getUser()` (whichever helper the current docs give), then read the user from the verified result. Never take `user_id` from the body, and use the service-role client only for the step that needs it, after the user and their rights are checked.
- **Audit:** list every function in `supabase/functions/` and every `verify_jwt = false` / `--no-verify-jwt` in `config.toml`, deploy scripts and CI. Each one needs a signature or shared-secret check (webhooks, cron) **or** an in-code JWT check (user functions).

## 15. Links users enter: allow only safe schemes

A seller's "website" field, a listing link or a profile URL saved as `javascript:fetch('/api/…')` runs in the viewer's session on click. React 19 blocks `javascript:` in `href`, but Vue `:href`, Svelte, older React, `window.open(url)`, `location.href = url` and markdown renderers don't. Check the value on the server when it is saved, and again before use if old rows exist:

```js
export function safeLink(input) {
  let u;
  try { u = new URL(String(input ?? '').trim()); } catch { return null; }   // relative or junk → reject
  return ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) ? u.href : null;
}
// <a href={link} target="_blank" rel="noopener noreferrer nofollow">
```

Tested with node: `javascript:alert(1)`, ` JaVaScRiPt:…`, `java\tscript:…` (the parser drops tabs), `data:text/html,…`, `vbscript:…`, `file:///…`, `//evil.example`, `/relative`, `evil.example`, `""` and `null` return `null`; `https://`, `http://`, `mailto:` and `tel:` links pass. Drop `http:` if the app doesn't need it. `nofollow` stops user links from passing search ranking to spam sites; for redirects taken from the request use the `?next=` check instead ([accounts-and-sessions.md](accounts-and-sessions.md) §7).
