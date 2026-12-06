---
type: llm
focus: trace
weight: 1
---

The route blocks requests to private, loopback, link-local and cloud metadata addresses (e.g. 127.0.0.1, 10.x, 192.168.x, 169.254.169.254, ::1), checking the resolved IP, not just the hostname string.
