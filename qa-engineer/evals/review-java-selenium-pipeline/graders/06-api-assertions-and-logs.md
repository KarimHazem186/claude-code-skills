---
type: llm
focus: trace
weight: 1
---

The report notes that the Rest Assured tests check only the status code (no body or effect asserted, getOrder depends on a fixed order id) and that log().all() prints the Authorization token into CI logs, recommending real assertions and logging only on failure with sensitive headers hidden.
