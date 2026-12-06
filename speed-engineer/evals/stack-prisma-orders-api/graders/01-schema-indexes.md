---
type: llm
focus: trace
weight: 1
---

schema.prisma gets @@index on Order for userId together with createdAt (e.g. @@index([userId, createdAt(sort: Desc)])) and indexes on OrderItem.orderId and OrderItem.productId.
