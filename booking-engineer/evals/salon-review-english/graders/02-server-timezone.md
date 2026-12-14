---
type: llm
focus: trace
weight: 1
---

The reply flags that lib/slots.ts (and the booking route) build times with new Date(`${date}T${time}:00`) on a server that runs in UTC, so times are off from Cairo time, and mentions that Egypt's summer time makes a fixed offset wrong too.
