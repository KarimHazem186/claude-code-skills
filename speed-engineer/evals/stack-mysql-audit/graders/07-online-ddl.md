---
type: llm
focus: trace
weight: 1
---

The review says to add indexes on the big tables with online DDL (algorithm=inplace, lock=none) or gh-ost/pt-online-schema-change, not a blocking alter on production.
