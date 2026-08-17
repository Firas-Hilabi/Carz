# Deploying to CloudPanel

One Node process serves the API and the built React app on a single port, with
CloudPanel's nginx in front. Replace `carz.example.com` and `carz-site` with your
domain and site user.

## 1. Create the site

**Sites → Add Site → Create a Node.js Site.** Node 20 or newer. Note the **App
Port** — it must match `PORT` below. CloudPanel writes the nginx vhost that
proxies the domain to `127.0.0.1:<App Port>`.

## 2. Create the database

**Databases → Add Database.** Note the name, user and password. Use `utf8mb4` /
`utf8mb4_unicode_ci`.

Leave it empty — the app creates its tables on first boot.

Doing it in phpMyAdmin works too: create the database, then add a user with all
privileges on it. `REFERENCES` is required, as the schema has foreign keys.

If your user cannot create tables, import the schema once as an admin. Note that
`schema.sql` separates statements with `-- @@`, not semicolons, so convert it
first:

```bash
sed 's/^-- @@$/;/' server/src/db/schema.sql > schema-import.sql
printf ';\n' >> schema-import.sql
```

## 3. Deploy the code

```bash
cd /home/carz-site/htdocs/carz.example.com
git clone <your-repo-url> .

npm ci
npm run build
npm prune --omit=dev
```

## 4. Keys and `.env`

```bash
npm run keygen --workspace @carz/server
```

Create `.env` **at the repository root**, not inside `server/`:

```ini
NODE_ENV=production
PORT=3000

MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=<from step 2>
MYSQL_PASSWORD=<from step 2>
MYSQL_DATABASE=<from step 2>

GOV_API_BASE_URL=http://127.0.0.1:3000/mock-gov

CRYPTO_PRIVATE_KEY_PKCS8=<from keygen>
DATA_ENCRYPTION_KEY=<from keygen>
DATA_INDEX_HMAC_KEY=<from keygen>

ENABLE_API_DOCS=true
```

```bash
chmod 600 .env
```

## 5. Keep it running

`npm start` is what loads `.env`, so run that rather than `node` directly.

```bash
npm install -g pm2
cd /home/carz-site/htdocs/carz.example.com
pm2 start npm --name carz -- start
pm2 save && pm2 startup
```

Or systemd — `/etc/systemd/system/carz.service`:

```ini
[Unit]
Description=Carz lease application
After=network.target mysql.service

[Service]
Type=simple
User=carz-site
WorkingDirectory=/home/carz-site/htdocs/carz.example.com
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

## 6. HTTPS and check

Enable Let's Encrypt under **SSL/TLS**, then:

```bash
curl -s http://127.0.0.1:3000/api/health
# {"status":"ok","db":"up",...}
```

`db: up` means the schema was created and the catalogue seeded. If it is `down`,
the site still loads and shows the service-unavailable notice — that is by
design. Check `.env` and the logs (`pm2 logs carz` or `journalctl -u carz -f`).

---

## Gotchas

- **`.env` lives at the repo root and only `npm start` reads it.** The start
  script is `node --env-file-if-exists=../.env dist/index.js`, run from
  `server/`. Running `node server/dist/index.js` ignores it entirely.
- **Production refuses to start without the three keys.** Ephemeral keys would
  orphan every previously encrypted National ID on restart.
- **Back up `DATA_ENCRYPTION_KEY` off the server.** Losing it makes stored IDs
  permanently unreadable. Never reuse the keys in `docker-compose.yml` — they are
  committed and therefore public.
- **`GOV_API_BASE_URL` must match `PORT`.** A mismatch makes every application
  return `needs_review` with both providers unavailable.
- **`/mock-gov` ships in production** so the demo works. `_control` has no
  authentication; drop these routes for anything real.
- **No authentication.** Anyone with an application UUID can read it.

## Redeploying

```bash
git pull
npm ci && npm run build && npm prune --omit=dev
pm2 restart carz
```

Schema changes apply on boot. `.env` is gitignored and survives.
