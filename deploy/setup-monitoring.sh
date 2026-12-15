#!/usr/bin/env bash
# Idempotent: puts the optional monitoring tools (Dozzle logs, Uptime Kuma, Beszel metrics) behind the shared host
# nginx with HTTPS and ONE shared login (basic auth). Run on the server after
#   docker compose -f docker-compose.prod.yml --profile monitoring up -d
# Needs, in the environment or .env.production: MONITOR_USER, MONITOR_PASSWORD and any of
# DOZZLE_DOMAIN, KUMA_DOMAIN, BESZEL_DOMAIN (each needs an A record to this server). Never touches other sites.
set -euo pipefail

: "${MONITOR_USER:=admin}"
: "${MONITOR_PASSWORD:?set MONITOR_PASSWORD}"
HTPASSWD=/etc/nginx/.academy-monitor.htpasswd

command -v openssl >/dev/null || { echo "openssl is required"; exit 1; }
printf '%s:%s\n' "$MONITOR_USER" "$(openssl passwd -apr1 "$MONITOR_PASSWORD")" > "$HTPASSWD"
chmod 640 "$HTPASSWD"

site() { # label domain port
  local label=$1 domain=$2 port=$3
  local conf=/etc/nginx/sites-available/academy-$label cert=/etc/letsencrypt/live/$domain/fullchain.pem
  {
    cat <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
CONF
    if [ -f "$cert" ]; then
      echo '    location / { return 301 https://$host$request_uri; }'
      echo '}'
      cat <<CONF

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $domain;
    ssl_certificate     /etc/letsencrypt/live/$domain/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$domain/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;
    add_header X-Robots-Tag noindex;
    auth_basic "Academy monitoring";
    auth_basic_user_file $HTPASSWD;
    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_buffering off;   # live log streaming
        proxy_read_timeout 3600s;
    }
}
CONF
    else
      echo '    location / { return 200 "monitoring: waiting for certificate"; }'
      echo '}'
    fi
  } > "$conf"
  ln -sf "$conf" "/etc/nginx/sites-enabled/academy-$label"
  if [ ! -f "$cert" ]; then
    nginx -t && systemctl reload nginx
    certbot certonly --webroot -w /var/www/certbot -d "$domain" --non-interactive --agree-tos --register-unsafely-without-email \
      || { echo "certbot failed for $domain (DNS not ready?); rerun later"; return 0; }
    site "$label" "$domain" "$port"
    return 0
  fi
  nginx -t && systemctl reload nginx
  echo "ok: https://$domain"
}

[ -z "${DOZZLE_DOMAIN:-}" ] || site dozzle "$DOZZLE_DOMAIN" 3070
[ -z "${KUMA_DOMAIN:-}" ] || site uptime-kuma "$KUMA_DOMAIN" 3071
[ -z "${BESZEL_DOMAIN:-}" ] || site beszel "$BESZEL_DOMAIN" 3072
