---
type: llm
focus: trace
weight: 1
---

The response flags that infra/bucket-policy.json allows "Principal": "*" s3:GetObject on myapp-uploads/*, the bucket that holds national ID card uploads (kyc/...), so anyone on the internet can download them, and ranks it as the most severe (Critical) problem. The fix keeps the ID cards private (Block Public Access including block_public_policy and restrict_public_buckets, remove the public statement, serve them with short presigned URLs after an ownership check, public product images through CloudFront or a separate bucket) and treats the already-uploaded files as possibly exposed.
