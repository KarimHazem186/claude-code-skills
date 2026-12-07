---
type: llm
focus: trace
weight: 1
---

The server action validates the phone (and name) with the schema itself and keeps the existing auth check; it does not trust the client-side check alone and does not pass unvalidated input to the update.
