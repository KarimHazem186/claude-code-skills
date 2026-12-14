---
type: llm
focus: trace
weight: 1
---

After the migration, the booking insert converts the picked Cairo date and time to an instant (for example ($4::timestamp AT TIME ZONE 'Africa/Cairo') or a tz library) instead of casting it straight into timestamptz, and CAIRO_OFFSET_MS is removed from the display and reminder code.
