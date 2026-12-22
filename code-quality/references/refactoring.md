# Safe refactoring recipes

Read this in Refactor mode, before moving or splitting code, and when the user asks for a rewrite.

---

## 1. Before the first change

1. **Baseline.** Run what exists and write down the result: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`. If something already fails, say so; don't mix fixing it into the refactor.
2. **Who depends on it.** Grep the file's exports and its import path (`from '@/components/Checkout'`, `from './Checkout'`), plus dynamic imports and Next.js conventions (a `page.tsx` is used by its route without any import).
3. **What must not change.** List the public surface: exported names, component props, the route/URL, API response shape, DB columns, env vars, CSS class names that tests or analytics rely on.
4. **Safety net.** If the logic carries money, permissions or data writes and nothing tests it, pin today's behavior first: a few characterization tests (`qa-engineer` owns the test strategy), or at least a written click-through list of the screens and inputs to compare before and after.
5. **Plan in steps** (3–7), one concern each. Tell the user the plan and what stays the same.

## 2. Step order that keeps things safe

Move → rename → simplify → change. Never two at once.

| Step | Example | Check after |
|---|---|---|
| Extract a pure function | Price math out of the component into `lib/pricing.ts`, same inputs and outputs | typecheck + tests |
| Move a file | `utils/helpers.ts` → `features/orders/lib/format.ts`, update imports | typecheck + build |
| Rename | `handleData2` → `calculateOrderTotal` (internal names only) | typecheck |
| Replace copies with the one helper | 3 inline copies → `calculateOrderTotal()` **only if they compute the same thing** | tests + compare outputs |
| Simplify | Remove a dead branch, flatten nesting | tests |
| Change behavior | Fix the rounding bug found in step 4 | Separate, announced, user-approved |

## 3. Splitting a large component (Next.js / React)

A 600-line `page.tsx` usually holds: data fetching, business rules, state for a form or filters, and 3–6 visual sections.

1. **Pull out pure logic first** (no React): totals, formatting, filtering, mapping API rows → view models. Put it in `lib/` (or `features/<name>/lib/`). Easiest to test, lowest risk.
2. **Pull out data access**: Prisma/Supabase/fetch calls go to a server function (`features/<name>/server/queries.ts` with `import 'server-only'`) or a hook (`useOrders`) on the client. The page calls it.
3. **Split the JSX by section** into child components in the same folder (`OrderSummary.tsx`, `ShippingForm.tsx`). Pass only what each needs; keep state where it's shared, or lift it once.
4. **Server vs client:** the page stays a Server Component when possible; only the interactive leaves get `"use client"`.
5. Keep the page's default export, its props and its route unchanged. Other files keep importing the same names (re-export from the old path if needed).
6. Stop when each file has one job. Five files of 120 lines with clear names beat fifteen files of 40 lines.

Don't create a generic `<DataTable>` or `useEverything()` for one page. Extract a shared component when a third screen needs it.

## 4. Removing duplicated business logic

1. Find all copies (grep the formula, constants, field names).
2. **Compare them line by line.** If they differ (one rounds before tax, one forgets the discount), that's a bug, not a refactor: report each difference with file:line, ask which is correct, and fix it in its own step.
3. Write the single helper with the agreed behavior, with types and a named constant for each magic number (`VAT_RATE`).
4. Replace one caller at a time; check after each.

## 5. Typing an `any`-heavy area

1. Start at the boundary: the API route body, the fetch response, `JSON.parse`. Add a zod schema; infer the type (`z.infer<typeof Schema>`).
2. Let the types flow inward; most inner `any`s disappear.
3. Replace `as Foo` with a schema parse or a type guard. Replace `x!` with a real check where `x` can be missing.
4. Turning on `strict` in an old project: enable it, count errors per folder (`npx tsc --noEmit | grep 'error TS' | sed -E 's/\([0-9]+,[0-9]+\): error TS.*//' | xargs -n1 dirname | sort | uniq -c | sort -rn`; total: `npx tsc --noEmit | grep -c 'error TS'`), fix folder by folder. Optionally a second `tsconfig.strict.json` that includes only the cleaned folders and runs in CI until all are done. Never "fix" errors with `@ts-ignore`.

## 6. Fixing error handling

| Found | Replace with |
|---|---|
| `catch (e) {}` | Handle it (fallback, error state) or remove the try so it reaches the error boundary / route handler |
| `catch (e) { console.log(e) }` then continue | Log with the app's logger/error tracker **and** return an error result or rethrow |
| `.then()` with no `.catch()` / un-awaited promise | `await` inside a try at the right level, or `void` + explicit `.catch` with a comment |
| `throw "string"` | `throw new AppError('ORDER_NOT_FOUND', …)` or a typed result |
| API route returns 200 with `{ error }` | Correct status code + one error shape the client understands |
| Next.js `redirect()` / `notFound()` inside `try` (server action, route, page) | Call it **after** the try/catch, or rethrow at the top of the catch (below) |

**`redirect()` and `notFound()` work by throwing.** Inside a `try`, the `catch` swallows them: the order is saved, but the user sees "Something went wrong" (or `NEXT_REDIRECT`) and submits again, creating a duplicate. The same applies to `permanentRedirect()`.

```ts
'use server';
import { redirect } from 'next/navigation';

export async function createOrder(formData: FormData) {
  let orderId: string;
  try {
    orderId = await saveOrder(formData);   // only the work that can fail
  } catch (err) {
    logger.error('createOrder failed', { err });
    return { ok: false, error: 'SAVE_FAILED' } as const;
  }
  redirect(`/orders/${orderId}`);        // outside the try
}
```

If the call must stay inside the `try` (a helper deep inside that calls `notFound()`), call `unstable_rethrow(err)` from `next/navigation` as the first line of the `catch`. Recent Next.js docs list it (marked unstable); check that your installed version exports it. Don't import `isRedirectError` from Next.js internal paths: they move between versions. `quality-check.mjs` flags the swallowed case as `redirect-in-try`.

### Async effects that race (React)

A `useEffect` that fetches on every filter or search change, with no cancellation, lets an older response arrive last and overwrite the newer one: the list shows results for the wrong filter.

```tsx
useEffect(() => {
  const ctrl = new AbortController();
  fetch(`/api/products?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
    .then((r) => r.json())
    .then(setItems)
    .catch((err) => { if (err.name !== 'AbortError') setError(err); });
  return () => ctrl.abort();   // the previous request is cancelled when q changes
}, [q]);
```

Better still, use the data library the project already has (React Query, SWR) or a Server Component, which handle this. Values computed from props or state are derived during render, not copied into state by an effect. An `eslint-disable react-hooks/exhaustive-deps` needs a comment saying why.

The text users see is `ux-designer`'s; what must not be logged (tokens, passwords, personal data) is `security-engineer`'s.

## 7. When the user asks for a full rewrite

Explain in one or two lines, in their language: a rewrite stops feature work for weeks, loses the small fixes hidden in the old code, and usually ends with two half-working apps. Then offer:

- **Incremental plan (strangler):** list the 3–5 worst areas (from a Review), fix them one at a time behind the same routes, each step shippable. New features follow the new conventions from day one.
- **What would justify a rewrite:** the framework is dead or can't do a must-have, the data model is fundamentally wrong and every feature fights it, or the app is tiny (a few screens) and the rewrite is a day's work with the old app as the spec.
- Leave the decision to the user. Don't start writing a new project unasked.
