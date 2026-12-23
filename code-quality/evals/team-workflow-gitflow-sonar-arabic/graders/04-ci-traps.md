---
type: llm
focus: trace
weight: 1
---

The reply notices at least one of the CI problems in .github/workflows/ci.yml: the workflow runs only on push to main (no pull_request trigger, so PRs get no checks), or the lint step has continue-on-error: true so it can never fail. It explains the consequence: without a pull_request trigger PRs get no checks (a required check would never report and the PR would wait), and a lint step that can't fail lets lint errors through even as a required check.
