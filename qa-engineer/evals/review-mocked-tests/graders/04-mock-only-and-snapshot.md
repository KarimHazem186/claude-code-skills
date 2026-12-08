---
type: llm
focus: trace
weight: 1
---

The report flags that the orders tests only assert that mocks were called (toHaveBeenCalled) and that the OrderCard test is snapshot-only, so neither checks a real result.
