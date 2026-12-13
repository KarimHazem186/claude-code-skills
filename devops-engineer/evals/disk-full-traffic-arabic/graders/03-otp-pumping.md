---
type: llm
focus: trace
weight: 1
---

The answer identifies the real abuser: one client (198.51.100.77, python-requests user agent) sending a large share of all requests as POST /api/auth/otp, which explains the SMS bill. The fix goes beyond an IP block: a rate limit on the OTP route per IP and per phone number (nginx limit_req and/or in the route), a cap or cooldown on codes per phone, and it points out that the route logs the OTP code itself (and the phone) with console.log, which also feeds the huge container log.
