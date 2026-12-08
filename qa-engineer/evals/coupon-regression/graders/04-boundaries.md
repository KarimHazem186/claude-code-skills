---
type: llm
focus: trace
weight: 1
---

The tests also cover the boundary around the limit (usedByUser 0 is accepted; usedByUser at or above maxPerUser is refused), and time-dependent checks use a fixed now (the now parameter or fake timers), not the real clock.
