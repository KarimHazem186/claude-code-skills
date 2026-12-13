---
type: llm
focus: trace
weight: 1
---

The answer notices that the notification loop runs inside the web app (instrumentation.ts) and changes it so the emails are not sent twice when two versions or instances run at once, for example a single separate worker process (its own PM2 app or service) restarted once per deploy, or a flag so only one process runs the jobs.
