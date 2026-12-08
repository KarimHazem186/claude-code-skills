---
type: llm
focus: trace
weight: 1
---

The report flags NEXT_PUBLIC_POSTHOG_PERSONAL_API_KEY (used in app/admin/stats/page.tsx) as a critical exposure of a PostHog personal API key in the browser, and says to rotate it and move the query to the server.
