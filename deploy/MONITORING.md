# Monitoring the academy server

Same three tools as the tomato project, optional and off by default:

| Tool | Shows | Port (127.0.0.1) |
| --- | --- | --- |
| Dozzle | live logs of every container (server, client, NATS, Redis), searchable | 3070 |
| Uptime Kuma | up/down checks of the site and API, alerts | 3071 |
| Beszel | CPU, memory, disk and per-container usage over time | 3072 |

## Turn on

1. Add `A` records for the domains you want, then put in `.env.production`:
   `MONITOR_USER`, `MONITOR_PASSWORD`, `DOZZLE_DOMAIN`, `KUMA_DOMAIN`, `BESZEL_DOMAIN`.
2. `docker compose -f docker-compose.prod.yml --profile monitoring up -d`
3. `sudo bash deploy/setup-monitoring.sh` (nginx vhosts, HTTPS, one shared login for all three).
4. Beszel: open it, create the admin account, "Add system" (host `host.docker.internal` or the server IP, port 45876),
   copy the public key into `BESZEL_AGENT_KEY` in `.env.production`, rerun step 2.
5. Uptime Kuma: add monitors for `https://app.islamleadersacademy.com` and the API's socket path.

Nothing here runs unless the `monitoring` profile is started, so normal deploys are unchanged.
