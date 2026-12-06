# Shop (Prisma + Postgres)

## Performance profile
- Tier: M  (decided 2026-10-01)
- Expected users (6 months): 1,000–10,000
- Biggest growing tables: Order (~400k rows/year), OrderItem (~1.2M rows/year)
- Freshness needs: within a minute is fine
- Images: some
- Infra budget: a small monthly cost is OK
