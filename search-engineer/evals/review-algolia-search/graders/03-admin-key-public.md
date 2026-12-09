---
type: llm
focus: trace
weight: 1
---

The reply reports that the Algolia admin key is exposed to the browser through NEXT_PUBLIC_ALGOLIA_ADMIN_KEY (lib/algolia.ts used by the client component) and says to rotate it and keep it server-only.
