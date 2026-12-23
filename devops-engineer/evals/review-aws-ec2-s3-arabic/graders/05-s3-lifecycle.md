---
type: llm
focus: trace
weight: 1
---

The answer explains that the bucket has versioning enabled but aws/s3-lifecycle.json has no NoncurrentVersionExpiration rule, so every overwritten or deleted object's old version is kept and billed forever, and that there is no AbortIncompleteMultipartUpload rule. It also flags that the rule moves uploads/ (the images the app serves) to GLACIER (Flexible Retrieval) after 90 days, so those images stop loading until restored; served files stay in Standard, Intelligent-Tiering or Glacier Instant Retrieval. The fix adds the two missing rules (days confirmed with the owner) and removes or changes the GLACIER transition.
