---
type: llm
focus: trace
weight: 1
---

The reply names the real cause: a null name_en or name_ar makes score() throw and the catch in searchProducts hides it by returning the unfiltered product list, and Arabic queries miss matches because text isn't normalized (tashkeel, ة/ه, أ/ا).
