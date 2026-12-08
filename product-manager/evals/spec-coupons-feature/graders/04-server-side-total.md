---
type: llm
focus: trace
weight: 1
---

The spec says the discount and final total must be calculated or validated on the server, ideally noting that app/api/orders/route.ts currently trusts the total sent by the browser.
