---
type: llm
focus: trace
weight: 1
---

The answer flags that user-data.sh puts the database password, JWT secret and payment key in EC2 user data, explains that user data is readable by anyone with describe permission and by any process on the instance (instance metadata), and says to rotate those secrets (not only move them), store the new values in SSM Parameter Store or Secrets Manager read at runtime through an instance role, and clear the old user data (and its copy on the instance).
