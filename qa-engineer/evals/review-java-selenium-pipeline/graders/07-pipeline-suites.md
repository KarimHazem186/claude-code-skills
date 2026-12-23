---
type: llm
focus: trace
weight: 1
---

The report addresses how the suite runs in the pipeline: at least two of - browser/API tests named *Test run under Surefire as unit tests (Failsafe *IT or tags to separate them), the project compiled twice (clean install -DskipTests, then mvn test) instead of one ./mvnw -B -ntp verify, and which suites run on PR vs after a staging deploy vs nightly.
