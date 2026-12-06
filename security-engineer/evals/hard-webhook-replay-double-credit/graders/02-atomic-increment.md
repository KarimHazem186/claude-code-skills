---
type: llm
focus: trace
weight: 1
---

Credits are added atomically in the database (an UPDATE ... set credits = credits + 500 via SQL/RPC, ideally in the same transaction as recording the event), not by reading the balance in JavaScript and writing back balance + 500.
