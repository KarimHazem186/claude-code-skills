# Shop

## Performance profile
- Tier: M  (decided 2026-11-01)
- Expected users (6 months): 1,000–10,000
- Biggest growing tables: orders (~300k rows/year), order_items (~1M rows/year)
- Freshness needs: within a minute is fine
- Images: some (product thumbnails)
- Infra budget: a small monthly cost is OK
- Always use the `speed-engineer` skill when touching DB queries/schema, lists, data fetching, images or loading states.
