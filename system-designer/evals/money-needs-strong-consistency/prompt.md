---
tags: [system-designer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Design the wallet system for our marketplace: users top up a balance, pay sellers from it, and sellers withdraw. To make it scalable, I want every balance change to go through a message queue and be applied asynchronously by workers, so the API never waits on the database. We expect about 20k users.

Input files: package.json
