---
type: llm
focus: trace
weight: 1
---

The review flags that installments are split with toFixed(2) on floats so the parts may not add up to the amount, and that due dates use chained setMonth(+1) so a 31st jumps into the next month, recommending integer piasters with the remainder on the last installment and a clamped month add from the start date.
