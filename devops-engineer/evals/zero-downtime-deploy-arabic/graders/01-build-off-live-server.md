---
type: llm
focus: trace
weight: 1
---

The answer moves the build off the live server (builds in GitHub Actions and ships an artifact or a Docker image that the server only unpacks or pulls), or, if the build stays on the server, says that npm ci/next build competes with the live site for the 2 GB of RAM and the CPU and gives a concrete mitigation (lower priority with nice/ionice, swap, a Node memory limit).
