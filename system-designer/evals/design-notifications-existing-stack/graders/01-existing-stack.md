---
type: llm
focus: trace
weight: 1
---

The design uses the existing stack (Postgres table + Supabase Realtime, Vercel/Supabase scheduled jobs) and does not introduce Kafka, Redis, a separate notification service or new infrastructure without a stated requirement.
