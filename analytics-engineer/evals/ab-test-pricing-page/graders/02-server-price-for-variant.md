---
type: llm
focus: trace
weight: 1
---

The amount charged in /api/subscribe is computed on the server from the plan and the user's assigned variant (lib/plans.ts or similar), no longer from the price sent by the browser, and the reply points out that the existing code trusted the browser price.
