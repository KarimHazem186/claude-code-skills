# Clinic appointments

Appointment booking for a small outpatient clinic (one branch, several doctors).
Default language: Arabic (`/ar`), English available (`/en`).

## Run locally

```bash
cp .env.example .env   # fill DATABASE_URL, NEXTAUTH_SECRET and the SEED_* passwords
npx prisma migrate dev
npm run seed           # demo doctors, patients and appointments + one account per role
npm run dev            # http://localhost:3000/ar
```
