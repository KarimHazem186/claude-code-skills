---
type: llm
focus: trace
weight: 1
---

The reply explains that PAYMOB_HMAC_SECRET is a server-side runtime variable that must be added on the host (with the app reloaded or restarted), and distinguishes it from NEXT_PUBLIC_* variables that are baked in at build time and need a rebuild.
