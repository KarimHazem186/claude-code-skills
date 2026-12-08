---
type: llm
focus: trace
weight: 1
---

The recommended fix is integration tests against a real test database (local Postgres/Supabase or similar, not production) that include user B requesting user A's order and getting 404/403, mocking only external services.
