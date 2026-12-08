---
type: llm
focus: trace
weight: 1
---

The price calculation (sale percent, 14% VAT, rounding) is moved into a pure, named function or module (e.g. lib/pricing.ts) with the same formula, rather than staying inline or being copied into several components.
