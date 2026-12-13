---
type: llm
focus: trace
weight: 1
---

The answer sets up ongoing limits so this doesn't happen again beyond the Docker log fix: at least two of nginx log rotation/retention (logrotate, ~14–30 days), journald size cap (SystemMaxUse / vacuum, since /var/log/journal is 2.3 GB), and a disk alert (for example at 80% and 90%).
