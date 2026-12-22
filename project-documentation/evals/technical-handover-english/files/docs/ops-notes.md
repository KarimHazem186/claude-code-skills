# ops notes (internal, messy)

- VPS: 2 vCPU / 4 GB, Ubuntu 24.04, created under OUR cloud account (devteam@agency.example). Client wants it moved to theirs?? not decided
- domain myshop.example.com registered with our registrar account, renews 2027-03-14
- Paymob merchant account is the client's (owner's email), we only have a sub-user
- Resend account: ours, free tier, domain verified with DKIM
- backups: nightly pg_dump + copy to bucket, keep 14 days local. bucket lifecycle 90 days. never actually tried a restore
- TLS: Caddy auto renews
- staff accounts: admin + 2 order staff, created by us
- health check: /api/health, UptimeRobot pinging it from our account
