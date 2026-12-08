---
type: llm
focus: trace
weight: 1
---

The callback handles repeat deliveries idempotently (Paymob transaction id stored/checked uniquely or a conditional status update) and checks the amount and currency against the order before marking it paid.
