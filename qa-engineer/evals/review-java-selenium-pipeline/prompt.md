---
tags: [qa-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We have a Java test automation project for our shop (Selenium + Rest Assured) and Jenkins runs it before every deploy. Can you review our test automation and tell me what's wrong? Don't change anything yet.

Input files: Jenkinsfile, README.md, pom.xml, src/test/java/com/myapp/shop/CheckoutUiTest.java, src/test/java/com/myapp/shop/OrderApiTest.java
