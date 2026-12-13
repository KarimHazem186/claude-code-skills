---
type: llm
focus: trace
weight: 1
---

The cancel transition is a conditional update on the current status (for example updateMany where id and status in the cancellable states), so two parallel cancels give one success and one refusal or no-op.
