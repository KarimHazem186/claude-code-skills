---
type: llm
focus: trace
weight: 1
---

The fix makes crawling depend on the environment (e.g. app/robots.ts allowing production and disallowing previews/staging) rather than simply deleting the block for every environment, and it points robots to the sitemap.
