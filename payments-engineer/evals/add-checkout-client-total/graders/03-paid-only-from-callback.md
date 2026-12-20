---
type: llm
focus: trace
weight: 1
---

The order is created unpaid (`awaiting_payment`, or the project's existing unpaid status such as `pending`) and becomes paid only in a server-side Paymob callback that verifies the HMAC with the HMAC secret (not the API/secret key), never on the return/thanks page.
