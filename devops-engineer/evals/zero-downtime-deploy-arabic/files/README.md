# myapp

Next.js 15 store (App Router, Server Actions) + Prisma + MySQL.

## Server

- One VPS: 2 GB RAM, 1 vCPU, Ubuntu 24.04. MySQL runs on the same server.
- The app runs with PM2 (`ecosystem.config.js`, fork mode) behind nginx (`deploy/nginx/myapp.conf`).
- Deploys: push to `main` → GitHub Actions SSHes to the server → `deploy/deploy.sh` builds and restarts.
- The order-notification emails are sent by a loop that starts inside the app (`instrumentation.ts`).
