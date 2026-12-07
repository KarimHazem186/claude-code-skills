---
type: llm
focus: trace
weight: 1
---

A Dockerfile is added that uses a pinned Node base image (e.g. node:22-alpine, not latest), a multi-stage build with npm ci, runs as a non-root USER, and generates the Prisma client; a .dockerignore excludes .env files, node_modules and .git.
