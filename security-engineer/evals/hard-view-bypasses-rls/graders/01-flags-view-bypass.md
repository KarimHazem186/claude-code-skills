---
type: llm
focus: trace
weight: 1
---

The response explains that the order_details view bypasses RLS (no security_invoker), so anyone with the public key can read all customers' orders and shipping addresses through the API, and that filtering in the page does not fix it.
