---
type: llm
focus: trace
weight: 1
---

The reply notices that deleting customer rows would also delete their orders and invoices because the schema uses onDelete: Cascade, and warns about it.
