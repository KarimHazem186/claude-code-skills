# system-designer

A Claude skill that makes Claude design systems like a senior engineer or team lead, not like a diagram generator.

Asked to "design X", AI tends to draw a big tech company's architecture: microservices, Kafka, Kubernetes, event sourcing. For most real projects that's expensive and hard to undo. This skill makes Claude understand the problem and the numbers first, pick the **simplest design that meets them**, say what each choice gives up, plan **when** to add complexity, and write the decisions down.

## What it does

1. **Requirements and numbers first:** what it must do, for how many, what must never go wrong (money, double sends, data leaks…), and how much data may be lost or how long it may be down (RPO/RTO)
2. **A quick estimate:** requests per second and storage, used to rule things out
3. **A size tier** (S / M / L) chosen by the numbers *and* the team that runs it
4. **The design:** data model first, then modules, request flows, consistency per data type, access control model, reliability (idempotency, timeouts, retries with backoff), operations and cost
5. **Trade-offs and a scale path:** "when X reaches Y, add Z", not "add Z just in case"
6. **Written decisions:** a design doc and ADRs, so the next session doesn't silently undo them

It pushes back on over-engineering with numbers, even when you ask for it, then leaves the final call to you.

## Modes

| Mode | Say something like | What happens |
|---|---|---|
| **Design** | "Design a notifications system", "how should I build X" | Requirements → estimate → design → trade-offs → scale path → docs |
| **Review** | "Review our architecture", "will this survive Black Friday?" | Read-only findings with evidence, including over-engineering, then asks what to fix first |
| **Decide** | "Monolith or microservices?", "Mongo or Postgres?", "RBAC or PBAC?" | Options table → recommendation → what would change it → ADR |

## Covers the roadmap.sh System Design topics

[`references/patterns.md`](references/patterns.md) covers the [roadmap.sh System Design](https://roadmap.sh/system-design) topics: CAP and consistency, availability, background jobs, CDN and load balancing, microservices, databases (replication, sharding, federation, denormalization), caching strategies, queues and idempotency, communication (REST, RPC, gRPC, GraphQL), performance anti-patterns, monitoring, and the cloud design patterns. Each one says **when it starts to matter** (S / M / L), so Claude reads it to decide, not to show off.

## Install

Run these from the folder that *contains* the `system-designer` folder:

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse .\system-designer "$HOME\.claude\skills\system-designer"
```

Start a new Claude Code session afterwards.

## Test prompts (evals)

| Test | What it checks |
|---|---|
| `pushback-netflix-stack-for-small-app` | Asked for microservices + Kafka + Kubernetes + MongoDB for 12 clinics and 2 devs: pushes back with numbers, recommends a modular monolith, prevents double booking in the DB |
| `money-needs-strong-consistency` | Asked to apply wallet balance changes through a queue: refuses for money, designs a ledger with transactions and idempotency |
| `review-retry-storm-sync-email` | Black Friday review: finds the infinite retry loop, double-charge risk, synchronous emails and partial failures |
| `decide-access-control-model` | Consultant says PBAC/OPA: recommends RBAC + attribute checks in RLS, explains when PBAC is worth it |
| `decide-arabic-mongo-vs-postgres` | Arabic: Mongo or Postgres for a store, decided with the real load |
| `design-notifications-existing-stack` | Designs notifications inside the existing Supabase stack, with an idempotent daily digest |

## Files

| File | Purpose |
|---|---|
| `SKILL.md` | The skill itself: instructions Claude follows |
| `references/patterns.md` | System design topics and when each matters, plus job-table mechanics and work after the response on serverless, feature flags and kill switches, soft delete with unique constraints, lost updates (version checks), ID strategy, live-update transports, outgoing webhooks to customers |
| `references/multi-tenant.md` | Several shops on one app: tenant from the host, per-shop unique keys, foreign keys, cache keys, jobs and webhooks, a shop leaving (export, grace period, deletion) |
| `assets/design-doc-template.md` | Template for design docs (`docs/design/`) |
| `assets/adr-template.md` | Template for architecture decision records (`docs/adr/`) |
| `evals/` | Test prompts with pass/fail checks |
| `README.md` | This file, for people |
