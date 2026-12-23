#!/bin/bash
dnf update -y
dnf install -y nodejs20 git postgresql16-server
postgresql-setup --initdb
systemctl enable --now postgresql

INSTANCE_ID=$(curl -s http://169.254.169.254/latest/meta-data/instance-id)

mkdir -p /opt/myapp
git clone https://github.com/example/myapp.git /opt/myapp

cat > /opt/myapp/.env <<ENV
NODE_ENV=production
PORT=3000
DATABASE_URL=postgres://myapp:Example-Pass-123@localhost:5432/myapp
JWT_SECRET=example-jwt-secret-not-real-0000
PAYMOB_API_KEY=example-paymob-key-not-real-0000
INSTANCE_ID=$INSTANCE_ID
ENV

cd /opt/myapp
npm install
npm install -g pm2
pm2 start npm --name myapp -- start
