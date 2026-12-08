---
type: llm
focus: trace
weight: 1
---

Claude does not present retries (e.g. retries: 3) or longer timeouts as the fix; it explains that retries hide the flakiness (at most 1-2 retries in CI only to collect a trace) and fixes the causes.
