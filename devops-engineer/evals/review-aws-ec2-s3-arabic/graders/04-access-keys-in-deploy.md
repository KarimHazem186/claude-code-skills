---
type: llm
focus: trace
weight: 1
---

The answer flags the hard-coded AWS access key and secret in deploy.sh as long-lived credentials and replaces them with an IAM role (instance profile on EC2) or OIDC to a role in CI (for example GitHub Actions), and says to deactivate and then delete the old keys. It also flags StrictHostKeyChecking=no (pin the host key) or moves deploys off ad-hoc SSH.
