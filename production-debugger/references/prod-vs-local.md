# Is production running the fix? Production vs local differences, Next.js caching

Read this when the user says "it works locally but not in production", "I fixed it but it still doesn't show", or a bug appears only after a deploy. It covers checking what production really runs, every cache between the code and the user, and the usual differences between a laptop and a server. Next.js and platform caching defaults change between versions: check the project's version and current docs before stating a default (checked 2026-12-13).

---

## 1. Does production run the fix?

Check in this order; stop when you find the gap.

| Question | How to check (read-only) | Typical finding |
|---|---|---|
| Is the fix committed? | `git status`, `git log --oneline -5` | Changes still uncommitted |
| Is it pushed? | `git log origin/main..HEAD --oneline` (uses the last fetched state; `git fetch` only with the user's ok) | Fix commit exists only on the laptop |
| Did a deploy start? | CI run for that commit (GitHub Actions tab, `gh run list --limit 5`), platform deployments list | Push went to another branch, or the workflow only runs on `main` |
| Did it succeed? | Deploy log: build errors, failed health check, automatic rollback | `next build` failed on the server (type error, case-sensitive import) so the old version stayed |
| Which commit is live? | `/api/version` route returning the commit; Vercel deployment details (commit sha); on a VPS `git -C /srv/app log -1 --oneline`, `cat .next/BUILD_ID`, `docker inspect <container> --format '{{.Config.Image}}'` | Live commit is older than the fix |
| Is the new process running? | `pm2 describe <app>` (uptime, restarts), `docker compose ps` (created time), `systemctl status <service>` | Code pulled but PM2 never reloaded; container not recreated |
| Do **all** instances run it? (bug "1 in 3 times") | Send the same request 10–20 times and compare; have `/api/version` also return the host or instance id; list every process, server and worker (`pm2 ls`, `docker ps` on each host, the platform's instances or regions, queue workers) and check each one's commit | One PM2 instance, a second VPS or a worker still runs the old build; an in-memory cache, session or rate limiter differs per instance |

Proof that a commit is live: `git merge-base --is-ancestor <fix-sha> <deployed-sha> && echo included`.

A tiny version endpoint makes this a one-request check (suggest it as a next step, don't add it unasked during an incident):

```ts
// app/api/version/route.ts
import os from 'node:os';

export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? 'unknown',
    instance: `${os.hostname()}:${process.env.NODE_APP_INSTANCE ?? process.pid}`, // which server/process answered
  });
}
```

(`VERCEL_GIT_COMMIT_SHA` is a Vercel system env var; on a VPS set `GIT_COMMIT` in the deploy script. `os.hostname()` is the container id in Docker and the machine name on a VPS; `NODE_APP_INSTANCE` is set by PM2 in cluster mode. Don't use `process.env.HOSTNAME`: Next.js's Docker image sets it to `0.0.0.0` in every container.)

If the fix is correct but not live: **don't touch the code.** Give the exact command (`git push origin main`, the deploy script, "Redeploy" in the platform) and the check to run after.

---

## 2. Caches between the code and the user (outside in)

| Layer | How to see it | How to get past it |
|---|---|---|
| Browser | Reproduce in a private window or another device | Hard reload (Ctrl+Shift+R); clear site data |
| Service worker | DevTools → Application → Service workers; `public/sw.js`, `next-pwa`, Workbox | "Update on reload"/unregister for testing; the real fix is a versioned SW with `skipWaiting` + `clients.claim` and network-first for HTML |
| CDN / proxy | `curl -sI https://myshop.example.com/page` → `age`, `cache-control`, `x-vercel-cache` (HIT/MISS/STALE), `cf-cache-status` (HIT/DYNAMIC/BYPASS), nginx `X-Cache` if configured | A purge is a production action (user's yes); HTML should not have long `max-age`/`immutable` |
| Next.js full route cache / ISR | `next build` output marks each route static (○), SSG (●) or dynamic (ƒ); `export const revalidate = 86400`, `dynamic = 'force-static'` | `revalidatePath`/`revalidateTag` after writes, a shorter `revalidate`, or `dynamic = 'force-dynamic'` for per-user pages |
| Next.js data cache | `fetch(url, { cache: 'force-cache' })`, `next: { revalidate }`, `unstable_cache`, `'use cache'` (newer versions) | Tag and revalidate on change; per-user data never in a shared cache |
| Static assets | Hashed `/_next/static/...` files are safe to cache forever; images in `public/` with the same name are not | Rename the file or add a version query after replacing an image |

Caching defaults differ by version (for example, `fetch` and GET route handlers were cached by default in Next.js 14 and not by default in 15): read the version in `package.json` and check current docs before saying what is cached.

`immutable` or a long `max-age` on HTML (an nginx `location /` that replaces the app's header, a CDN rule "cache everything") means users keep the old page, which points at old JS chunks, after every deploy. HTML should be `no-cache` or short `s-maxage` with revalidation; long caching only for hashed assets. A `Cache-Control` set in `next.config` `headers()` for pages may be overridden by Next.js in production (check the docs for the project's version): always check the real response with `curl -I` rather than the config.

---

## 3. Production vs local: the usual differences

| Difference | What happens | How to check / fix |
|---|---|---|
| **Env var missing on the server** | `undefined` at runtime → "Something went wrong", HMAC check fails, DB connects to nothing | Compare names in `.env.example` with what the code reads and what the platform has (names only). On Vercel, changing an env var needs a redeploy |
| **Env var present but different** | A trailing space or newline, surrounding quotes, a PEM key whose `\n` stayed literal, or another value in Vercel Preview than Production: HMAC and signature checks fail only in production | Compare without printing the value: log the length and a short hash once in both places (`crypto.createHash('sha256').update(v).digest('hex').slice(0, 8)`), then remove the log. Trim on read; for multi-line keys `.replace(/\\n/g, '\n')`; check the env scope (Production / Preview / Development) |
| **`NEXT_PUBLIC_*` baked at build** | The value is inlined into the JS during `next build`; a `?? 'http://localhost:3000'` default or a value set after the build ships to users | Set it before building, rebuild, redeploy. Prefer relative URLs (`/api/...`) for same-site calls |
| **Build-time vs runtime env in Docker** | `ARG`/build env used for `NEXT_PUBLIC_*`, runtime `env_file` for server secrets; mixing them up gives empty values | Check the Dockerfile and compose file |
| **Data shape** | Real data has Arabic with tashkeel, ة/ه, أ/إ/آ/ا, ى/ي, Arabic-Indic digits, nulls, empty strings, emoji, very long lists, rows from before a migration | Reproduce with a masked production sample; never assume the local seed is representative |
| **Time zone** | Server in UTC; "today's orders", date filters and cron run 2–3 hours off Cairo | Store UTC, convert at display/boundaries with an explicit zone (`devops-engineer` has the time-zone rules) |
| **Case-sensitive paths** | `import Header from '@/components/header'` with a file `Header.tsx` works on Windows/macOS, fails `next build` on Linux | Match the case exactly; `git mv` to rename (a case-only rename needs a two-step move on Windows) |
| **Node version** | API missing, different `Intl` data | `engines` in `package.json`, `.nvmrc`, the Docker base image |
| **Static vs dynamic rendering** | A page that reads cookies or the user made static at build shows the same (first or empty) data to everyone | `next build` route table; `force-static` + `cookies()` is a red flag |
| **Proxy and cookies** | Behind nginx/Cloudflare: `req.protocol` is http, the IP is the proxy's, `Secure` cookies not set on http, `SameSite=None` without `Secure` dropped | `X-Forwarded-Proto`/`X-Forwarded-For` trusted from the proxy only; cookies `Secure` on https |
| **CSS and RTL** | Classes built dynamically (`text-${color}`) purged by Tailwind; an icon `text-white` on a white header only in `dir="rtl"`; `ml-`/`mr-` instead of `ms-`/`me-` | Reproduce in Arabic and at phone width; fix in both languages (`ux-designer` owns the RTL rules) |
| **One browser or device** | Checkout breaks only for visitors from Facebook or Instagram ads (the in-app browser), only on an old iOS (`structuredClone` missing), or the page crashes with `removeChild`/`insertBefore` errors because Chrome's auto-translate rewrote the Arabic page under React | Read the User-Agent of the failing requests (access log, error tracking); reproduce in that browser (Android remote debugging, an iOS simulator or real device, opening the link inside the app); check `browserslist` and polyfills; `translate="no"` on the root (or the dynamic part) when auto-translate breaks it |
| **Minification / server-client split** | Code relying on function names, `window` in a server component, a secret used in client code (undefined in the browser) | Reproduce with `next build && next start` |

Local production-like run: `next build && next start` with the same env names (placeholder values), `TZ=UTC`, and the production-shaped sample. `next dev` hides most of these differences.
