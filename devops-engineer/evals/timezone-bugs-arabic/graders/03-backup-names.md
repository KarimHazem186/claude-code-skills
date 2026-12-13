---
type: llm
focus: trace
weight: 1
---

The answer explains why the backup date looks wrong (a 12-hour %I-%p name and/or a UTC date taken just after Cairo midnight) and changes the file name to a sortable 24-hour timestamp in UTC (or with the zone written out), such as date -u +%Y%m%dT%H%M%SZ.
