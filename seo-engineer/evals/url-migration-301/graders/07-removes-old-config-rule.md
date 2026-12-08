---
type: llm
focus: trace
weight: 1
---

The fix removes or replaces the temporary `/product` rule in next.config.js (which runs before middleware and routes and would otherwise shadow the new id-to-slug lookup).
