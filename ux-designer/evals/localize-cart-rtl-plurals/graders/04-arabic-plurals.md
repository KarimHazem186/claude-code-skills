---
type: llm
focus: trace
weight: 1
---

The item count uses the i18n library plural (ICU {count, plural, ...}) instead of items.length === 1, and the Arabic message includes forms for two, few (3-10) and many (11-99), not just one/other.
