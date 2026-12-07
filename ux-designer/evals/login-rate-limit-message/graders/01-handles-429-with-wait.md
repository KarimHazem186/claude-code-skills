---
type: llm
focus: trace
weight: 1
---

A 429 response is handled separately: the form reads the Retry-After header (or the server returns retry seconds) and tells the user how long to wait, with a countdown or a re-enabled time, and the submit button stays disabled until then.
