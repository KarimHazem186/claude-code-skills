# Conventions, lint, format and TypeScript strictness

Read this in Conventions mode, and before adding or changing lint, format or `tsconfig` settings.

Adapt to what the project already has. Ask before adding a tool or plugin. Check the current docs of each tool for exact option names; config formats change between major versions (ESLint 9+ uses flat config `eslint.config.mjs`). **Next.js 16 removed `next lint` and the `eslint` key in `next.config`, and `next build` no longer runs ESLint:** the `lint` script and CI run `eslint .` directly, or lint never runs.

---

## 1. What to set, by Maintenance level

| Setting | Light | Standard | Strict |
|---|---|---|---|
| TypeScript `strict` | Leave as is (note it if off) | `true` (staged on old code) | `true` + `noUncheckedIndexedAccess`, `noImplicitOverride` |
| Lint | Framework default (`next/core-web-vitals`) | + `@typescript-eslint` recommended, `no-explicit-any` warn → error for new code, `no-floating-promises`, `no-empty` (with `allowEmptyCatch: false`), `no-console` warn outside scripts | + type-aware rules, import boundary rules (`no-restricted-imports` or `eslint-plugin-boundaries`), max-lines warning |
| Format | Prettier or Biome with defaults | Same, run in CI (`--check`) | Same + pre-commit (lint-staged) if the team wants it |
| CI | — | `lint`, `typecheck`, `test`, `build` on every PR (devops-engineer writes the file); DB types regenerated (`supabase gen types`, `prisma generate`) and the job fails on a diff | + dead-code check (knip), dependency rules |
| Conventions file | 5–10 lines in `CLAUDE.md` | 10–20 lines | + ADRs for patterns (system-designer template) |

## 2. `tsconfig.json` (Standard)

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "noFallthroughCasesInSwitch": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true
    // Strict level adds: "noUncheckedIndexedAccess": true, "noImplicitOverride": true
  }
}
```

Keep the framework's other options (Next.js sets `paths`, `plugins`, `jsx`, `moduleResolution`). Turning `strict` on in an existing project: see the staged plan in [refactoring.md](refactoring.md) section 5. Don't flip it and leave hundreds of errors or `@ts-ignore`s.

## 3. ESLint flat config sketch (Next.js + TypeScript, Standard)

```js
// eslint.config.mjs — adapt to the installed versions; check the docs
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals'; // @next/next + react + react-hooks + jsx-a11y
import nextTs from 'eslint-config-next/typescript';           // typescript-eslint recommended

export default defineConfig([
  globalIgnores(['.next/**', 'node_modules/**', 'dist/**', 'next-env.d.ts']),
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  { files: ['src/server/**', '**/server/**', 'prisma/**', 'scripts/**'], rules: { 'no-console': 'off' } },
]);
```

Tested with `eslint-config-next` 16.5 and ESLint 9.39 (`next` must be installed: the config loads its parser): a hook called inside an `if` gave a `react-hooks/rules-of-hooks` error, an effect missing a dependency an `exhaustive-deps` warning, plus `no-empty`, `no-explicit-any` and `no-console`. Don't build the config from `@next/eslint-plugin-next`'s rules alone: that drops the React Hooks rules and lint stays green on hook bugs. Older Next.js (15 and earlier) ships the legacy `next/core-web-vitals` config: use it through `FlatCompat` or the version's docs. `tseslint.config()` still works but ESLint's `defineConfig` is the current helper. After changing the config, check that `rules-of-hooks` errors on a throwaway file with a hook inside an `if`.

Strict level only: forbid data access from UI. Add these two objects to the array above; adjust the file list to where this project keeps data access, and run `npm run lint` before committing the rule.

```js
  {
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@prisma/client', '@/lib/db'], message: 'Data access only in lib/db, server/ folders, route handlers and server actions' },
      ] }],
    },
  },
  { files: ['lib/db.*', 'src/lib/db.*', 'src/server/**', '**/server/**', '**/app/**/route.ts', '**/app/**/actions.ts', 'prisma/**', 'scripts/**'],
    rules: { 'no-restricted-imports': 'off' } },
```

**Multi-tenant app without RLS (any level):** the tenant-scoped client (`system-designer` multi-tenant.md section 0) only protects code that uses it. Two guard rails make bypassing it a build failure instead of a review comment:

```js
  // only src/platform/** may import the unscoped client
  { files: ['src/**/*.{js,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [
      { group: ['**/db/platform', '**/db/platform.js'], message: 'Unscoped client: only in src/platform/**. Use req.db (forTenant).' },
    ] }] } },
  { files: ['src/platform/**', 'src/db/**'], rules: { 'no-restricted-imports': 'off' } },
```

```js
// scripts/check-raw-sql.mjs, run in CI: node scripts/check-raw-sql.mjs src
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
const root = process.argv[2] ?? 'src', allowed = `db${sep}raw${sep}`;
const bad = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'node_modules') walk(p); continue; }
    if (!/\.(m?[jt]sx?|cjs)$/.test(f)) continue;
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const where = `${relative('.', p)}:${i + 1}`;
      if (/\$(query|execute)RawUnsafe\b/.test(line)) bad.push(`${where} $…RawUnsafe is never allowed`);
      if (/\$(query|execute)Raw\b/.test(line) && !relative(root, p).startsWith(allowed)) bad.push(`${where} raw SQL outside ${root}/db/raw/`);
    });
  }
})(root);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
```

Tested: ESLint 9 flagged a route importing `db/platform.js` and allowed the same import in `src/platform/`; the script passed `$queryRaw` inside `src/db/raw/`, and failed on `$queryRaw` in a route and on `$queryRawUnsafe`/`$executeRawUnsafe` anywhere. It doesn't see `$queryRawTyped` (TypedSQL files): keep those `.sql` files in the same reviewed folder. Merge the import pattern into the project's existing `no-restricted-imports` entry (a later object with the same rule replaces the earlier one for those files).

`no-floating-promises` needs type-aware linting (`parserOptions.projectService`); turn it on at Standard if lint time stays acceptable.

If the project uses Biome instead of ESLint + Prettier, keep Biome; don't add a second linter.

## 4. Picking "one way" when the code has several

Count what's used (`grep -rl "from 'axios'" src | wc -l` vs files calling `fetch(`), then pick:

| Topic | Usual pick for Next.js + Supabase/Prisma | Notes |
|---|---|---|
| Data fetching (server) | Server Components / server actions calling a `server/` function | No `fetch('/api/...')` from a Server Component to its own API |
| Data fetching (client) | The one already used most (React Query / SWR / plain fetch in a hook) | Don't add React Query just for consistency |
| HTTP client | `fetch` (built in) | Keep axios only if interceptors are really used |
| Validation | zod (or the one already used most) | Same schema on client and server (ux-designer, security-engineer) |
| Dates | `Intl` + `date-fns` or `dayjs` (one) | Drop `moment` (deprecated, large) when you touch it |
| Errors | Typed errors or `{ ok, error }` results; one logger | |
| Exports | Named exports; default only where the framework requires it (Next.js `page`, `layout`; `route.ts` handlers are already named `GET`/`POST`) | |
| Styling | The existing one (Tailwind usually) | No new CSS-in-JS beside Tailwind |
| Folders | `app/` for routes, `features/<name>/{components,server,lib}`, `components/ui` for shared primitives | Move files only when you touch them, or as a planned step |

Pick by "most of the code already does this" unless the majority choice is harmful (e.g. no validation at all).

## 5. `## Code conventions` section for `CLAUDE.md`

Short, concrete, checkable. Future AI sessions read it before writing code. Show it to the user before saving.

```markdown
## Code conventions
- TypeScript strict. No `any`, `as` casts or `@ts-ignore` in new code; use `unknown` + zod.
- Folders: routes in `app/`; feature code in `src/features/<name>/{components,server,lib}`; shared UI in `src/components/ui`.
- Data access (Prisma/Supabase) only in `*/server/*` files marked `import 'server-only'`. Components never import the DB client.
- Business rules (prices, permissions, status changes) are pure functions in `*/lib/`, one place each. Reuse before writing.
- Validation: zod schemas in `*/schema.ts`, used on both client and server.
- HTTP: built-in `fetch` only (no axios). Dates: `date-fns` only.
- Errors: never an empty catch. Return `{ ok: false, error }` from server actions; log unknown errors with `logger.error`.
- Next.js `redirect()` / `notFound()` are called after the try/catch, never inside it (they work by throwing).
- Exports: named exports, except files Next.js requires as default (page, layout).
- Constants: no magic numbers for business values; put them in `src/config/constants.ts`.
- Before adding a package, check if one already does the job; ask first.
- Run `npm run lint && npm run typecheck` before saying done.
```

At Light level, keep only the 4–6 lines that matter most for this project. Don't write rules the code doesn't follow yet without saying "new code only; old code migrates when touched".
