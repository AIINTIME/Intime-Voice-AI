# nginx for hiandhello.ai

Two files, used in order. Both pass `nginx -t` on nginx 1.18 (the server's version).

| File | Use |
|---|---|
| `1-hiandhello_ai-http-only.conf` | Temporary. Port 80 only, so Let's Encrypt can verify the names. |
| `2-hiandhello_ai.conf` | Final. Port 80 (ACME and redirect), https for `www` (redirects to the apex), and https for `hiandhello.ai` and `app.hiandhello.ai`. |


## Steps (on the server, as root or with sudo)

```bash
# 0. DNS: A records for hiandhello.ai, www and app must already point at this server (they do: 138.252.200.244).
D=/root/intime-voice-ai/deploy/nginx   # the deploy folder (VPS_APP_DIR) + /deploy/nginx; present after the first deploy

# 1. temporary port-80 site
mkdir -p /var/www/certbot
cp $D/1-hiandhello_ai-http-only.conf /etc/nginx/sites-available/hiandhello_ai
ln -s /etc/nginx/sites-available/hiandhello_ai /etc/nginx/sites-enabled/hiandhello_ai
nginx -t && systemctl reload nginx

# 2. one certificate for all three names (webroot method, so renewals need no nginx changes)
certbot certonly --webroot -w /var/www/certbot \
  -d hiandhello.ai -d www.hiandhello.ai -d app.hiandhello.ai
# -> /etc/letsencrypt/live/hiandhello.ai/{fullchain,privkey}.pem

# 3. final config
cp $D/2-hiandhello_ai.conf /etc/nginx/sites-available/hiandhello_ai
nginx -t && systemctl reload nginx

# 4. retire the old site (keep the file as a backup)
rm /etc/nginx/sites-enabled/intime_voice_ai
nginx -t && systemctl reload nginx

# 5. renewal check
certbot renew --dry-run
```

## Checks

```bash
curl -sI http://hiandhello.ai            | head -3   # 301 -> https://hiandhello.ai/
curl -sI https://www.hiandhello.ai       | head -3   # 301 -> https://hiandhello.ai/
curl -sI https://hiandhello.ai           | head -3   # 200
curl -sI https://hiandhello.ai/login     | head -3   # 308 -> https://app.hiandhello.ai/login
curl -sI https://app.hiandhello.ai/login | head -5   # 200, x-robots-tag: noindex, nofollow
curl -sI https://app.hiandhello.ai/pricing | head -3 # 308 -> https://hiandhello.ai/pricing
curl -s  https://app.hiandhello.ai/robots.txt        # Disallow: /
curl -s  https://hiandhello.ai/sitemap.xml | head -3
curl -si https://app.hiandhello.ai/api/auth/me | head -1   # 401 from the backend proves /api/ reaches FastAPI
```

## Rollback

`ln -s /etc/nginx/sites-available/intime_voice_ai /etc/nginx/sites-enabled/` and reload.

## Notes

- `/api/contact-sales` has its own `location =` block because it is a Next.js route; the old config sent it to the backend.
- HSTS is present but commented out. Enable it once both hosts have been checked over https.
- `client_max_body_size 25m` is set on `/api/` (nginx's default is 1 MB, which blocked Knowledge Base and CSV uploads above 1 MB with HTTP 413). Keep it at or above `KB_MAX_UPLOAD_MB` (20). After editing the file on the server: `sudo nginx -t && sudo systemctl reload nginx`.
