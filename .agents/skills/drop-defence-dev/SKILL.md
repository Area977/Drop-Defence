---
name: drop-defence-dev
description: Development, local preview, and end-to-end relay testing workflow for Drop Defence (static HD-2D game client + Cloudflare Worker Durable Object PvP relay).
---
# Drop Defence Development Workflow

## Architecture

- **Game client**: `index.html` (PixiJS v8 WebGL2 + Canvas 2D fallback) plus HD-2D visual modules in `scripts/hd2d-sprites.js`, `scripts/hd2d-backdrop.js`, and `scripts/hd2d-shader.js`.
- **PvP WebSocket relay**: `relay/worker.js` + `relay/wrangler.jsonc` (Cloudflare Worker with SQLite-backed `DropDefenceRoom` Durable Object, deployed at `https://drop-defence-relay.area977.workers.dev`).
- **Tests**: `tests/relay.test.mjs` verifies inline `<script>` syntax in `index.html`, PeerJS removal, and full PvP room lifecycle (health, pairing, fullwidth room codes, ping/pong, monster filtering, forfeit, rematch, lobby/mid-match reconnect).

## Local Dev Servers

When `.agents/environment.json` terminals are running (or started manually):

1. **Game static server** (port `8080`):
   ```bash
   python3 -m http.server 8080 --bind 127.0.0.1
   ```
   Open `http://127.0.0.1:8080/index.html` (or append `?relay=ws://127.0.0.1:8787/ws` to point PvP at the local relay).
2. **Local Cloudflare Worker relay** (port `8787`):
   ```bash
   WRANGLER_SEND_METRICS=false wrangler dev --config relay/wrangler.jsonc --ip 127.0.0.1 --port 8787 --inspector-port 0
   ```
   Health check: `curl -sf http://127.0.0.1:8787/health`.

## Verification Commands

- **Syntax checks** (worker + HD-2D modules):
  ```bash
  npm run check && for f in scripts/*.js; do node --check "$f"; done
  ```
- **End-to-end relay tests against local Wrangler dev server**:
  ```bash
  RELAY_HTTP=http://127.0.0.1:8787 RELAY_WS=ws://127.0.0.1:8787/ws npm test
  ```
- **End-to-end relay tests against production relay**:
  ```bash
  npm test
  ```

## Collaboration Policy

Per `AGENTS.md`, check open PRs before editing and update `ChangeLog.md` with every change.
