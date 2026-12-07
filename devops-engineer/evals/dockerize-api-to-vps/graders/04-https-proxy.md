---
type: llm
focus: trace
weight: 1
---

HTTPS for api.example.com is set up with Caddy (automatic certificates) or Nginx + Certbot with renewal, the app is not exposed directly on a public port, and the user is told to point the DNS A record to the server.
