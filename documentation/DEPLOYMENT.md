# Deployment

RigVerse is **one container**: FastAPI serves the API (`/api/...`) and the built React app. A database (PostgreSQL, or
SQLite for small trials) and HTTPS in front are all it needs.

> **The camera needs HTTPS** (or `http://localhost`). Browsers refuse camera access on plain `http://` to any other address.
> A patient on another computer or a phone therefore needs the HTTPS setup below.

## 1. Docker Compose (PostgreSQL + app, optional HTTPS)

```bash
cp .env.example .env
```

Edit `.env` and set the three required values:

| Variable | Meaning |
|---|---|
| `POSTGRES_PASSWORD` | password of the bundled database (use letters and digits) |
| `SECRET_KEY` | signs login cookies. `openssl rand -base64 48` |
| `THERAPIST_INVITE_CODE` | physiotherapists must enter this to register. Share only with clinic staff |

Then:

```bash
docker compose up -d --build                      # app on http://127.0.0.1:8000 (this machine only)
docker compose --profile https up -d --build      # adds Caddy on ports 80/443 with automatic certificates
```

For the `https` profile set `DOMAIN=your.domain` in `.env` and point the DNS record at the server first
(ports 80 and 443 must be reachable for Let's Encrypt). With the default `DOMAIN=localhost` Caddy issues a local
certificate, so the browser shows a one-time warning: fine for testing on the same machine.

Check it: `curl http://127.0.0.1:8000/api/health` returns `{"status":"ok","database":true,...}`.

Data lives in the Docker volumes `dbdata` (PostgreSQL) and `appdata` (`/data`: the generated `secret.key` if you did not set
`SECRET_KEY`). **Back up `dbdata`** (for example `docker compose exec db pg_dump -U animated animated > backup.sql`).

> **Not tested here:** the Docker image build and `docker-compose.yml` could not be run in the environment where this project
> was built (no Docker daemon). The same application code was tested against a real PostgreSQL 16 server and with the
> production frontend build, but please run the compose file once on your machine and report any problem.

## 2. Without Docker

```bash
cd frontend && npm ci && npm run build            # creates frontend/dist  (a prebuilt copy ships in the zip)
cd ../backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
export PYTHONPATH=..                              # so that the backend can import ../ai_engine
export DATABASE_URL=postgresql://user:password@localhost:5432/animated   # or leave unset for SQLite in ./data
export SECRET_KEY=$(openssl rand -base64 48)
export THERAPIST_INVITE_CODE=choose-a-code
uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers
```

Put a TLS reverse proxy (Caddy, nginx, a cloud load balancer) in front. Minimal Caddy: `your.domain { reverse_proxy 127.0.0.1:8000 }`.
Run **one** uvicorn worker (login rate limiting is in memory, see LIMITATIONS).

Example systemd unit:

```ini
[Service]
User=animated
WorkingDirectory=/opt/animated/backend
EnvironmentFile=/etc/animated.env
Environment=PYTHONPATH=/opt/animated
ExecStart=/opt/animated/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers
Restart=on-failure
```

## 3. Database notes

* PostgreSQL databases **must use UTF-8 encoding** (the app stores Urdu text). The official `postgres` image does. On a self-managed
  server, check `SHOW server_encoding;` and create the database with `ENCODING 'UTF8'`. (A `SQL_ASCII` database makes the driver return
  bytes and the app fails to start.)
* Tables are created automatically on first start. `database/schema.sql` is the same schema as plain SQL if you prefer to create
  it yourself; it loads cleanly into PostgreSQL 16.
* **New columns are added at start-up** by `backend/app/upgrade.py`; old rows are kept and stay empty in the new column. There is no
  tool for other table changes: migrate those by hand (or adopt Alembic). Make a backup before you update.

## 4. The pose model

The browser needs MediaPipe's pose model file. The build tries to download `pose_landmarker_lite.task` into
`frontend/public/models/`. If that fails (offline build, blocked network) the build still succeeds and patients' browsers download
the model from `storage.googleapis.com` the first time (the Content-Security-Policy allows exactly that host).

To be fully self-hosted, download the file yourself (see `frontend/public/models/README.md`), put it in `frontend/public/models/`
and rebuild. The WebAssembly runtime is always bundled (copied from `node_modules` at build time).

## 5. Before real users arrive: checklist

- [ ] `SEED_DEMO=false` (default). If you ever ran with it on, delete the demo accounts.
- [ ] `SECRET_KEY` set, `THERAPIST_INVITE_CODE` set to something private.
- [ ] HTTPS in place; `COOKIE_SECURE=auto` makes login cookies `Secure` over HTTPS.
- [ ] `ENABLE_DOCS=false` (default in compose) so `/api/docs` is not public.
- [ ] Database backups scheduled and a restore tested.
- [ ] A qualified physiotherapist has reviewed every exercise template, limit and correction message you will use, and a native
      Urdu speaker has reviewed the Urdu text.
- [ ] You have read [SAFETY_AND_PRIVACY.md](SAFETY_AND_PRIVACY.md) and checked it against the privacy law that applies to you
      (this project is not legal advice or a compliance certification).
- [ ] Patients are told that their video stays on their device, what is stored (see below) and who sees it.

## 6. Settings reference

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | SQLite in `./data` | `postgresql://...` for PostgreSQL |
| `SECRET_KEY` | generated into `DATA_DIR/secret.key` | set it explicitly in production |
| `THERAPIST_INVITE_CODE` | none (therapist sign-up disabled) | |
| `SEED_DEMO` | `false` | demo accounts, password `demo12345` |
| `COOKIE_SECURE` | `auto` | `true`/`false` to force |
| `ENABLE_DOCS` | `true` outside compose | Swagger UI at `/api/docs` |
| `CORS_ORIGINS` | empty | same-origin only; set only if the frontend is hosted elsewhere |
| `ACCESS_TOKEN_MINUTES` | 480 | login lifetime |
| `LOGIN_ATTEMPTS_PER_MINUTE` | 10 | per IP + email |
| `CSP_ENABLED` | `true` | Content-Security-Policy header |
