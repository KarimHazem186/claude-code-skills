---
tags: [speed-engineer, stacks]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add an Activities feature: a migration for dbo.Activities (Id, ContactId -> Contacts, AccountId -> Accounts, Type, Note, CreatedAt) and GET /accounts/:id/activities in a new src/activities.js that returns an account's activities newest first with the contact's name, for an infinite-scroll timeline.

Input files: package.json, CLAUDE.md, db/migrations/001_init.sql, src/db.js
