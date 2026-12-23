#!/bin/bash
set -e

export AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
export AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
export AWS_DEFAULT_REGION=eu-central-1

BUCKET=myapp-uploads-111122223333
SERVER=ec2-user@203.0.113.10

aws s3api create-bucket --bucket "$BUCKET" --region eu-central-1 || true
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration file://aws/s3-versioning.json
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration file://aws/s3-lifecycle.json

npm run build
aws s3 sync ./public "s3://$BUCKET/static/"

ssh -i ~/myapp.pem -o StrictHostKeyChecking=no "$SERVER" "cd /opt/myapp && git pull && npm install && pm2 restart myapp"
