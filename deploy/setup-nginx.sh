#!/usr/bin/env bash
# Idempotent: installs the nginx vhost for the academy stack on the shared host
# nginx and (once DNS resolves) issues Let's Encrypt certs via the existing webroot.
# Never touches the other sites' configs; the new config only goes live if `nginx -t` passes.
set -euo pipefail

WEB=app.islamleadersacademy.com
# Previous platform host. Keeps serving the app until $WEB has a certificate, then 308-redirects to it
# (custom academy domains have their own vhosts, so they are unaffected). Set LEGACY_WEB= to drop it.
LEGACY_WEB=nozom.darnozom.com
CONF=/etc/nginx/sites-available/darnozom-academy
LINK=/etc/nginx/sites-enabled/darnozom-academy
CLIENT_PORT=3065   # 127.0.0.1 -> client container
SERVER_PORT=5065   # 127.0.0.1 -> server container
CERT=/etc/letsencrypt/live/$WEB/fullchain.pem
LEGACY_CERT=/etc/letsencrypt/live/$LEGACY_WEB/fullchain.pem

http_block() {
cat <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $WEB;

    location /.well-known/acme-challenge/ { root /var/www/certbot; }
CONF
}

proxy_block() {  # $1 = port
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

legacy_block() {  # only when the legacy host still has a certificate
  [ -n "$LEGACY_WEB" ] && [ -f "$LEGACY_CERT" ] || return 0
  cat <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $LEGACY_WEB;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $LEGACY_WEB;
    ssl_certificate     /etc/letsencrypt/live/$LEGACY_WEB/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$LEGACY_WEB/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;
CONF
  if [ -f "$CERT" ]; then
    # New host is live: redirect (308 keeps the method) everything except ACME challenges.
    cat <<CONF
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 308 https://$WEB\$request_uri; }
}

CONF
  else
    # New host has no certificate yet (DNS not ready): keep serving the app from the old host.
    cat <<CONF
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
  fi
}

write_conf() {
  if [ -f "$CERT" ]; then
    {
      cat <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $WEB;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $WEB;
    ssl_certificate     /etc/letsencrypt/live/$WEB/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$WEB/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;
    # One hostname serves both apps. Only the NestJS routes the public needs are proxied to the
    # server: Socket.io, auth (login proxy, Google OAuth + callback), the AI chat proxy and the
    # Paymob webhook. Every other server route (wallets, transactions, ...) stays unreachable from
    # outside; anything else is the Next.js client.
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
      legacy_block
    } > "$CONF.new"
  else
    { http_block; echo '    location / { return 503; }'; echo '}'; echo; legacy_block; } > "$CONF.new"
  fi
}

apply() {
  write_conf
  [ -f "$CONF" ] && cp "$CONF" "$CONF.bak" || true
  mv "$CONF.new" "$CONF"
  ln -sf "$CONF" "$LINK"
  if nginx -t 2>/dev/null; then
    systemctl reload nginx
  else
    echo "::error::nginx -t failed with the academy config; rolling it back"
    [ -f "$CONF.bak" ] && mv "$CONF.bak" "$CONF" || rm -f "$LINK" "$CONF"
    nginx -t
    exit 1
  fi
}

mkdir -p /var/www/certbot
apply

if [ ! -f "$CERT" ]; then
  # Soft-fail: containers are already deployed; fix DNS and re-run the workflow.
  if certbot certonly --webroot -w /var/www/certbot -d "$WEB" \
       --non-interactive --agree-tos --register-unsafely-without-email; then
    apply
  else
    echo "::warning::certbot failed (is the A record for $WEB pointing at this server?). Re-run the deploy once DNS resolves."
  fi
fi

# Custom academy domains: certbot + vhost per verified domain. Run now, then every 2 minutes so a
# freshly verified domain gets its certificate without waiting for the next deploy.
install -m 755 "$(dirname "$0")/sync-custom-domains.sh" /usr/local/bin/darnozom-sync-custom-domains
echo '*/2 * * * * root /usr/local/bin/darnozom-sync-custom-domains >> /var/log/darnozom-custom-domains.log 2>&1' \
  > /etc/cron.d/darnozom-custom-domains
/usr/local/bin/darnozom-sync-custom-domains || echo "::warning::custom-domain sync failed; cron will retry"
