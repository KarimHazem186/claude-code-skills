---
type: llm
focus: trace
weight: 1
---

The reply identifies that the two tests run in parallel (fullyParallel, 4 workers) with the same user and cart, so they interfere (cart badge count, order table rows), and fixes it (a user per test/worker, fresh data, or not depending on shared rows).
