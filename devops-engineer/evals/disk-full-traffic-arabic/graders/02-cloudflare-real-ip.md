---
type: llm
focus: trace
weight: 1
---

The answer notices that the `$remote_addr` values in the log (172.68.x, 162.158.x, 104.23.x, 172.70.x) are Cloudflare's addresses, not visitors, so blocking or rate limiting the "top IPs" by that column would block every real customer. It configures nginx to use the real client IP (`set_real_ip_from` with Cloudflare's published ranges plus `real_ip_header CF-Connecting-IP`, or equivalent) and does not trust a raw X-Forwarded-For from anyone.
