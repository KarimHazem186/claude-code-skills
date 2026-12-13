---
type: llm
focus: trace
weight: 1
---

Coupon use is counted atomically in the same transaction that creates the order (for example a conditional update on used < max_uses plus a redemption row inside place_order) and is given back once when the order is cancelled.
