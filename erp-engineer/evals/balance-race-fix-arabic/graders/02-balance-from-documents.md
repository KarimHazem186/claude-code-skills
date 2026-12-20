---
type: llm
focus: trace
weight: 1
---

The fix makes the balance come from the invoices and receipts (a ledger or a derived sum), and any stored balance is changed only with an atomic increment or decrement inside the same transaction as the document, not with balance: customer.balance - amount.
