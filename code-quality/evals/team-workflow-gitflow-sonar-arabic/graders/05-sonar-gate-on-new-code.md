---
type: llm
focus: trace
weight: 1
---

On SonarQube the reply says lint, typecheck and CI come first (or that it is optional for a team this size) and, if they add it, the quality gate applies to new code rather than failing on the existing legacy debt (e.g. the any's in lib/pricing.ts), the gate fails the pipeline or is a required check (keeping it informational for a while because tests are few is also acceptable), and the token is stored as a CI secret, not in the repo.
