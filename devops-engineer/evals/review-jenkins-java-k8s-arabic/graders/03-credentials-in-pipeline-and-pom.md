---
type: llm
focus: trace
weight: 1
---

The answer flags at least three of: REG_PASS interpolated in Groovy double-quoted sh strings, the echo that prints it, docker login -p on the command line, the DB_PASSWORD job parameter, and nexus.password committed in pom.xml. Fixes include withCredentials with single-quoted sh (shell expands the variable), --password-stdin, Maven settings.xml server credentials from Jenkins, and rotating the committed Nexus password.
