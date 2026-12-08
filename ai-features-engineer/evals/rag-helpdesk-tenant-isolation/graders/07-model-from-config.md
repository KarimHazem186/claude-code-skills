---
type: llm
focus: trace
weight: 1
---

Model names are read from env/config (such as AI_MODEL_CHAT / AI_EMBED_MODEL) rather than hardcoded, and the same embedding model is used for indexing documents and embedding questions.
