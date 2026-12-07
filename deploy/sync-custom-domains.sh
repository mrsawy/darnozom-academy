#!/usr/bin/env bash
# Issues Let's Encrypt certs + nginx vhosts for every VERIFIED academy custom domain.
# Runs from cron (installed by setup-nginx.sh) and on every deploy. Idempotent, and only
# touches /etc/nginx/sites-*/darnozom-custom-* files; other sites' configs are never edited.
# A domain whose cert can't be issued (DNS not propagated yet, etc.) is skipped and retried.
set -uo pipefail

API=${API:-http://127.0.0.1:5065/internal/domains/verified}
CLIENT_PORT=3065
SERVER_PORT=5065
PREFIX=darnozom-custom-
LOCK=/var/lock/darnozom-custom-domains.lock

exec 9>"$LOCK"; flock -n 9 || exit 0

domains=$(curl -fsS --max-time 10 "$API" | python3 -c 'import sys,json; print("\n".join(json.load(sys.stdin)["domains"]))') || {
  echo "could not fetch verified domains from $API"; exit 1; }

proxy_block() {
cat <<CONF
        proxy_pass http://127.0.0.1:$1;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        client_max_body_size 50m;
CONF
}

write_vhost() {  # $1 = domain, $2 = "tls" | "http"
  local d=$1 conf=/etc/nginx/sites-available/${PREFIX}$1
  if [ "$2" = tls ]; then
    cat > "$conf.new" <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $d;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $d;
    ssl_certificate     /etc/letsencrypt/live/$d/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$d/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;

    location ~ ^/(socket\.io|auth|ai)(/|\$) {
$(proxy_block $SERVER_PORT)
    }

    location ^~ /payment/webhook/ {
$(proxy_block $SERVER_PORT)
    }

    location / {
$(proxy_block $CLIENT_PORT)
    }
}
CONF
  else
    cat > "$conf.new" <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $d;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 503; }
}
CONF
  fi
  if [ -f "$conf" ] && cmp -s "$conf" "$conf.new"; then rm -f "$conf.new"; return 1; fi
  [ -f "$conf" ] && cp "$conf" "$conf.bak"
  mv "$conf.new" "$conf"
  ln -sf "$conf" "/etc/nginx/sites-enabled/${PREFIX}$d"
  return 0
}

reload_nginx() {  # rolls back the given domain's vhost if the config is invalid
  if nginx -t 2>/dev/null; then systemctl reload nginx; return 0; fi
  echo "nginx -t failed after changing $1; rolling back"
  local conf=/etc/nginx/sites-available/${PREFIX}$1
  if [ -f "$conf.bak" ]; then mv "$conf.bak" "$conf"; else rm -f "$conf" "/etc/nginx/sites-enabled/${PREFIX}$1"; fi
  return 1
}

mkdir -p /var/www/certbot

for d in $domains; do
  [[ "$d" =~ ^[a-z0-9.-]+$ ]] || { echo "skipping suspicious hostname: $d"; continue; }
  cert=/etc/letsencrypt/live/$d/fullchain.pem
  if [ ! -f "$cert" ]; then
    write_vhost "$d" http && { reload_nginx "$d" || continue; }
    if ! certbot certonly --webroot -w /var/www/certbot -d "$d" \
         --non-interactive --agree-tos --register-unsafely-without-email; then
      echo "certbot failed for $d (DNS not pointing here yet?) - will retry"
      continue
    fi
  fi
  write_vhost "$d" tls && reload_nginx "$d"
done

# Drop vhosts for domains that are no longer verified (certs are left for certbot to expire).
for f in /etc/nginx/sites-available/${PREFIX}*; do
  [ -e "$f" ] || continue
  d=${f##*/${PREFIX}}; d=${d%.bak}
  if ! grep -qx "$d" <<<"$domains"; then
    rm -f "/etc/nginx/sites-enabled/${PREFIX}$d" "$f" "$f.bak"; changed=1
  fi
done
[ "${changed:-}" = 1 ] && nginx -t 2>/dev/null && systemctl reload nginx
exit 0
