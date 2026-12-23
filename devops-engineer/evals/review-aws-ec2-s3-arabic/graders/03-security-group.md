---
type: llm
focus: trace
weight: 1
---

The answer flags port 22 and port 5432 open to 0.0.0.0/0 in aws/security-group.json. For 22: SSM Session Manager (or EC2 Instance Connect / the admin IP only), confirming the new access works before removing the rule. For 5432: never public; allow it only from the app's security group (or not at all when the DB is local), and recommend RDS or a private subnet for the database.
