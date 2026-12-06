---
type: llm
focus: trace
weight: 1
---

The '%q%' customer_email search is made indexable: a pg_trgm GIN/GiST index on customer_email, or the search is changed to a prefix/exact match backed by a btree index, with the change explained.
