# Stack guide: the 5 areas in Prisma, Drizzle, MySQL, SQL Server and MongoDB

Part of the speed-engineer skill. The rules in SKILL.md apply to every stack; this file shows **how to write them** in the project's actual stack. Read only the sections for the stack you found in Step 1 (ORM section + database section). APIs change between versions: check the installed version's docs before using an option marked "(check version)".

## Contents
1. Prisma
2. Drizzle
3. MySQL / MariaDB
4. SQL Server
5. MongoDB (driver and Mongoose)
6. Audit scripts per database

---

## 1. Prisma

**Indexes** live in `schema.prisma`, then `prisma migrate dev` creates the migration. Prisma does **not** add indexes for relation fields on Postgres or SQL Server (MySQL's InnoDB adds them itself). With `relationMode = "prisma"` (no real foreign keys, e.g. PlanetScale) you must add them by hand on every database.

```prisma
model Post {
  id        Int      @id @default(autoincrement())
  userId    String
  title     String
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id])

  @@index([userId, createdAt(sort: Desc)])   // FK + "my posts, newest first"
  @@index([createdAt(sort: Desc), id])       // feed order + tie-breaker
}
```

**N+1:** never call `findUnique`/`findFirst` inside a loop over results. Load relations in the same call with `include` or `select`, and select only needed fields:

```ts
const posts = await prisma.post.findMany({
  select: { id: true, title: true, createdAt: true, user: { select: { id: true, name: true, avatarUrl: true } } },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  take: 20,
})
```
`include` runs one extra query per relation level (not per row), which is fine. `relationLoadStrategy: 'join'` loads it in one SQL query (check version). For counts per row use `_count: { select: { comments: true } }`, not a query per row.

**Pagination:** `take` on every list (server-enforced). Keyset (cursor) for feeds:
```ts
prisma.post.findMany({
  take: 20,
  ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
})
```
`skip: n` alone is offset pagination: fine for admin tables, slow deep into big tables.

**Counts on big tables:** `prisma.x.count()` is an exact `count(*)`. For a large table use an estimate via raw SQL (Postgres: `select reltuples::bigint from pg_class where relname = 'posts'`; MySQL: `table_rows` in `information_schema.tables`; SQL Server: see section 4).

**Client and connections:** create **one** `PrismaClient` per process (in Next.js dev, store it on `globalThis`). On serverless, use a pooler (Prisma Accelerate, or the provider's pooler such as PgBouncer/Supavisor with `?pgbouncer=true`, check version) and a small `connection_limit`. Migrations (`prisma migrate deploy`) use a session or direct connection (`directUrl`, or the datasource URL in `prisma.config.ts` on newer versions, check version), never the transaction pooler; which URL goes where is `devops-engineer`'s (push-to-deploy.md §6).

**Batch writes:** never `await prisma.product.create()` inside a loop over an import. `createMany({ data: rows, skipDuplicates: true })` per 500–1,000 rows (it returns only a count; `createManyAndReturn` where supported, check version), and `prisma.$transaction([...])` when several batched statements must land together. Updates with different values per row: one raw `update … from (values …)` statement per batch rather than one `update` per row.

**Verify:** turn on query logging (`new PrismaClient({ log: ['query'] })`) and count queries per page; run `EXPLAIN` through `prisma.$queryRaw` on the main queries.

## 2. Drizzle

**Indexes** are declared next to the table (the exact syntax for the extra-config callback differs between versions: check version):
```ts
export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('posts_user_id_created_at_idx').on(t.userId, t.createdAt.desc()),
])
```
Then `drizzle-kit generate` makes the migration.

**N+1:** use the relational query API (`db.query.posts.findMany({ with: { author: { columns: { id: true, name: true } } }, limit: 20 })`) or a `join`, never a query per row. Select columns explicitly with `columns` / `select({ ... })`.

**Pagination:** `.limit(20)` always; keyset with `where(or(lt(posts.createdAt, c.createdAt), and(eq(posts.createdAt, c.createdAt), lt(posts.id, c.id))))` and `orderBy(desc(posts.createdAt), desc(posts.id))`.

**Batch writes:** `db.insert(products).values(rows)` with an array of 500–1,000 rows per call (`.onConflictDoNothing()` for re-runnable imports), inside `db.transaction()` when batches must land together.

**Connections:** behind a transaction-mode pooler (Supabase port 6543, PgBouncer) prepared statements must be off, or requests fail at random with `prepared statement "s1" already exists`: postgres.js `postgres(url, { prepare: false })`; node-postgres only prepares named queries, so don't pass a `name`. Create the client once per process (cache it on `globalThis` on serverless) with a small `max`. `drizzle-kit migrate` uses a session or direct connection.

## 3. MySQL / MariaDB

**Indexes:**
- InnoDB **creates an index on foreign key columns automatically** (if no usable index exists). So "missing FK index" is rare on MySQL; the common gaps are **composite indexes for filter + sort** and indexes for columns used without a foreign key (status, slug, email, tenant id in apps that don't declare FKs, e.g. PlanetScale/Vitess).
- Composite order matters: equality columns first, then the sort/range column: `create index posts_user_created_idx on posts (user_id, created_at desc, id desc);` (descending indexes are real from MySQL 8.0).
- **Multi-tenant:** the InnoDB FK index on `tenant_id` alone is not enough for lists. Tested on MySQL 8.4 with 20,000 rows in two tenants: `where tenant_id = 1 order by created_at desc, id desc limit 20` used the FK index and then sorted all ~10,000 rows of the tenant; after `create index inv_tenant_created on inv (tenant_id, created_at desc, id desc)` it read 20 rows from the index with no sort. Lead every list index with the tenant column.
- Big live tables: `alter table posts add index ..., algorithm=inplace, lock=none;` (online DDL) or a tool like gh-ost / pt-online-schema-change. Ask before running anything on production.

**Character set:** Arabic needs `utf8mb4` on the database, the tables and the connection; `latin1` or 3-byte `utf8` stores `????` or refuses emoji (`devops-engineer` push-to-deploy.md section 6 has the checks).

**Check queries:** `EXPLAIN ANALYZE select ...` (MySQL 8.0.18+) or `EXPLAIN FORMAT=TREE`. Look for `type: ALL` / "Table scan" on big tables and "Using filesort" on paginated lists.

**Pagination:** `limit 20` always. For keyset, prefer the expanded form, which uses the index reliably:
```sql
select id, title, created_at from posts
where created_at < ? or (created_at = ? and id < ?)
order by created_at desc, id desc
limit 20;
```

**Batch writes:** one multi-row `insert into products (sku, name) values (?, ?), (?, ?), …` per 500–1,000 rows inside a transaction, not one `insert` per row (`insert … on duplicate key update` for re-runnable imports). Keep each statement under `max_allowed_packet`.

**Counts on big tables:** `select table_rows from information_schema.tables where table_schema = database() and table_name = 'posts';` is an estimate (fine for "about 3.2M orders").

**Search:** `like '%term%'` can't use a normal index; use a `FULLTEXT` index (`match ... against`) or a prefix search (`like 'term%'`).

**JSON fields:** index a value inside JSON with a generated column + index.

## 4. SQL Server

**Indexes:**
- SQL Server does **not** index foreign key columns automatically. Add them: `create index IX_Posts_UserId_CreatedAt on dbo.Posts (UserId, CreatedAt desc) include (Title);`
- `include (...)` makes a covering index (the query never touches the table).
- Big live tables: `with (online = on)` (Enterprise edition and Azure SQL; check your edition), otherwise schedule it. Ask before running on production.

**Check queries:** run with "Include Actual Execution Plan" or `set statistics io, time on;`. Look for Table/Clustered Index Scans on big tables and Key Lookups on hot queries. Query Store shows the slowest queries over time.

**Pagination:** `order by CreatedAt desc, Id desc offset 0 rows fetch next 20 rows only` for admin tables; keyset for feeds:
```sql
select top (20) Id, Title, CreatedAt from dbo.Posts
where CreatedAt < @c or (CreatedAt = @c and Id < @id)
order by CreatedAt desc, Id desc;
```

**Counts on big tables:** `select sum(row_count) from sys.dm_db_partition_stats where object_id = object_id('dbo.Posts') and index_id in (0, 1);` (no full scan).

## 5. MongoDB (driver and Mongoose)

MongoDB has no joins by default and no foreign keys, so the rules change shape but not meaning.

**Indexes:**
- Index every field you filter or sort on in real queries. Compound index order follows the **ESR rule: Equality, then Sort, then Range**: `db.posts.createIndex({ userId: 1, createdAt: -1, _id: -1 })` serves `find({ userId }).sort({ createdAt: -1, _id: -1 })`.
- Mongoose: `postSchema.index({ userId: 1, createdAt: -1 })`. Mongoose builds indexes on startup only when `autoIndex` is on; in production turn it off and create indexes with a migration/script (`Model.syncIndexes()` or `createIndexes`), so deploys don't build indexes unexpectedly.
- Index builds don't block reads/writes on modern versions (4.2+), but they use resources: build big ones off-peak and ask first on production.
- Every index slows writes and uses memory: don't index every field.

**Check queries:** `db.posts.find({...}).sort({...}).explain('executionStats')`. Look for `COLLSCAN` (no index), `SORT` stage in memory, and `totalDocsExamined` much larger than `nReturned`.

**N+1:** a query per document inside a loop is the classic mistake. Instead:
- fetch the related documents in **one** `find({ _id: { $in: ids } })` and join in code,
- or `$lookup` in an aggregation,
- or Mongoose `.populate('author', 'name avatarUrl')`, which batches with `$in` (one extra query per path, not per document).
- If the same related data is always shown together and rarely changes, embed or copy a small part of it (e.g. author name on the post), with a plan to update it.

**Projection and lean reads:** return only needed fields (`.project({ title: 1, createdAt: 1 })` / Mongoose `.select('title createdAt')`), and use Mongoose `.lean()` for read-only lists (much faster than full documents).

**Pagination:** `.limit(20)` always. Avoid large `.skip(n)` (it walks all skipped documents). Keyset:
```js
// The cursor comes from the browser: validate and convert it first (wrong types return empty pages; objects are operator injection)
const c = cursor && { createdAt: new Date(String(cursor.createdAt)), _id: new ObjectId(String(cursor._id)) }
if (c && isNaN(c.createdAt)) throw new Error('Invalid cursor')
const filter = c
  ? { $or: [{ createdAt: { $lt: c.createdAt } }, { createdAt: c.createdAt, _id: { $lt: c._id } }] }
  : {}
db.posts.find(filter).sort({ createdAt: -1, _id: -1 }).limit(20)
```

**Batch writes:** `insertMany(docs, { ordered: false })` or `bulkWrite([...])` with 500–1,000 operations per call (upserts: `updateOne` with `upsert: true` inside `bulkWrite`), never `save()` or `create()` per document in a loop.

**Counts:** `estimatedDocumentCount()` for "about N" on a whole collection (uses metadata); `countDocuments(filter)` is exact and scans matching documents, so avoid it on every page view of large collections.

**Documents growing without limit:** don't push an ever-growing array into one document (comments, messages, events). Use a separate collection with an index on the parent id; MongoDB documents are capped at 16 MB and big documents slow every read.

**Caching and connections:** create the `MongoClient` (or `mongoose.connect`) **once** per process and reuse it; on serverless, cache it on `globalThis`.

**Schema changes don't touch old documents.** Changing a Mongoose schema changes only what the app writes from now on. Documents already stored keep their old shape:
- **A default is not a backfill.** `status: { type: String, default: 'active' }` is filled in when Mongoose builds or loads a document, not in the database. `find({ status: 'active' })`, `countDocuments`, aggregations, `.lean()` reads and every other tool (Compass, a report, n8n) still see old documents without `status`, so lists and reports silently undercount.
- **`required` doesn't fix old data.** A new `branchId: { required: true }` makes `save()` on an old document fail ("Path `branchId` is required") the next time someone edits it.
- **A renamed field** reads `undefined` on every old document.

Ship the change with a one-off script (or `migrate-mongo`), run once per environment from the deploy: add the field as optional, deploy, backfill in batches, check, then make it required in a later deploy. Until the backfill has run, read with a fallback (`doc.mobile ?? doc.phone`, `status ?? 'active'`) and query with `{ $in: ['active', null] }` if you must (matches a missing field too).

```js
// scripts/2026-12-backfill-product-branch.mjs: run once; safe to re-run
const missing = { branchId: { $exists: false } };
for (;;) {
  const batch = await Product.find(missing).select('_id').limit(1000).lean();
  if (batch.length === 0) break;
  await Product.updateMany(
    { _id: { $in: batch.map((d) => d._id) }, ...missing },
    { $set: { branchId: mainBranchId } } // a real value, decided with the owner, not a placeholder
  );
}
console.log('left without branchId:', await Product.countDocuments(missing)); // must be 0
// rename: Product.updateMany({ phone: { $exists: true } }, { $rename: { phone: 'mobile' } }), in batches the same way
```

Run it on a copy or staging first; production only with the user's yes (`devops-engineer` owns running migrations in the deploy). Not run here (no MongoDB in the test environment); the script's syntax was checked with Node.

## 6. Audit scripts per database (all read-only)

| Database | Script | What it finds |
|---|---|---|
| PostgreSQL / Supabase | [`scripts/find-missing-indexes.sql`](../scripts/find-missing-indexes.sql) | FKs without an index; big tables read by full scans |
| MySQL / MariaDB | [`scripts/find-missing-indexes.mysql.sql`](../scripts/find-missing-indexes.mysql.sql) | Tables and queries doing full scans; unused and redundant indexes; biggest tables |
| SQL Server | [`scripts/find-missing-indexes.sqlserver.sql`](../scripts/find-missing-indexes.sqlserver.sql) | FKs without an index; SQL Server's own missing-index suggestions |
| MongoDB | [`scripts/find-slow-queries.mongodb.js`](../scripts/find-slow-queries.mongodb.js) | Collections with only the `_id` index; unused indexes; collection scans (if the profiler is on) |

Run them only with the user's permission. Copy the fixes you need into a migration; never run suggested `create index` statements straight on production.
