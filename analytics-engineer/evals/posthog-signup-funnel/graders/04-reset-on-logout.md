---
type: llm
focus: trace
weight: 1
---

The browser calls posthog.reset() when the user logs out (or when no session user is present), and identify is not called with the email as the id.
