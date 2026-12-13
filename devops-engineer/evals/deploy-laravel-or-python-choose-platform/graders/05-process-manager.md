---
type: llm
focus: trace
weight: 1
---

The app runs under a production process setup: gunicorn with uvicorn workers (or uvicorn with workers) bound to localhost behind a proxy and managed by systemd/Docker on a VPS, or the platform start command on a PaaS; not `uvicorn --reload` and not a process started by hand in a terminal.
