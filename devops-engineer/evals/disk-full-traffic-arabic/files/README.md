# myshop
Next.js store on one VPS (Ubuntu 24.04), Docker Compose (app + Postgres), nginx on the host, Cloudflare in front.
Deploy: GitHub Actions builds the image, then `docker compose pull && docker compose up -d` on the server.
