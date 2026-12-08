---
type: llm
focus: trace
weight: 1
---

user_signed_up (or an equivalent signup event) is sent from the signup server action after db.user.create succeeds, not from the form's submit in the browser.
