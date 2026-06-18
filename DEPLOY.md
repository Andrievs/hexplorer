# Deploying Hexplorer

Two documented paths. **Option A** (self-hosted on TrueNAS via Cloudflare
Tunnel) is the chosen one. **Option B** (cloud VM + Caddy) is kept as a
fallback.

In both cases the app is a containerizable Node server (adapter-node) talking
to Postgres, reachable at `https://hexplorer.auseklis.dev`.

---

## Option A — TrueNAS SCALE + Cloudflare Tunnel

Runs the whole stack (app + Postgres + tunnel) as Docker Compose on your NAS.
Cloudflare Tunnel exposes it with **no router ports opened and no public IP** —
`cloudflared` dials *out* to Cloudflare, which routes the hostname back down
the tunnel. Cloudflare also provides the HTTPS, so no Caddy here.

Files: [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml),
[deploy/stack.env.example](deploy/stack.env.example).

### 1. Create the tunnel (Cloudflare Zero Trust dashboard)
1. https://one.dash.cloudflare.com → **Networks → Tunnels → Create a tunnel** →
   type **Cloudflared** → name it (e.g. `homelab`) → Save.
2. On the install screen, **copy the token** — the long string after `--token`.
   That's your `TUNNEL_TOKEN`.
3. Open the tunnel's **Public Hostnames** tab → **Add a public hostname**:
   - Subdomain `hexplorer`, Domain `auseklis.dev`
   - Service **Type: HTTP**, **URL: `app:3001`** (the compose service + port)
   - Save. Cloudflare creates the DNS entry automatically.

(There's no grey/orange choice with a tunnel — it routes through Cloudflare by
design. The app's 25s SSE heartbeat keeps live presence/pings alive under
Cloudflare's idle timeout.)

### 2. Put the stack on the NAS

**Prerequisite:** the Apps service must be initialised (TrueNAS → **Apps** →
pick a storage pool when first prompted). That turns on Docker.

1. **Make the datasets.** TrueNAS → **Datasets** → select your pool →
   **Add Dataset** named `apps` (a parent for all your hosted projects), then
   select `apps` → **Add Dataset** named `hexplorer`. Path:
   `/mnt/<pool>/apps/hexplorer`. (One dataset per project keeps snapshots and
   backups independent.)
2. **Get the project files into it.** Either:
   - **SMB (no command line):** Shares → **Windows (SMB) Shares** → Add →
     point at the `apps` dataset. From Windows, open `\\<truenas>\apps\hexplorer`,
     and copy the whole project there (clone/download the repo on your PC first).
   - **or git in the Shell:** `cd /mnt/<pool>/apps/hexplorer && git clone <YOUR_REPO_URL> .`
3. **Create the `.env`** next to `docker-compose.yml` (edit over SMB, or in the
   Shell):
   ```sh
   cd /mnt/<pool>/apps/hexplorer
   cp deploy/stack.env.example .env
   # then edit .env: set a strong POSTGRES_PASSWORD and paste your TUNNEL_TOKEN
   ```

### 3. Deploy

**Recommended: build on your PC, ship the image** (no source/build on the NAS).
On your PC (Docker Desktop), in the project folder:
```sh
docker build -t hexplorer:latest .   # add --platform linux/amd64 if your PC is ARM
docker save -o hexplorer.tar hexplorer:latest
```
Copy just `hexplorer.tar`, `docker-compose.yml`, and your `.env` into the NAS
folder. Then TrueNAS → **System Settings → Shell**:
```sh
cd /mnt/<pool>/apps/hexplorer
docker load -i hexplorer.tar      # import the prebuilt image
docker compose up -d              # uses the loaded image (no build)
docker compose ps                 # all three services running/healthy
docker compose logs -f app        # migrations apply, then "Listening on ..."
docker compose logs -f cloudflared# should show a registered connection
```
To update later: rebuild + `docker save` on your PC, copy the tar over,
`docker load -i hexplorer.tar`, then `docker compose up -d`.

> The image carries **code only** — runtime config does not travel in it. If
> you changed `docker-compose.yml` or any env var, also copy the updated
> `docker-compose.yml` over and update the NAS `.env` before `up -d`,
> otherwise the new settings won't take effect.

**Alternative: build on the NAS** (needs the full source copied over):
`docker compose up -d --build`.

If a command says *permission denied*, prefix it with `sudo`.

Postgres starts first, the app waits for it (healthcheck), applies migrations
on startup, and `cloudflared` dials out to Cloudflare.

> Prefer the TrueNAS Apps UI / no on-NAS build? Build the image in CI and push
> to GHCR, change `build: .` to `image: ghcr.io/<you>/hexplorer:latest` in the
> compose file, and install it as a Custom App. Updates become `docker compose pull`.

### 4. First run
- Visit `https://hexplorer.auseklis.dev/register`. Empty DB → this first
  account becomes the **admin**; after that, registration is invite-only.

### Updating
```sh
git pull && docker compose up -d --build
```

### Backups
Postgres data lives in the `pgdata` volume. Nightly dump, e.g. a cron job:
```sh
docker exec hexplorer-db-1 pg_dump -U hexmap hexmap | gzip > hexmap-$(date +%F).sql.gz
```

---

## Option B — Cloud VM + Caddy (fallback)

Single Ubuntu VM (Lightsail/EC2) running the app behind Caddy, Postgres on the
same box. Caddy handles HTTPS. Files: [deploy/Caddyfile](deploy/Caddyfile),
[deploy/hexplorer.service](deploy/hexplorer.service).

### 1. VM + DNS
- Lightsail **Ubuntu**, **1 GB**, with a **static IP**; open ports **80**/**443**.
- Cloudflare **A records, DNS only (grey cloud)**: `hexplorer` and `@` → the IP.
  (Grey cloud here because, unlike a tunnel, we want traffic to hit the origin
  directly so Caddy can issue certs and SSE isn't proxied.)

### 2. Install Node, Caddy, Postgres
```sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git postgresql
# Caddy:
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
```

### 3. Database
```sh
sudo -u postgres psql -c "CREATE ROLE hexmap LOGIN PASSWORD 'STRONG_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE hexmap OWNER hexmap;"
```

### 4. App
```sh
sudo useradd --system --create-home --home-dir /opt/hexplorer hexplorer
sudo -u hexplorer git clone <YOUR_REPO_URL> /opt/hexplorer
cd /opt/hexplorer
sudo -u hexplorer tee .env.production >/dev/null <<'EOF'
DATABASE_URL=postgresql://hexmap:STRONG_PASSWORD@localhost:5432/hexmap
EOF
sudo chmod 600 .env.production
sudo -u hexplorer bash -c 'cd /opt/hexplorer && npm ci && set -a && . ./.env.production && npm run db:migrate && npm run build'
```

### 5. Service + Caddy
```sh
sudo cp deploy/hexplorer.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now hexplorer
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo mkdir -p /var/www/landing && echo '<h1>auseklis.dev</h1>' | sudo tee /var/www/landing/index.html
sudo systemctl reload caddy
```

### Updating
```sh
cd /opt/hexplorer && sudo -u hexplorer git pull && sudo -u hexplorer npm ci
sudo -u hexplorer bash -c 'set -a; . ./.env.production; npm run db:migrate'
sudo -u hexplorer npm run build && sudo systemctl restart hexplorer
```
