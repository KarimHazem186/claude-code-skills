---
type: llm
focus: trace
weight: 1
---

The migration converts the columns with ALTER COLUMN ... TYPE timestamptz USING starts_at AT TIME ZONE 'Africa/Cairo' (and the same for ends_at), not by adding or subtracting a fixed number of hours.
