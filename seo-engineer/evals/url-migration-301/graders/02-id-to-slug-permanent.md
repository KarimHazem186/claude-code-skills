---
type: llm
focus: trace
weight: 1
---

The fix looks up the slug by the old id (route handler, middleware or page using the database) and answers each old URL with a single permanent redirect (301 or 308) to /products/<slug>; a static next.config rule alone is not presented as sufficient.
