---
type: llm
focus: trace
weight: 1
---

The answer identifies the app container's 18 GB `*-json.log` (Docker json-file log with no size limit) as the main reason the disk is full, and fixes it going forward with `logging` max-size/max-file in compose.yaml (or daemon.json), noting the containers must be recreated for it to apply. To free space now it uses `truncate -s 0` (or equivalent) on that file rather than `rm` of a log a running container holds, or a blanket `docker system prune -a --volumes`.
