---
type: llm
focus: trace
weight: 1
---

The order is created as pending and becomes paid only in a server-side Paymob callback that verifies the HMAC with the HMAC secret (not the API/secret key), never on the return/thanks page.
