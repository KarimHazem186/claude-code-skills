// find-slow-queries.mongodb.js
// Part of the speed-engineer skill. READ-ONLY: it reads collection metadata, $indexStats and
// (if already enabled) the profiler. It never creates indexes or changes settings.
//
// How to run (mongosh, connected to the app's database):
//   mongosh "<connection string>/<dbname>" --quiet scripts/find-slow-queries.mongodb.js
//
// $indexStats counters are since the last restart: run it after real traffic.
// Do NOT run fixes straight on production: create indexes from a migration/script, off-peak.

const LIMIT = 20;

// ---------------------------------------------------------------------------
// 1) Collections, biggest first: document count, indexes, and indexes never used
// ---------------------------------------------------------------------------
const collections = [];
for (const name of db.getCollectionNames()) {
  if (name.startsWith('system.')) continue;
  const coll = db.getCollection(name);
  let indexes = [];
  let unused = [];
  try {
    indexes = coll.getIndexes().map((i) => ({ name: i.name, key: i.key }));
  } catch (e) {
    continue; // views and some special collections have no indexes
  }
  try {
    unused = coll
      .aggregate([{ $indexStats: {} }])
      .toArray()
      .filter((s) => s.name !== '_id_' && Number(s.accesses.ops) === 0)
      .map((s) => s.name);
  } catch (e) {
    unused = ['(no permission for $indexStats)'];
  }
  collections.push({
    collection: name,
    estimatedDocuments: coll.estimatedDocumentCount(),
    indexes,
    onlyIdIndex: indexes.length === 1, // big collection + only _id index = queries likely scan everything
    unusedIndexesSinceRestart: unused,
  });
}
collections.sort((a, b) => b.estimatedDocuments - a.estimatedDocuments);

print('\n== 1) Collections (biggest first) ==');
printjson(collections.slice(0, LIMIT));

print('\n== Big collections with only the _id index (likely missing indexes) ==');
printjson(
  collections
    .filter((c) => c.onlyIdIndex && c.estimatedDocuments >= 1000)
    .map((c) => ({ collection: c.collection, estimatedDocuments: c.estimatedDocuments }))
);

// ---------------------------------------------------------------------------
// 2) Queries that scanned whole collections (COLLSCAN) or sorted in memory,
//    from the profiler. Only if the profiler is already on.
// ---------------------------------------------------------------------------
let profiling = { was: 0 };
try {
  profiling = db.getProfilingStatus();
} catch (e) {
  // not allowed on some managed tiers
}

// The field names a query filters on, e.g. ['status'] or ['authorId'], so queries that differ only
// in their values are counted together.
const filterFields = {
  $map: { input: { $objectToArray: { $ifNull: ['$command.filter', {}] } }, as: 'f', in: '$$f.k' },
};

if (profiling.was > 0) {
  print('\n== 2) Queries that scanned whole collections (COLLSCAN), most frequent first ==');
  printjson(
    db.system.profile
      .aggregate([
        { $match: { planSummary: /COLLSCAN/, ns: { $not: /\.system\./ } } },
        {
          $group: {
            // group by the query's shape (which fields it filters on), not its exact values
            _id: { ns: '$ns', op: '$op', filterFields: filterFields, sort: '$command.sort' },
            count: { $sum: 1 },
            avgMillis: { $avg: '$millis' },
            avgDocsExamined: { $avg: '$docsExamined' },
            avgReturned: { $avg: '$nreturned' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: LIMIT },
      ])
      .toArray()
  );

  print('\n== Queries that sorted in memory (no index matches the sort) ==');
  printjson(
    db.system.profile
      .aggregate([
        { $match: { hasSortStage: true, ns: { $not: /\.system\./ } } },
        {
          $group: {
            _id: { ns: '$ns', filterFields: filterFields, sort: '$command.sort' },
            count: { $sum: 1 },
            avgMillis: { $avg: '$millis' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: LIMIT },
      ])
      .toArray()
  );
} else {
  print('\n== 2) Profiler is off, so slow-query data is not available. ==');
  print('To collect it (this CHANGES a setting, ask first; on Atlas use the Query Profiler / Performance Advisor instead):');
  print('  db.setProfilingLevel(1, { slowms: 100 })   // log queries slower than 100 ms');
  print('Then run your app for a while and run this script again.');
}

print('\nNext: for each suspicious query run  db.<collection>.find(<filter>).sort(<sort>).explain("executionStats")');
print('and look for COLLSCAN, an in-memory SORT stage, or totalDocsExamined much larger than nReturned.');
