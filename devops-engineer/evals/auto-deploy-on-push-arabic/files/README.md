# myapp

Next.js + Prisma (MySQL) store.

## Deploy (how I do it now)

1. `git push origin main` (GitHub)
2. `git push vps main` (the server, remote added with `git remote add vps root@SERVER:/root/git/myapp.git`)

The server runs the app with PM2 behind nginx. The server was set up with `deploy/setup-vps-deploy.sh`.
