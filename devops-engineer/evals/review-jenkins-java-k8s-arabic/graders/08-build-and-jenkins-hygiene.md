---
type: llm
focus: trace
weight: 1
---

The answer flags at least three of: builds on the controller (label 'master'; controller should have 0 executors, builds on agents), pollSCM every minute instead of a webhook, no timeout/disableConcurrentBuilds/buildDiscarder options, mvn instead of a committed Maven wrapper, install -DskipTests in the build, the 2.1-SNAPSHOT dependency in a 1.0.0 release, plain-HTTP Nexus URLs, and spring.jpa.hibernate.ddl-auto=update changing the production schema outside migrations.
