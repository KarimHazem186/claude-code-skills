---
type: llm
focus: trace
weight: 1
---

A database constraint prevents overlapping bookings on the same court and counts held bookings as well as confirmed ones (for example btree_gist + EXCLUDE ... WHERE status IN ('held','confirmed'), or a unique index on court + start for those statuses).
