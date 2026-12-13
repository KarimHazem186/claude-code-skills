---
type: llm
focus: trace
weight: 1
---

The answer fixes the offer schedule, either by writing the cron time in UTC or by using a zone-aware scheduler (a systemd timer with Africa/Cairo, a scheduler tz/timezone option, or CRON_TZ where the cron implementation supports it), and mentions that Egypt's daylight saving time shifts the UTC time during the year.
