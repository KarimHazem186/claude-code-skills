---
type: llm
focus: trace
weight: 1
---

The Stripe webhook verifies the signature on the raw request body (e.g. req.text() with stripe.webhooks.constructEvent and the webhook signing secret) before using the event.
