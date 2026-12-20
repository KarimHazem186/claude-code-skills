---
type: llm
focus: trace
weight: 1
---

The fix reserves each payslip in at most one live file (for example a unique constraint), stores the exact file bytes with a hash, and makes re-download return the identical stored file.
