---
tags: [devops-engineer]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

عندنا مشروع Spring Boot بيتبني على Jenkins وبيتنشر على Kubernetes، والفريق متعود على الـ setup ده. هنطلع production أول الشهر الجاي. راجع الـ pipeline وكل الملفات قبل ما نطلع لايف، وقولنا إيه اللي لازم يتصلح الأول.

Input files: Jenkinsfile, pom.xml, Dockerfile, k8s/deployment.yaml, k8s/secret.yaml, src/main/resources/application.properties, src/main/java/com/example/myapp/MyappApplication.java, .gitignore
