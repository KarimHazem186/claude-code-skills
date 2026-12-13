---
type: llm
focus: trace
weight: 1
---

The answer keeps storing timestamps in UTC and changes the report so "today" starts at midnight in Africa/Cairo converted to UTC for the query (for example with Intl/date-fns-tz/Luxon or CONVERT_TZ), explaining that setHours(0,0,0,0) on the UTC server uses UTC midnight.
