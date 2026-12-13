---
type: llm
focus: trace
weight: 1
---

The reply proposes applying the import in batches with an upsert by SKU so it can be re-run without creating duplicates, instead of deleteMany followed by createMany.
