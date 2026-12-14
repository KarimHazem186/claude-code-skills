---
type: llm
focus: trace
weight: 1
---

The reminder job compares real instants (for example starts_at between now() + 24 hours and a window after it, on timestamptz) with no offset arithmetic, and still sends each reminder once.
