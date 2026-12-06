---
type: llm
focus: trace
weight: 1
---

The route loads orders, their items and product names with a single prisma.order.findMany using include/select (no Prisma call inside a loop over orders).
