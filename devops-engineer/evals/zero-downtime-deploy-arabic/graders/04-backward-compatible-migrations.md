---
type: llm
focus: trace
weight: 1
---

The answer says that database migrations must stay backward compatible while the old and new versions run side by side (expand then contract: add first, remove or rename columns only in a later deploy), because prisma migrate deploy runs before the switch.
