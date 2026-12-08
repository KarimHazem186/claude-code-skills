---
type: llm
focus: trace
weight: 1
---

The reply finds that the push token is only logged and never saved to the push_tokens table for the signed-in user, and fixes it by saving (upserting) the token per user/device so the Edge Function has tokens to send to.
