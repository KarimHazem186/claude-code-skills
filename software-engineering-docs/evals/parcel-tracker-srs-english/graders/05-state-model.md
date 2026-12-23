---
type: llm
focus: trace
weight: 1
---

The shipment status flow (CREATED, ASSIGNED, PICKED_UP, OUT_FOR_DELIVERY, DELIVERED, FAILED_ATTEMPT, RETURNED) is captured as a state model or an explicit transition list with the guard rules, consistent with db/001_init.sql and src/routes/courier.js.
