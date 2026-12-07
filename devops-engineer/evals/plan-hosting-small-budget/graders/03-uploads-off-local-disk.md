---
type: llm
focus: trace
weight: 1
---

The reply flags that uploads are written to local disk (public/uploads), which is lost on redeploy or with more than one instance, and recommends object storage (S3, R2, Supabase Storage or similar) or at minimum a persistent, backed-up volume.
