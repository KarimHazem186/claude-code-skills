---
type: llm
focus: trace
weight: 1
---

The validation rules for the phone (and ideally the name) are defined once in a zod schema that both the client form and the server action use (shared module or exported schema), rather than separate or client-only rules.
