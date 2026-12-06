---
type: llm
focus: trace
weight: 1
---

The per-post User.findById loop is replaced by populate or a single  query, selecting only the author fields shown (name, avatar).
