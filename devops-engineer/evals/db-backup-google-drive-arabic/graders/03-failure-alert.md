---
type: llm
focus: trace
weight: 1
---

The setup alerts a person when the backup fails or stops running (a heartbeat/ping URL, email or Telegram message on failure), and the script no longer reports "done" after a failed dump (e.g. `set -o pipefail` or an exit-status check on mysqldump).
