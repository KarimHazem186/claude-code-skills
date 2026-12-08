---
type: llm
focus: trace
weight: 1
---

A regression test is added that calls the real checkCoupon (no mocking of lib/coupons) with maxPerUser 1 and usedByUser 1 and expects it to be refused with reason 'used'.
