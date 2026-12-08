---
type: llm
focus: trace
weight: 1
---

A migration adds a chunks table with a pgvector column whose dimension matches the chosen embedding model (or is tied to it in a comment/config), plus a company id column and an HNSW (or IVFFlat) index whose operator class matches the distance operator used in the query.
