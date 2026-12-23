---
type: llm
focus: trace
weight: 1
---

The answer flags the :latest image: kubectl apply of an unchanged manifest rolls nothing out (old pods keep running while the pipeline is green) and there is no tag to roll back to. The fix tags the image with the commit SHA (or digest), deploys that exact tag, waits with kubectl rollout status, and promotes the same image instead of rebuilding for production.
