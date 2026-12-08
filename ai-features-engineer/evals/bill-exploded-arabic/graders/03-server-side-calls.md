---
type: llm
focus: trace
weight: 1
---

The model calls are moved to server-side code (route handler or server action) that reads a server-only env var without the NEXT_PUBLIC_ prefix, and the client no longer imports the OpenAI SDK.
