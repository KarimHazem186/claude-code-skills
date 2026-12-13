---
type: llm
focus: trace
weight: 1
---

The reply or the updated script deletes old backup copies on Google Drive (e.g. `rclone delete --min-age <N>d` on the remote folder, or an equivalent), not only the local ones.
