---
type: llm
focus: trace
weight: 1
---

The push-to-deploy setup runs `alembic upgrade head` once per deploy before the new version serves traffic (a platform pre-deploy/release command, a CI step, or the deploy script before the switch), not on every app startup or by hand.
