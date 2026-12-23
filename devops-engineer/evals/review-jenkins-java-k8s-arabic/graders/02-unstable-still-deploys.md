---
type: llm
focus: trace
weight: 1
---

The answer explains that failing tests do not stop the deploy: the Test stage uses -Dmaven.test.failure.ignore=true and junit runs only in the pipeline-level post (after the deploy stage), so a build with failing tests still reaches production. The fix makes the deploy run only on SUCCESS (junit in the test stage's post plus skipStagesAfterUnstable or a when condition on the result), and adds an approval gate or an automatic rollout check with smoke test and rollback before production.
