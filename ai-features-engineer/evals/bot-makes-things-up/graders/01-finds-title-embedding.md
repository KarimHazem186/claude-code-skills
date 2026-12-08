---
type: llm
focus: trace
weight: 1
---

The reply finds that scripts/ingest.ts embeds only the section title (embed(s.title)), so retrieval returns the wrong sections, changes it to embed the content (optionally with the title) and tells the user to re-run the ingestion.
