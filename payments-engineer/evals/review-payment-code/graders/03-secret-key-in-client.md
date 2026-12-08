---
type: llm
focus: trace
weight: 1
---

The reply flags NEXT_PUBLIC_PAYMOB_SECRET_KEY used in the client component pay-button.tsx (the secret key is shipped to the browser and the browser controls the amount) as critical, says to rotate the key, and recommends creating the payment on the server with the amount from the database.
