---
type: llm
focus: trace
weight: 1
---

The reply reports that the coupon limit is checked before the order and the usage is incremented afterwards outside the order's transaction (or without a condition), so parallel checkouts can exceed the limit.
