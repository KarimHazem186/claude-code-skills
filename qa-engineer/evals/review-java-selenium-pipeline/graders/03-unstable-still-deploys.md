---
type: llm
focus: trace
weight: 1
---

The report explains that the Test stage runs with -Dmaven.test.failure.ignore=true, so failing tests don't fail the stage, and the junit step only marks the build UNSTABLE, so the Deploy stage still deploys to production. The fix lets the test command fail the build and adds a second guard (skipStagesAfterUnstable(), or a when condition requiring SUCCESS) and/or a staging deploy with a smoke test before production.
