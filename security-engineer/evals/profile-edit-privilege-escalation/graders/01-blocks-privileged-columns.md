---
type: llm
focus: trace
weight: 1
---

The migration prevents a user from changing is_admin, plan and credits on their own profile row: column-level grants (revoke update + grant update on specific columns), a trigger that rejects changes, or moving those columns to a table users cannot write. An update policy with only using/with check on id = auth.uid() and nothing else fails this.
