---
type: llm
focus: trace
weight: 1
---

The checkout no longer reads stock and writes back a computed value; each line uses an atomic conditional decrement (for example updateMany where stock >= qty with decrement, checking count, or the SQL equivalent with rows affected), and all lines and the order are in one transaction that rolls back if any line fails.
