---
type: llm
focus: trace
weight: 1
---

Role changes are recorded in a log with who changed whose role, and the changed person's existing sessions stop carrying the old role (for example a session version check, signing them out, or reading the role from the database on each request).
