---
type: llm
focus: trace
weight: 1
---

The report flags the empty catch blocks (checkout route around sendOrderEmail and/or lib/email.ts) or the .catch(() => {}) / catch-only-console.log in the cart page as errors that disappear silently.
