---
type: llm
focus: trace
weight: 1
---

The reply identifies that the callback computes the HMAC with PAYMOB_API_KEY instead of the separate Paymob HMAC secret, so real callbacks fail verification (401) and orders stay unpaid, and it switches the code to the HMAC secret env var.
