# Accounts and sessions

Read this when building or reviewing signup, login, password reset, magic links, email or phone change, social login (Google, Facebook, Apple), invites, custom JWT, or phone-OTP accounts, a redirect after login (`?next=`), logout or account switching on a shared device, Google sign-in branding (consent screen, custom auth domain), or when an account was taken over.

Setting names in the Supabase dashboard change over time. The steps below say what to look for; check the current Supabase docs for the exact place. Changing these settings is the user's step.

## 1. "Logged in" only means "has an account"

With Supabase, signup works through the API with the public anon key, even when the app has no signup page. Anyone can call `supabase.auth.signUp()` from the browser console and get the `authenticated` role.

- **Invite-only or staff-only app:** the user turns off public signups in Authentication settings ("Allow new users to sign up"). Invite people from the dashboard or with `auth.admin.inviteUserByEmail()` on the server.
- **Still check membership or role in every policy.** Turning signup off is one setting that can be switched back on later. The policy is the real check:

```sql
-- Wrong for anything that is not public: any signed-up stranger passes
create policy "staff read customers" on public.customers for select to authenticated using (true);

-- Right: only members of the staff table
create policy "staff read customers" on public.customers for select to authenticated
  using (exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active));
```

- The same applies outside Supabase: an Express or NextAuth app where `if (req.user)` is the only check on staff data is open to anyone who can register.
- **Password settings (the user's step in Authentication settings):** Supabase's default minimum password length is low; set a minimum (8 or more) and turn on leaked-password protection where the plan offers it (check the current docs for the setting and which plans have it). A custom auth library gets the same minimum on the server.

## 2. Changing email, phone or password

Anyone holding a stolen session (shared phone, borrowed laptop, XSS) can change the login email or phone to their own, reset the password, and keep the account for good.

- **Email change:** require a recent re-auth (or the current password) first, and keep Supabase's "Secure email change" on, so both the old and the new address must confirm. In custom auth, send a confirmation link to the new address and a notice with a "this wasn't me" link to the old one, and make the change only after the new address confirms.
- **Phone change:** require a recent re-auth (password or a code to the current email/phone) before sending the code to the new number. Check what the provider does by default; don't assume the old number is notified.
- **Password change:** require the current password, or a recent re-auth. In Supabase, `supabase.auth.reauthenticate()` sends a one-time code, and the change is `updateUser({ password, nonce })` (check the docs for your version; there is also a "Secure password change" setting to look for).
- **After any of these:** notify the old email/phone, end the other sessions (section 4), and log the event.

## 3. Never trust an email that was not verified

- **Keep email confirmation on** for email/password signups. With it off, an attacker registers `victim@gmail.com` first; when the real person later signs in with Google, some setups link both to the attacker's account.
- **Social login linking:** link a new provider to an existing account only when that provider marks the email verified. In Auth.js (NextAuth), never set `allowDangerousEmailAccountLinking: true` on a public app. With Supabase, check how automatic identity linking treats unverified emails in the current docs.
- **No access decision on an unverified email.** Admin allowlists (`email in ADMIN_EMAILS`), domain rules (`auth.jwt()->>'email' like '%@myshop.com'`) and "accept the invite if the email matches" all need the email verified first. Better: base admin rights on a roles table (SKILL.md area 1), not on the email.
- **Invites:** a single-use random token stored as a hash, with an expiry, sent to the invited address. Accepting needs the token **and** a signed-in user with that verified email. The token alone or the email alone is not enough.

## 4. Sessions and custom JWT

- **Password change or reset ends every other session.** Supabase: after the change, call `supabase.auth.signOut({ scope: 'others' })` (the current device stays signed in), or `scope: 'global'` from a "sign out everywhere" button. Custom auth: keep a `token_version` column (or a sessions table) and reject tokens whose version doesn't match.
- **Access tokens are short-lived** (minutes) and refreshed; a long-lived token can't be taken back.
- **If the app already has hand-written JWT** (Express + `jsonwebtoken`), don't rewrite it unasked, but fix these:

```js
import jwt from 'jsonwebtoken';

// Sign: short expiry, only an id and a version, never the role
const token = jwt.sign({ sub: user.id, tv: user.tokenVersion }, process.env.JWT_SECRET, {
  algorithm: 'HS256',
  expiresIn: '15m',
});

// Verify on every request: verify (never jwt.decode), pin the algorithm
const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
const current = await db.user.findUnique({ where: { id: payload.sub } });
if (!current || current.tokenVersion !== payload.tv) throw new Error('session ended');
// Password change/reset/logout everywhere: increment user.tokenVersion
```

  - `jwt.decode` does not check the signature: anyone can write any payload.
  - The secret is random, 32 bytes or more (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`), only in the server env, and different per environment.
  - Roles inside a token stay valid until it expires, even after the role is removed. **Re-read the role from the database** for admin and money actions.

## 5. Reset and magic links go only to your own domain

- **Build every emailed link from a fixed env URL**, never from `req.headers.host`, `X-Forwarded-Host` or `Origin`. An attacker who sends a reset request with `Host: evil.example` gets the victim's token sent to their own site.

```js
const link = new URL('/reset-password', process.env.APP_URL); // e.g. https://myshop.example
link.searchParams.set('token', token);
```

- **Supabase redirect allowlist** (Authentication → URL Configuration): the Site URL and exact production URLs only. No wildcards on shared hosting domains (`https://*.vercel.app/**`, `*.netlify.app`): anyone can create a project there, set it as `redirectTo`, and receive the login token. For preview deployments, allow only your own team's preview pattern if the docs support it, or use a separate Supabase project for previews.
- Redirects after login (`?next=`) inside your own app: section 7.

## 6. Phone-only accounts and recycled Egyptian numbers

Egyptian carriers give inactive numbers to new customers. With phone-OTP-only login, the new SIM holder logs straight into the previous owner's account, with their orders, saved addresses and saved payment methods. And a user who lost their SIM can't get back in at all.

- **A second recovery factor:** ask phone-only users to add a verified email (or another recovery method) after their first order or booking, and let them recover through it.
- **Long inactive + new device = extra check.** When an account unused for months (the user picks the threshold, for example 6 months) signs in with a phone OTP on a new device, show masked data only (`+20 10x xxx xx45`, city without street, card `•••• 4242`) and ask a confirmation question the new SIM holder can't answer from the phone alone (the email on file, or the area of the last delivery) before showing personal data or allowing checkout with a saved payment method. If they fail, offer "start a new account".
- **A documented "my number changed" flow for support:** verify through the email on file or through details of past orders (and an ID check for high-value accounts), never just "I'm the owner" on a call or WhatsApp. Log who changed it, notify the email on file, and end all sessions.
- **If the new holder starts a new account with that number,** detach the number from the old account (the old owner recovers it through the email on file) and never merge the two accounts.
- OTP delivery, limits and cost belong to `notifications-engineer`.

## 7. Redirect after login (`?next=`): same site only

A link like `https://myshop.example/login?next=//evil.example` sends the user to a fake site right after a real login (phishing that starts on your domain). `next.startsWith('/')` lets these through, because browsers treat them as another site: `//evil.example`, `/\evil.example` (`\` counts as `/`), and `/\t/evil.example` (tabs and newlines are removed). Parse the value and keep only a path on your own origin:

```js
// lib/safe-next.js: returns a same-site path, or the fallback
export function safeNext(next, fallback = '/') {
  if (typeof next !== 'string' || next.length > 2000) return fallback;
  if (!/^\/(?![/\\])/.test(next)) return fallback;          // one "/", then not "/" or "\"
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback; // control chars are stripped by URL parsers; "\" acts as "/"
  const base = new URL('https://app.invalid');
  const url = new URL(next, base);
  if (url.origin !== base.origin) return fallback;
  const path = url.pathname + url.search + url.hash;
  return /^\/(?![/\\])/.test(path) ? path : fallback;      // "/..//evil.example" normalizes to "//evil.example"
}

// usage: redirect(safeNext(searchParams.get('next'), '/account'))
```

Tested with node: `//evil.com`, `/\evil.com`, `/\t/evil.com`, `/..//evil.com`, `https://evil.com`, `javascript:alert(1)`, `evil.com` and `null` give the fallback; `/orders?id=1` and `/ar/account#x` pass unchanged; `/%2F%2Fevil.com` stays a path on your site (don't `decodeURIComponent` the result again). Use the same check for every redirect target taken from the request (logout, language switch, "back" links), and in a Supabase `/auth/callback` route on the `next` parameter.

## 8. Logout and account switch on a shared device

A cashier tablet, a clinic reception PC or a family phone is used by several people. After a logout, the next person logs in (or just presses Back) and sees the previous user's orders, patients or cart, because the data is still in the browser: the TanStack Query/SWR cache in memory, a Zustand `persist` store or other localStorage/sessionStorage keys (cart, drafts, profile), and the Next.js client Router Cache, which keeps protected pages after a soft `router.push('/login')`.

On logout, and when a different user signs in on the same browser, clear everything that belongs to the previous user, then load the next page fresh:

```js
// lib/logout.js (client): names below are this project's; adapt
export async function logout({ supabase, queryClient, posthog }) {
  await supabase.auth.signOut();               // or the auth library's sign-out; this also ends the server session
  queryClient?.clear();                        // TanStack Query: drop every cached query
  // SWR instead: await mutate(() => true, undefined, { revalidate: false });
  useCartStore.persist?.clearStorage();        // each Zustand store that uses persist
  for (const k of Object.keys(localStorage)) { // keys that hold user data carry a prefix, e.g. "u:<userId>:draft"
    if (k.startsWith('u:')) localStorage.removeItem(k);
  }
  sessionStorage.clear();
  posthog?.reset();                            // analytics: unlink the next visitor from this person
  window.location.assign('/login');            // a full page load, not router.push: drops the client Router Cache
}
```

- **Different user without a logout** (session expired, then someone else signs in): store the last user id, and on sign-in compare it with the new one. If it differs, run the same clearing before showing anything. Keys that hold user data include the user id (`u:<id>:cart`), so a stale key never shows up under the next person.
- **Protected pages and API responses send `Cache-Control: private, no-store`** so no shared cache or proxy keeps them. Next.js pages that read cookies are rendered per request; check the response headers in a production build (`next build && next start`). Whether the browser's Back button still shows a page from its back/forward cache differs by browser: test it with Back after logout, and if the page shows, re-check the session on `pageshow` (`event.persisted`) and reload.
- **Keep personal data out of persistent storage** where possible: a cart can hold product ids and quantities, not the customer's name, phone and address. Tokens follow the auth library's defaults (HttpOnly cookies on the web).
- **Verify:** sign in as user A, open orders and the cart, log out, sign in as user B on the same tab: B sees none of A's data, and the Back button after logout shows the login page, not A's page.
- Mobile (Expo) logout is `mobile-engineer`'s; the "log out" button and its wording are `ux-designer`'s.

## 9. Google sign-in shows `<project>.supabase.co`

With Supabase Auth, Google's account chooser says "Continue to abcdxyz.supabase.co" (the callback runs on the Supabase project URL). Egyptian users don't recognise it, abandon signup or report it as phishing. All of these are the user's steps in the dashboards:

- **Google Cloud OAuth consent screen** (Google Auth Platform → Branding in the current console): app name, logo, support email, the app's home page, privacy policy and terms links, the authorized domains (the app's domain and the Supabase domain), then publish the app to **Production** (in "Testing" only listed test users can sign in). Adding a logo or changing branding can need Google's brand verification, which takes days: do it well before launch.
- **Show the app's own domain:** Supabase's custom domain (for example `auth.myshop.example`) moves the auth callback to the app's domain. It is a paid add-on on some plans: check the current Supabase docs and pricing. After it is active, add the new callback URL (`https://auth.myshop.example/auth/v1/callback`) to the Google OAuth client's authorized redirect URIs and keep the old one until every client is updated.
- If neither is done, say so knowingly in the launch notes rather than leaving it to surprise users.
- **Verify:** sign in with Google from a private window on a phone: the screen shows the app's name and logo (and the app's domain if the custom domain is set).

## 10. The security events table (`security_events`)

At the Sensitive level the auth layer writes one row per sign-in, failed sign-in, lockout, password or 2FA change, new device, role change and refused permission check. `admin-dashboard` reads it for the user's activity timeline (`select created_at, event, ip from security_events where user_id = $1`), and the account-takeover checks in §6 read it too. The retention period is `privacy-legal`'s (rights-retention-consent.md §3, e.g. 90 days to 1 year); the IP stays with the row for that period because it is the evidence.

```sql
create table public.security_events (
  id          bigint generated always as identity primary key,
  user_id     uuid,                                   -- null when the email/phone matched no account
  event       text not null check (event in ('sign_in','sign_in_failed','lockout','password_change',
                                             '2fa_change','new_device','role_change','permission_denied')),
  ip          inet,                                   -- from your own proxy only (SKILL.md, client IP rule)
  user_agent  text,
  detail      jsonb not null default '{}',            -- ids and reasons only: never passwords, codes, tokens, full emails
  created_at  timestamptz not null default now()
);
create index security_events_user on public.security_events (user_id, created_at desc);
create index security_events_created on public.security_events (created_at);
alter table public.security_events enable row level security;          -- no client policy: written by the server (service role)
revoke all on public.security_events from public, anon, authenticated;

-- append-only: only the retention role may delete, and only old rows
create function public.security_events_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_user = 'security_retention' then return old; end if;
  raise exception 'security_events is append-only';
end $$;
create trigger security_events_append_only before update or delete on public.security_events
  for each row execute function public.security_events_append_only();
create role security_retention;
grant select, delete on public.security_events to security_retention;
create policy retention_only_old on public.security_events for all to security_retention
  using (created_at < now() - interval '90 days');    -- a floor: the job can never delete recent evidence
-- the job, as security_retention, in batches, outside local 00:00-03:00 (period from privacy-legal):
-- delete from public.security_events where id in (select id from public.security_events
--   where created_at < now() - interval '365 days' order by id limit 5000);
```

Write it from the server in the same place the auth decision is made (the login route, the Supabase auth hook or a database trigger on your own sign-in table); a failed write must not block a sign-in, but log the failure. Supabase Auth also keeps its own audit log (check the current docs for what it records and for how long); this table is the one your app controls and shows.

Tested on Postgres 16: the server role (standing in for `service_role`, which bypasses RLS) inserts a row; an unknown event name fails the check; `update` and `delete` by the owner are refused by the trigger; as `security_retention` the batch delete removes a 400-day-old row and keeps today's; `anon` gets "permission denied".
