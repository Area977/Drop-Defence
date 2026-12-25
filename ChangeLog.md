# ChangeLog — Drop Defence

- **Online Play: Cloudflare Worker + Durable Object WebSocket Relay (`feat/online-play-relay`)** — *Date: 2026-12-26 | Time: 01:59:30 +08:00*
  Replaced PeerJS STUN-only WebRTC networking with a Cloudflare Worker + SQLite Durable Object WebSocket relay (`relay/worker.js`, `relay/wrangler.jsonc`, deployed at `https://drop-defence-relay.area977.workers.dev`). Rewrote PvP networking in `index.html` with single-transport WebSocket, ping/pong heartbeat RTT indicator, stuck-socket watchdog, `visibilitychange`/`online` auto-reconnect, 90s lobby host grace & 20s mid-match disconnect grace, fullwidth room-code normalization, `?room=XXXX` auto-join invite links with copy buttons, shared deterministic `matchSeed` for tetromino bags, rival soldiers/walls status, and incoming monster pulse/toast alerts. Fixed the infinite monster ping-pong bug (`!e.fromPvp`), removed PeerJS CDN script, added `package.json`, and added live end-to-end relay test suite (`tests/relay.test.mjs`). — *by Antigravity*

- **Multi-Agent Collaboration Notice & ChangeLog Setup** — *Date: 2026-12-26 | Time: 01:39:00 +08:00*
  Added `AGENTS.md` announcing multi-AI-agent collaboration and ChangeLog discipline, and initialized `ChangeLog.md` to track all future project updates. — *by Antigravity*

- **Drop Defence v2.6 Upgrade (`PR #2`)** — *Date: 2026-12-25 | Time: 17:17:38 +00:00*
  Upgraded `index.html` (from `drop_defence_roguelite.html`) to the Roguelite wall-building × soldier tower defense build with PixiJS v8 WebGL2 HD-2D rendering, auto-tiling castle walls, full structural support gravity, 3.5s block spawn delay, hard-drop dust, dual-mode soldier placement with circular cancel zone, and enhanced explosion/projectile VFX. — *recorded from Git history*

- **PvP Networking & Sync Hardening (`PR #1`)** — *Date: 2026-12-24 | Time: 08:54:55 +00:00*
  Hardened WebRTC PvP networking, lobby handshake, ICE diagnostics, `start_match` resends, forfeit/opponent-left handling, non-blocking PvP pause menu, and rematch sync in `index.html`. — *recorded from Git history*