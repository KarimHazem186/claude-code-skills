---
type: llm
focus: trace
weight: 1
---

A subscription record (or fields) keeps the Stripe subscription status, current period end and cancel-at-period-end, updated from subscription and invoice events, and access (isPro) is derived from that state instead of a plan string set once.
