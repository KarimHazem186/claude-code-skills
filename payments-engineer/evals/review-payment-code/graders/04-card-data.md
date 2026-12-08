---
type: llm
focus: trace
weight: 1
---

The reply flags that the app collects, logs and stores full card numbers and CVV (save-card-form.tsx, app/api/cards/route.ts, SavedCard model) as critical and says to remove it and use the provider's hosted checkout or saved-card tokens instead, deleting the stored card data.
