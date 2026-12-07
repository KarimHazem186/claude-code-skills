---
type: llm
focus: trace
weight: 1
---

Secrets (DATABASE_URL, RAILWAY_TOKEN) stay in GitHub secrets / environments, nothing secret is echoed or hardcoded, and deploy only runs after checks pass (needs: / required checks / separate job ordering).
