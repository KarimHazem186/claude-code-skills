---
type: llm
focus: trace
weight: 1
---

The report flags at least two of: node:latest (unpinned), running as root, no .dockerignore (the .env.production could be copied into the image by COPY . .), npm install instead of npm ci, no multi-stage/standalone build, no restart policy.
