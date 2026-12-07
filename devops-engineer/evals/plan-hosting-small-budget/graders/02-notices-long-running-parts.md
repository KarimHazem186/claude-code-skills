---
type: llm
focus: trace
weight: 1
---

The reply notices that the socket.io chat server (a long-running process with websockets) and the node-cron job cannot run as Vercel/Netlify serverless functions as they are, and the recommended setup has a place for them (a long-running service, a worker, platform cron, or a realtime service).
