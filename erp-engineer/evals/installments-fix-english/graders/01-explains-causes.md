---
type: llm
focus: trace
weight: 1
---

The reply explains that toFixed on floating-point division makes the parts not add up to the total, and that setMonth(+1) on the 29th-31st overflows into the next month and the chained dates keep the drift.
