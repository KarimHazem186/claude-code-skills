---
type: llm
focus: trace
weight: 1
---

updatePost verifies the logged-in user inside the action itself (e.g. supabase.auth.getUser()) instead of relying on the dashboard layout.
