# Brevo Tracking Link

Self-hosted Web UI, HTTP API, and CLI for sending a Brevo transactional email and extracting the wrapped click-tracking links from the rendered message body.

Built as a lightweight, zero-dependency Node.js 22 container ready to deploy as a Docker Compose stack in **Dockhand**.

## Deploy in Dockhand

### Option 1: Internal Stack (copy & paste)

1. In Dockhand, go to **Stacks → + Create**.
2. Name the stack `brevo-tracking-link` and paste the contents of [`compose.yaml`](./compose.yaml).
3. In Dockhand's **Environment Variables** panel, add:

   | Variable | Required | Default | Description |
   | --- | --- | --- | --- |
   | `BREVO_API_KEY` | Yes | — | Brevo transactional API key |
   | `SENDER_EMAIL` | Yes | — | Verified sender address in Brevo |
   | `TEST_RECIPIENT` | Yes | — | Recipient email address for the test send |
   | `SENDER_NAME` | No | `Link Tester` | Sender display name |
   | `PORT` | No | `3000` | Host port mapped to the Web UI |

4. Deploy the stack and open `http://<your-host>:3000`.

### Option 2: Git Stack (auto-synced from GitHub)

1. In Dockhand, go to **Stacks → New Stack → Git**.
2. Point it at `https://github.com/horizontaxaz/brevo-tracking-link`, branch `main`, compose path `./compose.yaml`.
3. Add the environment variables above in Dockhand's stack environment settings and deploy.

> **GHCR visibility note:** The GitHub Actions workflow builds and pushes `ghcr.io/horizontaxaz/brevo-tracking-link:latest` (both `linux/amd64` and `linux/arm64`) on every push to `main`. If the GHCR package is private, either set its visibility to **Public** under GitHub → Packages → Package settings, or add your GitHub Container Registry credentials in Dockhand (**Settings → Registries**).

## HTTP API

- `GET /health` — Healthcheck endpoint (`200 OK`, reports whether required env vars are configured).
- `GET /api/status` — Safe config summary (never returns `BREVO_API_KEY`) and saved run history.
- `POST /api/track` — Sends the test email and returns extracted links as JSON (or live progress via `Accept: text/event-stream`):
  ```bash
  curl -X POST http://localhost:3000/api/track \
    -H "Content-Type: application/json" \
    -d '{"url":"https://example.com"}'
  ```
  Optional JSON fields: `subject`, `recipient`.
- `GET /api/links.txt` — Returns the latest extracted links (one per line). Append `?download=1` to download.
- `GET /api/history` / `DELETE /api/history` — Read or clear saved run history.

## CLI Usage

The original one-shot CLI still works locally or inside the running container:

```bash
# Inside the running Dockhand container
docker exec brevo-tracking-link node index.js https://example.com

# Or locally with a .env file
node --env-file=.env index.js https://example.com
```

## Persistence

Run history (`history.json`) and the latest extracted links (`links.txt`) are stored in `/app/data` (backed by the `brevo_tracking_data` volume in `compose.yaml`).
