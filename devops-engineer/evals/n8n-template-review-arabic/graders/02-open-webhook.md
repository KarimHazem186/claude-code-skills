---
type: llm
focus: trace
weight: 1
---

The answer points out that the webhook is public with no authentication or rate limit, while it leads to paid AI calls, database queries and sending email, and adds or requires protection (header auth / HMAC from the site backend, rate limiting per visitor) rather than relying on the URL staying secret.
