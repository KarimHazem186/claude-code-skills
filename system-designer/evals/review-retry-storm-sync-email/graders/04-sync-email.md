---
type: llm
focus: trace
weight: 1
---

The review flags that emails are sent synchronously in the request path and recommends moving them to a background job/queue (with retries) so checkout doesn't depend on the email provider.
