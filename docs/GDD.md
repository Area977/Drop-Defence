# Drop Defence v3.0 — Game Design Document

**Version:** 1.0 (Approved) · **Updated:** 2026-12-26 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary

Players act as fortress architects defending the **Ember Core** in a 2.5D tabletop diorama. Before and during waves, players place tetromino stone walls to twist and lengthen enemy paths from obsidian portals to the core, then mount towers onto wall tops and bonus pedestals. Supports **solo** and **2-player shared-board co-op**, with a 12-wave roguelite run structure (bosses at Wave 6 and 12). Legacy side-view `v2.7` is preserved at branch `legacy/v2.7` and tag `v2.7-legacy`.

| | |
|---|---|
| Genre and camera | Roguelite maze-building tower defense; fixed angled 2.5D orthographic camera with 90° snap rotation (`Q`/`E`) |
| Audience | Casual to core strategy, spatial puzzle, and roguelite TD players |
| Platforms and input | Desktop browser (mouse + keyboard) and mobile touch (tap-to-preview + Confirm button) |
| Session | 12 waves (~15–22 min), 1×/2× speed toggle |
| Engine | Three.js `0.187.0` WebGL (ES Modules + CDN import map, GitHub Pages static deploy) |
| Networking | Cloudflare Worker + SQLite Durable Object (`relay/worker.js`) — upgrading to Host-authoritative co-op in M3 |
| References | *Emberward* (tetromino maze-building, multi-tile towers, runes), *Drop Defence v2.7* (fortress tone, SFX, DO relay) |

## Pillars

1. **One more bend beats one more level.** Every wall shows real path-length delta (`+N`) and a live preview ribbon; no static dominant tower wins everything.
2. **Tabletop diorama, zero camera friction.** Fixed elevated angle + 90° snaps keep silhouettes, shadows, and wall tops readable on desktop and mobile; no free 360° orbit occlusion.
3. **Co-op means shared space, clear intent.** Both players shape one maze with visible partner ghost previews and independent gold (60% kill bounty each) to prevent resource fights.
4. **Pure simulation first.** `src/core/` is fully decoupled from Three.js so solo, co-op Host/Guest, and Node tests share one deterministic rule engine.

## Core loop

```
Prep (draw tetromino hand → preview path delta → place walls → mount/upgrade towers → Ready)
  ↓
Combat (enemies follow BFS flow-field → towers auto-target 'first' → earn gold)
  ↓
Wave Reward (3-pick-1: block card / rune / tower unlock / relic) → Next Wave / Boss
  ↓
Wave 12 Victory / Core HP 0 Defeat → Results → Play Again
```

- **Seconds:** rotate/place tetrominoes, watch live emerald path preview, mount towers on wall tops/bonus pedestals.
- **Minutes:** wave combat (1×/2×), wave-clear bonus, reward draft, next-wave preview.
- **Session:** 12-wave run with Wave 6 mini-boss and Wave 12 final boss; meta progression deferred to `later`.

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| `core-sim-architecture` | implemented | M1 | Decoupled `src/core/`, `src/render/`, `src/ui/`, `src/audio/` ES Modules | — |
| `maze-building` | implemented | M1 | 16×12 solo / 20×14 coop grid, tetromino rotation, BFS flow-field & anti-blocking | — |
| `threejs-diorama` | implemented | M1 | Three.js `0.187.0` 2.5D orthographic tabletop, `PCFShadowMap`, 90° snap camera | — |
| `towers-and-runes` | designed | M2 | 5–6 tower types (incl. 2×2 mortar), Lv.1–3 upgrades, 70% refund, deck & 4 runes | — |
| `waves-and-economy` | designed | M2 | 12-wave HP curve (~1.16×), 5 enemy types + Boss, 3-pick-1 rewards | — |
| `coop-sync` | designed | M3 | Host-authoritative DO WebSocket co-op, ghost previews, `full_sync` reconnect | — |
| `polish-and-mobile` | idea | M4 | Dual-mode touch UX, wave lighting biomes, VFX/audio polish, perf budget | — |
| `poison-bridge-tower` | idea | later | 1×3 cross-corridor poison bridge tower | — |
| `meta-progression` | idea | later | Persistent talent tree & biome map (`localStorage`) | — |
| `bomb-consumable` | idea | later | Consumable card to demolish existing stone walls | — |
| `flying-enemies` | idea | later | Flying units that bypass ground mazes | — |
| `legacy-pvp-mode` | cut | later | Replaced by co-op direction; preserved in `legacy/v2.7` / `v2.7-legacy` | — |

## Milestones

1. **M0 — Backup & skeleton (done):** Tag `v2.7-legacy`, branch `legacy/v2.7`, create `src/` ES modules and Three.js `0.187.0` import map.
2. **M1 — 2.5D greybox core loop (done):** Playable 16×12 solo diorama, 7 tetrominoes, BFS anti-blocking & live preview path, arrow tower on walls/bonus pedestals, 5 sample waves, passing `tests/core.test.mjs`, `tests/relay.test.mjs`, and Playwright WebGL smoke/visual check (zero console errors).
3. **M2 — Solo roguelite TD loop:** 5+ tower types (incl. 2×2 mortar), upgrades, 3-card deck + 4 runes, 12-wave curve verified with `td_curve_check.py`, 3-pick-1 rewards.
4. **M3 — 2-player co-op shared board:** Extend `relay/worker.js` for `coop` rooms, Host-authoritative sync, partner ghost previews, 20×14 dual-portal map, 60% bounty split, `full_sync` reconnect, extended `tests/relay.test.mjs`.
5. **M4 — Polish, mobile UX & release:** Lighting biomes, particles/shake, audio polish, mobile touch ergonomics, GitHub Pages verification.

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-26 | Three.js `0.187.0` 2.5D procedural voxel diorama | PixiJS v8 pseudo-3D; full free-cam 3D + GLTF | Best Emberward-like depth without heavy external 3D asset downloads | `threejs-diorama` |
| D-002 | 2026-12-26 | Fixed angled ortho camera + 90° snap rotation (`Q`/`E`) | Free 360° OrbitControls | Prevents maze occlusion and mobile mis-taps | `threejs-diorama`, `polish-and-mobile` |
| D-003 | 2026-12-26 | Host-authoritative co-op via existing Cloudflare DO relay | Lockstep; peer-to-peer WebRTC | Reuses battle-tested DO reconnect/grace logic and avoids float drift | `coop-sync` |
| D-004 | 2026-12-26 | Co-op shared 20×14 map with personal gold (60% bounty each) | Shared treasury; split halves | Keeps collaborative maze-building without kill-steal friction | `coop-sync`, `waves-and-economy` |
| D-005 | 2026-12-26 | Archive `v2.7` at `legacy/v2.7` & `v2.7-legacy` before refactor | Edit 6,204-line `index.html` in place | Safe rollback & clean comparison | M0 |

## Change log

- **1.0 (2026-12-26):** Owner approved GDD (all recommended defaults D-001–D-005); started M0 backup and M1 2.5D greybox.
