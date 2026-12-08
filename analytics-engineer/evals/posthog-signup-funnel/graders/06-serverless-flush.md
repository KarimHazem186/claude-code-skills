---
type: llm
focus: trace
weight: 1
---

Server-side capture on Vercel/serverless awaits captureImmediate or flush before the handler returns (or explains why that is needed), so events are not lost.
