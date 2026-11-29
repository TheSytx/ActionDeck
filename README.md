<div align="center">

<img src="docs/assets/logo.svg" alt="ActionDeck Logo" width="88" height="88" />

# ActionDeck

**Self-hosted, ultra-lightweight (~50–80 MB RAM) GitHub Actions control panel.**
Spin up in 30 seconds with a single Docker container — monitor pinned repositories, trigger dynamic `workflow_dispatch` pipelines, stream live execution logs, and inspect local SQLite analytics.

[![License](https://img.shields.io/badge/License-Apache--2.0-10b981?style=flat-square)](LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/TheSytx/ActionDeck?style=flat-square&color=10b981&label=Release)](https://github.com/TheSytx/ActionDeck/releases)
[![GHCR](https://img.shields.io/badge/GHCR-ghcr.io%2Fthesytx%2Factiondeck-18181b?style=flat-square&logo=docker&logoColor=05d7a0)](https://github.com/TheSytx/ActionDeck/pkgs/container/actiondeck)
[![Multi-Arch](https://img.shields.io/badge/Platforms-linux%2Famd64%20%7C%20linux%2Farm64-18181b?style=flat-square&labelColor=09090b&color=10b981)](https://github.com/TheSytx/ActionDeck/pkgs/container/actiondeck)

</div>

---

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="ActionDeck Dashboard" width="100%" />
</p>

---

## Why ActionDeck?

- **Single Container, ~50–80 MB RAM:** Express serves both `/api/*` and the compiled React SPA on a single port (`3000`) with zero CORS setup and zero external databases.
- **Rate-Limit Friendly Repository Pinning:** Browse personal and organization repositories, then pin only the repositories you want to track in SQLite.
- **Dynamic `workflow_dispatch` Forms:** Fetches `.github/workflows/*.yml` on demand and parses `on.workflow_dispatch.inputs` (`string`, `choice`, `boolean`, `environment`, `number`) alongside a live Branch / Tag selector.
- **Live SSE Feed & Monospace Log Viewer:** Real-time execution status via Server-Sent Events, one-click `Re-run all`, `Re-run failed`, `Cancel`, and a dark monospace log viewer with job/step filtering, search highlighting, line wrap, auto-scroll, and `.log` export.
- **Encrypted Credentials at Rest:** GitHub Personal Access Tokens and webhook secrets are encrypted inside SQLite using **AES-256-GCM** with an auto-generated persistent key.
- **Optional GitHub Webhooks:** HMAC-SHA256 (`X-Hub-Signature-256`) verified `/api/webhooks/github` endpoint for instant updates, with seamless fallback to smart background polling.
- **Built-In Release Version Check:** Cached GitHub release notifications right inside Settings and the sidebar — no auto-mutation, no `docker.sock` mount required.

---

## Screenshots

| Unified Workflows & Dynamic Triggering | Live Run Detail & Monospace Log Viewer |
| :---: | :---: |
| ![ActionDeck Workflows](docs/screenshots/workflows.png) | ![ActionDeck Run Detail Logs](docs/screenshots/run-detail-logs.png) |

<p align="center">
  <img src="docs/screenshots/analytics.png" alt="ActionDeck Local SQLite Analytics" width="100%" />
</p>

---

## 30-Second Quick Start

### Option A: Docker Compose (Recommended)

Create a `docker-compose.yml` file:

```yaml
services:
  actiondeck:
    image: ghcr.io/thesytx/actiondeck:latest
    container_name: actiondeck
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=production
      - PORT=3000
      - DATA_DIR=/app/data
      - COOKIE_SECURE=false
    volumes:
      - actiondeck_data:/app/data

volumes:
  actiondeck_data:
```

Start the container:

```bash
docker compose up -d
```

### Option B: Single-Line `docker run`

```bash
docker run -d \
  --name actiondeck \
  --restart unless-stopped \
  -p 3000:3000 \
  -v actiondeck_data:/app/data \
  ghcr.io/thesytx/actiondeck:latest
```

Then open **[http://localhost:3000](http://localhost:3000)**:

1. ActionDeck opens the `/setup` wizard automatically on first boot.
2. Create an administrator password and connect your GitHub Personal Access Token.
3. Pin the repositories you want to monitor and trigger workflows immediately.

> **Headless Bootstrap:** Pass `ADMIN_PASSWORD` and `GITHUB_TOKEN` as environment variables to skip the interactive `/setup` wizard.

---

## Required GitHub Token Permissions

Use a **Fine-Grained Personal Access Token** scoped to the repositories you want to manage:

| Permission | Access Level | Purpose |
| :--- | :--- | :--- |
| **Actions** | Read and write | List workflows and runs, fetch job logs, dispatch workflows, re-run, and cancel |
| **Contents** | Read-only | Read `.github/workflows/*.yml` files to parse `workflow_dispatch` inputs |
| **Metadata** | Read-only | List accessible repositories and default branches (selected automatically by GitHub) |

Classic PATs with the `repo` and `workflow` scopes are also supported.

---

## Optional GitHub Webhook Setup

ActionDeck works out of the box with smart background polling (fast cadence while runs are active, low cadence when idle). To enable instant webhook push updates:

1. In ActionDeck, go to **Manage → Webhooks** and click **Generate Secret**.
2. In your GitHub repository or organization **Settings → Webhooks → Add webhook**:
   - **Payload URL:** `https://your-actiondeck-domain/api/webhooks/github`
   - **Content type:** `application/json`
   - **Secret:** Paste the generated signing secret
   - **Which events:** Select individual events → check **Workflow runs** and **Workflow jobs**

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP port exposed by the container |
| `DATA_DIR` | `/app/data` | Persistent directory storing `app.db` and the auto-generated `.secret` key |
| `APP_SECRET` | *(auto-generated)* | Optional 32+ char secret used to derive the AES-256-GCM encryption key |
| `ADMIN_PASSWORD` | *(empty)* | Optional initial admin password (min 8 chars) for headless first-boot setup |
| `GITHUB_TOKEN` | *(empty)* | Optional initial GitHub PAT verified and encrypted on first boot |
| `GITHUB_WEBHOOK_SECRET` | *(empty)* | Optional HMAC-SHA256 webhook secret pre-seeded on startup |
| `COOKIE_SECURE` | `false` | Set to `true` when serving ActionDeck behind an HTTPS reverse proxy |
| `DISABLE_UPDATE_CHECK` | `false` | Set to `true` to disable outbound GitHub release version checks completely |
| `GITHUB_REPO` | `TheSytx/ActionDeck` | Repository checked for release updates (`owner/repo`) |

---

## Updating

ActionDeck never mounts `docker.sock` or modifies containers automatically. To upgrade to the latest release:

```bash
docker compose pull && docker compose up -d
```

Your SQLite database and encrypted credentials remain safely persisted in the `actiondeck_data` volume.

---

## Local Development

Requires **Node.js 22+**.

```bash
git clone https://github.com/TheSytx/ActionDeck.git
cd ActionDeck
npm install
cp .env.example .env
npm run build --workspace=shared
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api` to `http://127.0.0.1:3000`)
- Backend API server: `http://localhost:3000`

### Type-Check & Production Build

```bash
npm run type-check
npm run build
npm start
```

---

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Radix UI (shadcn/ui), Lucide Icons, TanStack Query, Recharts, cmdk
- **Backend:** Node.js 22, TypeScript, Express, `@octokit/rest`, `js-yaml`, `lru-cache`, Server-Sent Events (SSE)
- **Storage & Security:** SQLite (`better-sqlite3` WAL) + Drizzle ORM, `bcryptjs`, HMAC-signed HTTP-only sessions, AES-256-GCM token encryption, timing-safe HMAC-SHA256 webhook verification

---

## License

Licensed under the [Apache License 2.0](LICENSE).
