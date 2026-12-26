# Drop Defence v3.0 — Game Design Document

**Version:** 1.1 (Playtest Refinement) · **Updated:** 2026-12-26 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary

Players act as fortress architects defending the southern **Ember Core** on a floating Low-Poly highland island (inspired by *Emberward* and *Thronefall*). Each round grants **3 random tetromino stone walls** (no mid-round refills; unused pieces burn when starting the wave) within a prep countdown (**100 s solo / 60 s co-op**). Enemies march from **North obsidian portals (`row 0`) toward the South core** along glowing **fiber-optic light ribbons**. Supports **solo** and **2-player shared-board co-op** (alternating block placement while the partner builds towers or saves gold). Legacy side-view `v2.7` is preserved at branch `legacy/v2.7` and tag `v2.7-legacy`.

| | |
|---|---|
| Genre and camera | Roguelite maze-building TD; **free 360° horizontal 2.5D orbit** (locked 40° pitch) ⇄ **fixed North-up top-down view** (`V`) |
| Audience | Casual to core strategy, spatial puzzle, and roguelite TD players |
| Platforms and input | Desktop browser (drag-to-rotate, mouse click, `Q`/`E`, `V`, `R`, `T`, `Space`) and mobile touch (drag-rotate, tap-to-preview + Confirm button) |
| Session | 12 waves (~15–22 min), 1×/2× combat speed toggle (prep countdown stays real-time) |
| Engine | Three.js `0.187.0` WebGL (flat-shaded Low-Poly + `RoomEnvironment` PMREM IBL + GLSL fiber-optic path shader) |
| Networking | Cloudflare Worker + SQLite Durable Object (`relay/worker.js`) — Host-authoritative co-op in M3 |
| References | *Emberward* (tetromino maze-building, multi-tile towers, runes), *Thronefall* (refined Low-Poly diorama, clean golden-dusk silhouettes), *Drop Defence v2.7* (SFX, DO relay) |

## Pillars

1. **One more bend beats one more level.** Every wall shows real path-length delta (`+N`) and a live emerald fiber-optic preview ribbon; no static dominant tower wins everything.
2. **Tactical freedom with reliable North-up clarity.** Players freely spin 360° horizontally in 2.5D to admire the diorama and inspect angles, or toggle instant locked **North-up Top-Down** (`V`) where spawns are always North and the Ember Core is always South.
3. **Meaningful round pacing.** Strictly **3 random tetrominoes per round** (unused blocks burn on wave start) plus a **100 s solo / 60 s co-op** prep countdown prevent infinite stalling and reward decisive building.
4. **Pure simulation first.** `src/core/` is fully decoupled from Three.js so solo, co-op Host/Guest, and Node tests share one deterministic rule engine.

## Core loop

```
Prep (100 s solo / 60 s co-op; draw 3 random blocks → place 0–3 walls + build/upgrade towers → start wave; unused blocks burn)
  ↓
Combat (enemies march North → South along fiber-optic BFS flow-field → towers auto-target 'first' → earn gold)
  ↓
Wave Clear (redraw 3 fresh random blocks + reset prep timer; M2 adds 3-pick-1 roguelite reward) → Next Wave / Boss
  ↓
Wave 12 Victory / Core HP 0 Defeat → Results → Play Again
```

- **Co-op prep rhythm:** Two players alternate placing blocks on the shared board (`coopBlockTurnIndex`). While one player places a block, the partner may build/upgrade towers or pass/save gold; prep countdown is shortened to **60 s**.

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| `core-sim-architecture` | implemented | M1 | Decoupled `src/core/`, `src/render/`, `src/ui/`, `src/audio/` ES Modules | — |
| `maze-building` | implemented | M1 | 14×14 solo / 16×18 coop North→South grid, 3-card round limit, card burn, 100 s/60 s prep timer, BFS anti-blocking | — |
| `threejs-diorama` | implemented | M1 | Refined 2.5D Low-Poly floating island (Emberward × Thronefall), free 360° orbit ⇄ North-up top-down, fiber-optic path shader | — |
| `towers-and-runes` | designed | M2 | 5–6 tower types (incl. 2×2 mortar), Lv.1–3 upgrades, 70% refund, deck & 4 runes | — |
| `waves-and-economy` | designed | M2 | 12-wave HP curve (~1.16×), 5 enemy types + Boss, 3-pick-1 rewards | — |
| `coop-sync` | designed | M3 | Host-authoritative DO WebSocket co-op, alternating block turns, ghost previews, 60 s prep, `full_sync` reconnect | — |
| `polish-and-mobile` | idea | M4 | Dual-mode touch UX, wave lighting biomes, VFX/audio polish, perf budget | — |
| `poison-bridge-tower` | idea | later | 1×3 cross-corridor poison bridge tower | — |
| `meta-progression` | idea | later | Persistent talent tree & biome map (`localStorage`) | — |
| `bomb-consumable` | idea | later | Consumable card to demolish existing stone walls | — |
| `flying-enemies` | idea | later | Flying units that bypass ground mazes | — |
| `legacy-pvp-mode` | cut | later | Replaced by co-op direction; preserved in `legacy/v2.7` / `v2.7-legacy` | — |

## Milestones

1. **M0 — Backup & skeleton (done):** Tag `v2.7-legacy`, branch `legacy/v2.7`, create `src/` ES modules and Three.js `0.187.0` import map.
2. **M1 — 2.5D greybox core loop (done):** Initial 2.5D voxel greybox, BFS anti-blocking, arrow towers, 5 sample waves (`PR #7`).
3. **M1.2 — Playtest refinement (done):** North→South orientation, 3-block round limit + unused card burn + redraw, 100 s/60 s real-time prep timer, free 360° 2.5D yaw orbit ⇄ locked North-up top-down camera, GLSL fiber-optic light path ribbons, sculpted Low-Poly floating island (Emberward × Thronefall style).
4. **M2 — Solo roguelite TD loop:** 5+ tower types (incl. 2×2 mortar), upgrades, 3-card deck + 4 runes, 12-wave curve verified with `td_curve_check.py`, 3-pick-1 rewards.
5. **M3 — 2-player co-op shared board:** Extend `relay/worker.js` for `coop` rooms, Host-authoritative sync, alternating block placement turns, partner ghost previews, 16×18 dual-portal map, 60 s prep timer, 60% bounty split, `full_sync` reconnect.
6. **M4 — Polish, mobile UX & release:** Lighting biomes, particles/shake, audio polish, mobile touch ergonomics, GitHub Pages verification.

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-26 | Three.js `0.187.0` 2.5D procedural Low-Poly diorama | PixiJS v8 pseudo-3D; full free-cam 3D + GLTF | Best Emberward/Thronefall depth without heavy external 3D asset downloads | `threejs-diorama` |
| D-002 | 2026-12-26 | Fixed angled ortho camera + 90° snap rotation (`Q`/`E`) → superseded by D-007 | Free 360° OrbitControls | Replaced after M1 playtest requested smooth 360° horizontal orbit + North-up top-down toggle | `threejs-diorama`, `polish-and-mobile` |
| D-003 | 2026-12-26 | Host-authoritative co-op via existing Cloudflare DO relay | Lockstep; peer-to-peer WebRTC | Reuses battle-tested DO reconnect/grace logic and avoids float drift | `coop-sync` |
| D-004 | 2026-12-26 | Co-op shared map with personal gold (60% bounty each) | Shared treasury; split halves | Keeps collaborative maze-building without kill-steal friction | `coop-sync`, `waves-and-economy` |
| D-005 | 2026-12-26 | Archive `v2.7` at `legacy/v2.7` & `v2.7-legacy` before refactor | Edit 6,204-line `index.html` in place | Safe rollback & clean comparison | M0 |
| D-006 | 2026-12-26 | Strictly 3 random blocks per prep round; unused burn on wave start; 100 s solo / 60 s co-op real-time timer; alternating co-op block turns | Refilling hand; untimed prep | Playtest feedback: creates crisp round rhythm and strategic co-op turn-taking | `maze-building`, `coop-sync` |
| D-007 | 2026-12-26 | Free 360° horizontal 2.5D orbit (locked 40° pitch) ⇄ locked North-up Top-Down (`V`); North spawns (`row 0`) → South core | 90° snap only; full 3D pitch orbit | Preserves readable 2.5D tabletop angle while giving full inspection and zero-confusion North-up planning | `threejs-diorama`, `maze-building` |
| D-008 | 2026-12-26 | Emberward × Thronefall refined flat-shaded Low-Poly floating island + GLSL fiber-optic light path ribbons | Flat box tiles + static tube lines | Clearer spatial readability, warm golden-dusk mood, slow legible light pulses showing monster travel direction | `threejs-diorama` |

## Change log

- **1.1 (2026-12-26):** Applied M1 playtest revisions (D-006, D-007, D-008; D-002 superseded by D-007).
- **1.0 (2026-12-26):** Owner approved GDD (D-001–D-005); completed M0 backup and M1 2.5D greybox.
