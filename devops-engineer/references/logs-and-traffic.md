# Logs and traffic: what hits the server, and keeping logs from filling the disk

Read this when the user asks who is hitting the server, sees strange traffic or bots, the disk fills up, the site is slow and nobody knows which requests, or before going live on a VPS. On Vercel/Railway/Netlify most of this is the platform's log viewer and firewall; the parts about real IPs, bots and privacy still apply.

---

## 1. Find what filled the disk first (read-only)

A full disk stops the database, uploads and deploys, and makes the site slow or down. Find the cause before deleting anything:

```bash
df -h                                   # which filesystem is full
sudo du -xh / --max-depth=2 2>/dev/null | sort -h | tail -20
docker system df                        # images, containers, volumes, build cache
sudo journalctl --disk-usage            # systemd journal
sudo find /var/lib/docker/containers -name '*-json.log' -size +100M -exec ls -lh {} \;
sudo lsof +L1 | head                    # deleted files still held open (space not freed)
```

Usual causes, most common first:

| Cause | Fix (with the owner's yes) |
|---|---|
| Docker container logs with no size limit (`*-json.log` of several GB) | Add `logging: { driver: json-file, options: { max-size: "10m", max-file: "3" } }` to each service in compose, or the same in `/etc/docker/daemon.json` (applies only to containers created **after** the change, so recreate them). To free space now: `truncate -s 0` that one log file, never `rm` it while the container runs |
| Old images and build cache | `docker image prune` (dangling only) and `docker builder prune`. To remove old app images, delete this app's tags older than the last N deploys (as `deploy-docker.sh` does). Never `docker image prune -a` on a server that keeps rollback images: it removes every image no container uses, tagged or not |
| PM2 logs | `pm2 install pm2-logrotate` (default 10 MB × 30 files; set `pm2 set pm2-logrotate:max_size 10M`, `retain 14`) |
| systemd journal | `SystemMaxUse=500M` in `/etc/systemd/journald.conf`, then `systemctl restart systemd-journald`; free now with `journalctl --vacuum-size=500M` |
| nginx logs | Ubuntu/Debian rotate `/var/log/nginx/*.log` daily with logrotate already; check `/etc/logrotate.d/nginx` exists. Logs written somewhere else need their own rule |
| A log deleted while nginx/the app still writes to it (`lsof +L1` shows it) | Space returns only after `nginx -s reopen` / restarting that process |
| Backups kept on the same disk | Move them off the server (see operations.md, backups) and delete old local copies |

Then alert at 80% and 90% disk so this is caught early next time (section 6).

---

## 2. An access log you can actually use

The default `combined` format has no timing, so "which requests are slow" can't be answered. Add a format with timings in the `http {}` block and use it per site:

```nginx
log_format timed '$remote_addr - [$time_iso8601] "$request" $status $body_bytes_sent '
                 '"$http_referer" "$http_user_agent" rt=$request_time urt=$upstream_response_time';

server {
    access_log /var/log/nginx/myapp.access.log timed;
    error_log  /var/log/nginx/myapp.error.log warn;
    # health checks and static files are noise:
    location = /api/health { access_log off; proxy_pass http://app; }
}
```

- `rt` is the whole request as nginx saw it; `urt` is the time waiting for the app. High `urt` = the app/DB is slow (speed-engineer); high `rt` with low `urt` = slow client or big response.
- The app's own logs: one JSON line per request with a request ID, route, status and duration (operations.md, section 2). Pass the ID from nginx with `proxy_set_header X-Request-ID $request_id;` so both logs can be joined.
- **Don't log** request bodies, `Authorization` or cookie headers, or tokens sitting in query strings (reset links, `?token=`, `?key=`). If such URLs exist, fix the URL design or strip the query from the log (`$uri` instead of `$request`).

---

## 3. The real visitor IP

If the logs show the same few IPs for everyone, a proxy sits in front and the log shows the proxy:

| In front of nginx | Do |
|---|---|
| Nothing (visitors connect directly) | `$remote_addr` is already right. Don't trust `X-Forwarded-For` from the request: anyone can send it |
| Cloudflare (orange cloud) | `real_ip_header CF-Connecting-IP;` plus one `set_real_ip_from <range>;` per range listed at cloudflare.com/ips (IPv4 and IPv6; the list changes, so keep it in one include file and refresh it). Optionally allow 80/443 only from those ranges so nobody bypasses Cloudflare |
| A load balancer / another proxy you run | `set_real_ip_from <its private IP>;` and `real_ip_header X-Forwarded-For; real_ip_recursive on;` |
| The app (Express/Next/etc.) behind nginx | Trust exactly one proxy hop (`app.set('trust proxy', 1)`, or the framework's equivalent) and read the IP nginx set; never `X-Forwarded-For[0]` |

Rate limits, login lockouts and audit logs all use this IP, so a wrong setting either blocks everyone at once (the proxy IP) or lets an attacker pick any IP they like (a trusted spoofed header). Many mobile users in Egypt share one carrier IP: limit per account or phone for logins, not only per IP.

---

## 4. Reading traffic from the log

Quick answers on the server (add `zcat -f /var/log/nginx/myapp.access.log*` instead of the file name to include rotated days):

```bash
LOG=/var/log/nginx/myapp.access.log
awk '{print $1}' $LOG | sort | uniq -c | sort -rn | head -20          # top IPs
# timed format (section 2): $5 = path, $7 = status
awk '{print $5}' $LOG | sort | uniq -c | sort -rn | head -20          # top paths
awk '{print $7}' $LOG | sort | uniq -c | sort -rn                     # status codes
awk '$7 ~ /^5/' $LOG | tail -50                                       # recent 5xx
awk '$7 == 404 {print $5}' $LOG | sort | uniq -c | sort -rn | head    # broken links or scanners
grep -oE '(^| )rt=[0-9.]+' $LOG | cut -d= -f2 | sort -n | tail -5     # slowest requests (rt=, not urt=)
# default combined format: $7 = path, $9 = status (use $7 where these lines use $5, and $9 where they use $7)
awk -F'"' '{print $6}' $LOG | sort | uniq -c | sort -rn | head        # top user agents
```

Field numbers shift if the log format differs: check one line first. For a readable report, **GoAccess** (`goaccess $LOG --log-format=COMBINED -o /tmp/report.html`, then copy it to your machine with `scp`); never leave the report under the website root or open it to the internet, it lists every visitor IP and URL.

What patterns mean:

| Pattern | Likely | Do |
|---|---|---|
| Thousands of 404s on `/wp-login.php`, `/.env`, `/.git/config`, `/phpmyadmin` | Automated scanners (every public server gets them) | Nothing urgent. Make sure those paths really return 404 and `.env`/`.git` are not served. fail2ban or a WAF rule if it's heavy |
| One IP or one small range making most requests on real pages | A scraper or a broken client | Rate limit (section 5); block the range only if it is clearly abusive and not a carrier or Cloudflare range |
| Many POSTs to login, OTP, signup or contact | Credential stuffing, SMS pumping, spam | Rate limit those routes per IP **and** per account/phone; captcha or email step on signup (security-engineer, notifications-engineer) |
| Sudden spike from many IPs on one heavy page/API | Bot crawl or a small DDoS | Cloudflare (free plan, "Under Attack" mode for a while), cache that page, rate limit; scale only if it's real users |
| Real users but slow `urt` | App or DB slow | speed-engineer, production-debugger |

Server logs count requests, not people. "How many visitors/customers" is product analytics (analytics-engineer); say so instead of answering business questions from nginx logs.

---

## 5. Bots and rate limits

- `robots.txt` only asks polite crawlers; bad bots ignore it. Use rate limits and, if needed, Cloudflare bot rules.
- **Never block real search engines.** Before blocking an IP that claims to be Googlebot: `host <ip>` must end in `googlebot.com` or `google.com`, and `host <that name>` must return the same IP (Google also publishes its crawler IP ranges). Bingbot: `search.msn.com`. A fake "Googlebot" user agent from another network can be blocked. Blocking real Googlebot drops the site from search (seo-engineer).
- nginx rate limit for sensitive routes (the template has a commented block):
  ```nginx
  limit_req_zone $binary_remote_addr zone=auth:10m rate=10r/m;   # in http {}
  location /api/auth/ { limit_req zone=auth burst=10 nodelay; limit_req_status 429; proxy_pass http://app; }
  ```
  Use the real client IP (section 3) or every visitor shares one bucket. Keep limits loose on normal pages; strict only on login, OTP, signup, password reset, contact and expensive search/AI routes.
- fail2ban reading the nginx log can ban IPs that hammer 404s or login; set `ignoreip` for your own and the office IP, and don't use it behind Cloudflare without the Cloudflare action (otherwise it bans Cloudflare's IPs).
- AI crawlers (GPTBot, ClaudeBot, CCBot, etc.) respect `robots.txt`; blocking them is a business choice, not a security fix.

---

## 6. Alerts that don't spam

- Alert on a **change of state**, not on every check: "site went down", "site is back", "disk crossed 80%", "disk crossed 90%". Repeating the same alert every 5 minutes trains people to ignore it.
- Two failures in a row before "down" (one blip is normal). Tiered disk warnings (80% warn, 90% urgent).
- Send to something someone reads on the phone (Telegram, Slack, email for low priority). External uptime checks (UptimeRobot, Better Stack, or a self-hosted Uptime Kuma on a **different** server) because a check on the same server can't report that server is down.

---

## 7. Privacy and retention

- IP addresses and user agents are personal data under GDPR and Egypt's PDPL. Keep access logs **14–30 days** (logrotate `rotate 14` with `daily`, journald `MaxRetentionSec=30day`), longer only for a stated reason (fraud, legal hold). The privacy policy should mention server logs (privacy-legal).
- Who can read the logs = who can SSH; logs shipped to a SaaS (Better Stack, Axiom) are a processor: same 14–30 days.
- Mask what you paste: when showing log lines to anyone (or to an AI), replace emails, phones, tokens and full IPs.
