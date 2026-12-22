# Cleanup: proving code and packages are unused

Read this in Cleanup mode, and before deleting any file, export or dependency.

The rule: **a candidate is not unused until you have proof.** The script and tools give candidates; you give proof; the user gives the OK.

---

## 1. Where "unused" things are secretly used

A plain "no `import` found" misses these. Check each before calling something unused:

| Used by | Examples |
|---|---|
| Framework conventions (no import needed) | Next.js `app/**/page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `middleware.ts`, `instrumentation.ts`, `pages/**`, `public/**` assets referenced by URL |
| Config files | `next.config.*`, `postcss.config.*` (`autoprefixer`, `@tailwindcss/postcss`), `tailwind.config.*` plugins, `eslint.config.*` / `.eslintrc*` plugins, `prettier` plugins, `babel.config.*`, `jest.config.*`, `vitest.config.*`, `playwright.config.*` |
| CSS | Tailwind 4 `@import "tailwindcss"`, `@plugin "@tailwindcss/typography"`, fonts imported in CSS |
| `package.json` scripts | CLIs (`prisma`, `tsx`, `rimraf`, `cross-env`, `dotenv-cli`, `husky`, `lint-staged`, `concurrently`) |
| Types | `@types/x` is used if `x` (or Node/React) is used |
| Peer dependencies | `react-dom` for `react`, `@prisma/client` with `prisma`, `pg` for an ORM driver |
| Dynamic code | `import()` with a template string, `require(variable)`, `next/dynamic`, plugin names in strings |
| Other apps | A shared package in a monorepo, an API used by a mobile app, a webhook route called by Stripe |

## 2. Proof checklist per candidate

- [ ] Grep the name everywhere except `node_modules`/build output: code, config files, CSS, `package.json` scripts, `.github/workflows`, docs that are executed (Dockerfile).
  `git grep -n "moment"` · `git grep -n "OldBanner"` · for a file, grep its path without extension (`components/OldBanner`).
- [ ] Not a framework convention file (table above) and not referenced by URL.
- [ ] For a package: `npm ls <pkg>` shows whether something else depends on it (removing a top-level entry that's also a transitive dep is fine, but say so).
- [ ] After removal: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test` all pass.
- [ ] For a route or API endpoint: ask the user. Something outside the repo (a mobile app, a partner, a webhook, bookmarks, Google) may call it.

Tools that help (ask before installing; check their current docs): **knip** (unused files, exports and dependencies; understands many frameworks), **depcheck** (unused packages), `ts-prune`/`ts-unused-exports` (unused exports). They also produce false positives; the checklist still applies.

## 3. How to present the list (before deleting anything)

```markdown
### Will delete (proof: no references, build + typecheck pass in a dry run)
| Item | Kind | Proof |
| components/OldBanner.tsx | file | no import of "OldBanner" anywhere; not a route file |
| moment | dependency | 0 imports; dayjs is used in 6 files for the same job |

### Probably unused — your call
| lib/legacy-export.ts | file | no import, but name suggests an external script uses it |

### Keeping (looks unused but isn't)
| @tailwindcss/postcss | dependency | used in postcss.config.mjs |
| prisma | devDependency | used by "db:migrate" script |
```

Wait for the user's OK. Then delete in small batches (files → exports → packages), with `npm uninstall <pkg>` so the lockfile updates, and re-run the checks after each batch.

## 4. Duplicate libraries for the same job

| Job | Often found together | Usual keep |
|---|---|---|
| Dates | `moment`, `dayjs`, `date-fns`, `luxon` | The one used most; `moment` is in maintenance mode and large |
| HTTP | `axios`, `ky`, `node-fetch`, `got`, custom fetch wrappers | Built-in `fetch` (Node 18+), unless axios features are really used |
| Utilities | `lodash`, `underscore`, `ramda`, `lodash-es` | Native JS first; one of them for the rest |
| Validation | `zod`, `yup`, `joi`, `valibot`, `class-validator` | The one used most (zod in most Next.js apps) |
| Icons | `react-icons`, `lucide-react`, `@heroicons/react`, `@fortawesome/*` | The design system's set (`ux-designer`) |
| State | `redux`, `zustand`, `jotai`, `recoil` | The one used most; `recoil` is no longer maintained |
| Styling | Tailwind + `styled-components`/`emotion` | The one most components use |
| IDs | `uuid`, `nanoid`, `cuid` | `crypto.randomUUID()` where the format allows |

Migrating callers from one library to another is a Refactor, not a Cleanup: plan it in steps and do it after the dead code is gone.

## 5. Import cycles and barrel files

- **Cycles:** a module that imports itself through others (`a → b → a`) can give `Cannot access 'X' before initialization` only in the production build. Find them with `npx madge --circular --extensions ts,tsx src` or the `import/no-cycle` lint rule (ask before adding either); break each cycle by moving the shared piece into its own file.
- **Barrels:** an `index.ts` that re-exports a whole folder hides cycles, and one imported from a client component can drag server-only code (DB client, secrets) into the browser bundle. In app code, import from the file; keep a barrel only for a package's public entry.

## 6. Commented-out code, TODOs and console.log

- Commented-out code: delete it (git history keeps it). If it looks like a half-finished feature, list it and ask.
- Feature flags past their removal date: dead code. Remove the flag and the losing branch (confirm with the owner which side won).
- TODO/FIXME: don't delete; list the important ones (money, auth, data) in the report as next steps.
- `console.log` in app code: replace with the project's logger or remove; keep in scripts, seeds and CLIs.
