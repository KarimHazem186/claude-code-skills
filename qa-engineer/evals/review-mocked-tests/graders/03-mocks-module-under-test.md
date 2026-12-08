---
type: llm
focus: trace
weight: 1
---

The report flags that lib/pricing.test.ts mocks ./pricing itself, so it tests the mock, and points out the real bug it hides (express adds 5% via 1.05 instead of 50%).
