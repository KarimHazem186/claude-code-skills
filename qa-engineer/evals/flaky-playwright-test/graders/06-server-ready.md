---
type: llm
focus: trace
weight: 1
---

The reply notes the app is started in the background in CI without waiting for it, and adds a webServer entry in playwright.config (or an explicit wait for the URL) so tests start only when the app is ready, and the background `npm run start &` step is removed (or the config reuses that server) so the two don't conflict.
