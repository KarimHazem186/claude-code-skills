---
type: llm
focus: trace
weight: 1
---

The response flags that app/api/import-image/route.ts fetches any user-supplied URL with only a startsWith('http') check, so it can reach internal addresses including the instance metadata service at 169.254.169.254, and that infra/main.tf leaves http_tokens = "optional" (IMDSv1). The fix includes a resolved-IP check that blocks private and link-local addresses (with redirect handling) and requiring IMDSv2, and it does not rely on IMDSv2 alone.
