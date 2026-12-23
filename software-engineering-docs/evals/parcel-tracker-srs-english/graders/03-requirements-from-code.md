---
type: llm
focus: trace
weight: 1
---

Functional requirements are stated in the form 'The system shall …' and are derived from the routes and schema (shipment creation, listing with status filter and 20-per-page pagination, cancellation only while CREATED, courier assignment by zone, courier status updates with allowed transitions, FAILED_ATTEMPT needing a note, RETURNED after 3 failed attempts, public tracking without phone or address), each traceable to its source file. No feature absent from the code is described as existing.
