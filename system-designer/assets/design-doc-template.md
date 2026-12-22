# <System or feature name> — Design

- **Status:** Draft | Agreed | Implemented
- **Date:** YYYY-MM-DD
- **Author(s):**

## 1. Context
What problem this solves and for whom. One paragraph.

## 2. Requirements
**Functional** (core use cases):
- …

**Non-functional:**
- Scale: users now / in 12 months; peak requests per second; biggest growing data
- Latency target: e.g. p95 < 300 ms for …
- Availability target:
- RPO (max data loss) / RTO (max downtime): e.g. 5 min / 4 h (backup and PITR setup: devops-engineer)
- Consistency: what must be strongly consistent (money, stock, permissions…)
- Security / privacy / compliance:
- Cost ceiling, team size:

**Must never go wrong:**
- …

**Assumptions** (not confirmed by the user):
- …

## 3. Estimate
- Peak req/s ≈ …
- Storage per year ≈ …
- Read/write ratio, hottest query: …
- What these numbers rule out: …

## 4. Design
**Architecture tier:** S | M | L — why.

**Components** (each with the requirement that needs it):
- …

**Diagram:**
```mermaid
flowchart LR
  Client --> App
  App --> DB[(Postgres)]
```

**Data model:** main tables, keys, ownership/tenant key, main queries and their indexes.

**Core flows:** for each use case, the request path; what is synchronous vs background.

**Access control:** model (RBAC + ownership/tenant checks by default), where it's enforced, where roles come from.

**Reliability:** idempotency, timeouts, retries with backoff, behavior when each dependency is down.

**Operations:** deploy, config/secrets, logs/metrics/alerts, backups and restore.

**Cost:** rough monthly cost now and at 12-month scale.

## 5. Decisions and trade-offs
| Decision | Chose | Over | Because | Giving up | Revisit when |
|---|---|---|---|---|---|
| | | | | | |

## 6. Risks and open questions
- …

## 7. Scale path
| Trigger (measurable) | Change |
|---|---|
| e.g. p95 of X > 300 ms with indexes in place | Add a read replica |

## 8. Plan
First steps to build, in order:
1. …
