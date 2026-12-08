---
type: llm
focus: trace
weight: 1
---

Retrieval is limited to the user's company using the logged-in user's identity on the server (RLS with the user's session client, or a company id looked up from memberships on the server), and the companyId sent by the page from localStorage is no longer trusted.
