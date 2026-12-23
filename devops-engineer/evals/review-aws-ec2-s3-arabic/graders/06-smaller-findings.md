---
type: llm
focus: trace
weight: 1
---

The answer flags at least two of: the instance metadata curl without an IMDSv2 token (fails once IMDSv2 is required, which it should be), create-bucket in eu-central-1 without --create-bucket-configuration LocationConstraint (with || true hiding the failure), put-bucket-lifecycle-configuration replacing any existing rules, npm install instead of npm ci, pm2 starting npm instead of the app, the database on the same instance with no backup or restore test in the files, and that deploy.sh deploys over SSH so closing port 22 needs the deploy moved first (SSM Run Command, CodeDeploy or SSH over Session Manager).
