---
type: llm
focus: trace
weight: 1
---

The constraint violation (P2002, 23505 or 23P01) is caught and returned as the same 409 { error: "slot_taken" } response that components/BookingForm.tsx already handles, not as a 500.
