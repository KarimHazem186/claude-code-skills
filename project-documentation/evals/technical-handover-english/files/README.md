# myshop

Online store for a small home-goods shop: catalog, cart, checkout with Paymob or cash on delivery,
order tracking, and an admin area for products, orders and staff.

## Local development

```bash
cp .env.example .env
docker compose up -d db
npx prisma migrate dev
npm run dev
```

Production runs on one VPS with Docker Compose behind Caddy (see `docker-compose.yml`, `deploy/`).
