---
name: drop-defence-dev
description: Development, local preview, testing, and asset/relay workflow for Drop Defence v3.0 (Three.js 0.187 Low-Poly maze-building roguelite TD + Cloudflare Worker Durable Object relay).
---

# Drop Defence v3.0 Development Workflow

## Architecture (`3.0.0-m1.3+`)

Zero-bundler static ES Modules served directly by a local HTTP server and GitHub Pages (`https://area977.github.io/Drop-Defence/`):

- **Entry**: `index.html` (Three.js `0.187.0` CDN importmap + HUD DOM) → `src/main.js`
- **Pure simulation (`src/core/`)** — *zero DOM / Three.js imports, Node-testable*:
  - `src/core/constants.js` — grid dimensions (`14×14` solo / `16×18` co-op), cell types (`CELL.OBSTACLE`, walls, castle), 7 uniquely colored tetrominoes, wave definitions, economy constants
  - `src/core/pathfinding.js` — BFS/flow-field pathing from North war-gates (`row 0`) to South Castle Keep, path-length delta (`+N`), anti-blocking validation
  - `src/core/sim.js` — prep countdown (`100s` solo / `60s` co-op), 3-piece hand & burn, tower placement/targeting, enemy movement & wave counts (`getWaveEnemyCounts`)
- **3D Rendering (`src/render/`)**:
  - `src/render/diorama.js` — Three.js WebGLRenderer, `RoomEnvironment` PMREM IBL, 360° horizontal orbit + `45°–55°` pitch ⇄ North-up top-down (`V`), raycasting & ground-projected tower range circle
  - `src/render/environment.js` — sunlit outdoor storybook Low-Poly valley, hills, turquoise brook, siege roads, drifting clouds
  - `src/render/meshes.js` — Medieval Castle Keep (`createCastleCoreMesh`), uniquely colored tetromino stone walls, trees/rocks, towers, enemies
  - `src/render/pathRibbon.js` — GLSL fiber-optic path ribbons (danger-crimson enemy routes, cyan placement preview)
- **UI & Audio**: `src/ui/hud.js` (HUD, upright bottom hand SVG icons, pitch slider, wave `剩餘/總數` counter) & `src/audio/sfx.js` (Web Audio procedural SFX)
- **Networking Relay (`relay/`)**: `relay/worker.js` + `relay/wrangler.jsonc` — Cloudflare Worker + SQLite Durable Object (`DropDefenceRoom`, deployed at `https://drop-defence-relay.area977.workers.dev`), targeted for M3 host-authoritative 2-player co-op
- **Design Doc**: `docs/GDD.md` (features, decisions `D-001`–`D-009`, milestones M1–M4)
- **Legacy v2.7**: Archived on branch `legacy/v2.7` / tag `v2.7-legacy` (`scripts/hd2d-*.js` are legacy files, unused by v3.0)

## Local Dev Servers

1. **Game static server** (port `8080`, required for ES Modules):
   - macOS / Linux (or `.agents/environment.json` cloud terminal):
     ```bash
     python3 -m http.server 8080 --bind 127.0.0.1
     ```
   - Windows PowerShell (zero-Python Node fallback if `python3` is unavailable):
     ```powershell
     npx -y http-server . -a 127.0.0.1 -p 8080 -c-1
     ```
   Open `http://127.0.0.1:8080/` (append `?relay=ws://127.0.0.1:8787/ws` when testing against a local relay).

2. **Local Cloudflare Worker relay** (port `8787`, optional for M3 networking):
   ```bash
   WRANGLER_SEND_METRICS=false wrangler dev --config relay/wrangler.jsonc --ip 127.0.0.1 --port 8787 --inspector-port 0
   ```
   Health check: `curl -sf http://127.0.0.1:8787/health`.

## Verification Commands

- **Syntax check** (all `src/**/*.js` modules + `relay/worker.js`):
  ```bash
  npm run check
  ```
- **Core simulation & pathfinding tests** (fast, offline, run on every code change):
  ```bash
  npm run test:core
  ```
- **Relay integration tests** (run when modifying `relay/` or co-op networking):
  ```bash
  # Against production relay:
  npm run test:relay

  # Against local Wrangler dev server:
  RELAY_HTTP=http://127.0.0.1:8787 RELAY_WS=ws://127.0.0.1:8787/ws npm run test:relay
  ```
- **Full suite**:
  ```bash
  npm test
  ```

## Collaboration & Asset Guidelines

- Per `AGENTS.md` and `.agents/rules/drop-defence.md`:
  - Check `git status`, open PRs, `docs/GDD.md`, and `ChangeLog.md` before starting work.
  - Work on feature branches and open Pull Requests (never push directly to `main`, which auto-deploys GitHub Pages).
  - Update `ChangeLog.md` on every change, and update `docs/GDD.md` when design decisions or milestone statuses change.
  - When authoring 3D Low-Poly assets locally with Blender/Affinity MCPs on the home workstation, save exported `.glb`/texture assets under `assets/` and commit via PR so cloud Remote Agent sessions receive them automatically.
