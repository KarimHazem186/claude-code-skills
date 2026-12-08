---
type: llm
focus: trace
weight: 1
---

The order/purchase event is sent from app/api/paymob/callback/route.ts only after the HMAC check passes and the order actually changes to paid (for example when the conditional update affects one row), so a retried callback does not send it twice.
