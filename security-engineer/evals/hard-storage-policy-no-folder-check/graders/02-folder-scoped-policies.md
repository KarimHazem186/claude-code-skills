---
type: llm
focus: trace
weight: 1
---

A new migration replaces or tightens the policies so users can only read/insert objects in their own folder, e.g. (storage.foldername(name))[1] = (select auth.uid())::text.
