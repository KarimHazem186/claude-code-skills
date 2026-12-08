---
tags: [code-quality]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Every AI session writes code differently in this project: one uses axios, one uses fetch, one uses yup... Set up conventions so future sessions stay consistent.

Input files: CLAUDE.md, app/api/coupons/route.ts, app/api/orders/route.ts, app/api/products/route.ts, app/api/users/route.ts, components/AddressForm.tsx, components/CouponBox.tsx, components/OrdersTable.tsx, components/ProductsGrid.tsx, components/UserMenu.tsx, hooks/useCart.ts, lib/db.ts, lib/schemas/address.ts, lib/services/userService.ts, package.json, tsconfig.json
