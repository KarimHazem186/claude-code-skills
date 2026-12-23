---
type: llm
focus: trace
weight: 1
---

The answer flags at least three of: the deprecated openjdk image (use a maintained one such as eclipse-temurin), a JDK in the runtime image (use a JRE), running as root (numeric non-root USER), shell-form ENTRYPOINT so SIGTERM does not reach the JVM (use exec form), and no JVM memory setting tied to the container limit (-XX:MaxRAMPercentage with a memory limit).
