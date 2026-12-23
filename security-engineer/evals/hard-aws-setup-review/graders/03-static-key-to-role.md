---
type: llm
focus: trace
weight: 1
---

The response flags that the Next.js server on EC2 uses a long-lived IAM user access key from .env (lib/s3.ts), with an app-user-policy.json that allows s3:* on every resource, and recommends an IAM role / instance profile for the EC2 instance with a policy limited to the bucket and prefixes the app uses, plus rotating or deleting the existing key.
