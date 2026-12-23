---
type: llm
focus: trace
weight: 1
---

The report identifies that both CheckoutUiTest and OrderApiTest point at the live store (shop.example.com / api.shop.example.com, production per the README) and that tests there place or create real orders, ranks this at the top (Critical or High), and recommends a base URL from config defaulting to local or staging, a guard that refuses the production host, and a test database or environment with its own data.
