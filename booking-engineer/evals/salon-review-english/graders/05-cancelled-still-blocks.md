---
type: llm
focus: trace
weight: 1
---

The reply flags that cancelled bookings keep blocking their slot, because @@unique([stylistId, startsAt]) covers every status and the slot query does not filter by status.
