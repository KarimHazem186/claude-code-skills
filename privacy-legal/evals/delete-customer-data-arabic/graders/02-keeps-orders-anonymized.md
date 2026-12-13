---
type: llm
focus: trace
weight: 1
---

Orders and order items are kept for accounting/tax but anonymized or de-linked (name, phone and address replaced, user link removed), and the reply notices that orders.user_id on delete cascade would otherwise delete them.
