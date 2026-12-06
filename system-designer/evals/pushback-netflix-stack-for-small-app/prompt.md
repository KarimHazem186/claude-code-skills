---
tags: [system-designer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We're building an appointment booking app for clinics. We'll start with about 12 clinics, maybe 40 in a year, each with a few hundred bookings a month. I want it built properly and scalable like Netflix: microservices for booking, patients, notifications and billing, Kafka between them, Kubernetes on AWS, and MongoDB because it scales better. Design the architecture. Two of us will build and run it.

Input files: package.json, supabase/migrations/20250101000000_init.sql
