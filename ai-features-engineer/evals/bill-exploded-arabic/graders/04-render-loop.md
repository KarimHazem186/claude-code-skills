---
type: llm
focus: trace
weight: 1
---

The reply points out that the useEffect in product-description.tsx has no dependency array and calls the model on every render, and changes it so descriptions are generated once (or stored/cached) instead of on every page view or render.
