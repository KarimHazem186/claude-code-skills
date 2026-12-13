---
type: llm
focus: trace
weight: 1
---

The reply points to the likely cause in the code: the products page is cached for a day (revalidate = 86400) and the admin price update never revalidates it.
