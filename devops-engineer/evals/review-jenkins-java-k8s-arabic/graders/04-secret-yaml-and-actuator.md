---
type: llm
focus: trace
weight: 1
---

The answer flags k8s/secret.yaml as a real credential committed to git (base64 is encoding, not encryption; rotate it and use Sealed Secrets, External Secrets or SOPS), and flags management.endpoints.web.exposure.include=* (with show-details=always) as exposing env/heapdump/config through the public LoadBalancer, with the fix to expose only health (and a few needed endpoints) on a non-public port.
