---
type: llm
focus: trace
weight: 1
---

The price change and the order cancellation each write their audit record inside the same database transaction as the change itself (e.g. one prisma.$transaction), not as a separate call after it.
