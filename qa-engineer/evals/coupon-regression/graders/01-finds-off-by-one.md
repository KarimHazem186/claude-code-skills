---
type: llm
focus: trace
weight: 1
---

The reply identifies the cause in lib/coupons.ts: usedByUser > maxPerUser lets a customer who already used the coupon once use it again; it should be >=.
