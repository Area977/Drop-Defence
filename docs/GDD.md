# Drop Defence v3.0 — Game Design Document

**Version:** 1.2 (Outdoor Storybook Refinement) · **Updated:** 2026-12-26 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary

Players act as royal fortress architects defending a sunlit **Medieval Castle Keep** in a bright outdoor Low-Poly valley inspired by *Fat Princess Adventures*, *Emberward*, and *Thronefall*. Real trees and mossy boulders act as tactical battlefield obstacles (no bonus pedestals). Each round grants **3 uniquely colored random tetromino stone walls** (no mid-round refills; unused pieces burn on wave start; bottom card icons stay upright on rotate) within a prep countdown (**100 s solo / 60 s co-op**). Enemies march from **North war-gates (`row 0`) toward the South Castle gate** along danger-crimson **fiber-optic light ribbons**. Supports **solo** and **2-player shared-board co-op** (alternating block placement while the partner builds towers or saves gold). Legacy side-view `v2.7` is preserved at branch `legacy/v2.7` and tag `v2.7-legacy`.

| | |
|---|---|
| Genre and camera | Roguelite maze-building TD; **free 360° horizontal 2.5D orbit + adjustable 45°–55° pitch** (default `50°`, drag/wheel/slider/`W`/`S`) ⇄ **fixed North-up top-down view** (`V`) |
| Audience | Casual to core strategy, spatial puzzle, and roguelite TD players |
| Platforms and input | Desktop browser (drag-rotate/tilt, wheel pitch, `Q`/`E`, `W`/`S`, `V`, `R`, `T`, `Space`) and mobile touch (drag-rotate/tilt, tap-to-preview + Confirm button) |
| Session | 12 waves (M1 sample waves scaled up to 16–50 enemies with live `剩餘/總數` HUD counter), 1×/2× combat speed toggle (prep countdown stays real-time) |
| Engine | Three.js `0.187.0` WebGL (flat-shaded daytime Low-Poly + `RoomEnvironment` PMREM IBL + GLSL fiber-optic path shader) |
| Networking | Cloudflare Worker + SQLite Durable Object (`relay/worker.js`) — Host-authoritative co-op in M3 |
| References | *Fat Princess Adventures* (bright sunlit storybook valley, chunky Castle Keep, chibi silhouettes), *Emberward* (tetromino maze-building, multi-tile towers, runes), *Thronefall* (clean Low-Poly diorama) |

## Pillars

1. **One more bend beats one more level.** Every wall uses its own unique color, shows real path-length delta (`+N`), and casts a crisp cyan fiber-optic preview ribbon against danger-crimson enemy routes.
2. **Tactical freedom with reliable North-up clarity.** Players freely spin 360° horizontally and tilt pitch between `45°–55°` in 2.5D, or toggle locked **North-up Top-Down** (`V`) where enemy war-gates sit North and the Castle Keep sits South.
3. **Meaningful round pacing.** Strictly **3 random tetrominoes per round** (unused blocks burn on wave start) plus a **100 s solo / 60 s co-op** prep countdown prevent infinite stalling.
4. **Honest ground-truth visuals.** Trees and rocks are real obstacles, no mysterious pedestals, and tower attack circles project flat on the ground plane matching exact sim distance (`dx² + dz² ≤ range²`).

## Feature index

| Feature | Status | Scope | Summary | Docs |
|---|---|---|---|---|
| `core-sim-architecture` | implemented | M1 | Decoupled `src/core/`, `src/render/`, `src/ui/`, `src/audio/` ES Modules | — |
| `maze-building` | implemented | M1 | 14×14 solo / 16×18 coop North→South grid, real tree/rock obstacles, zero pedestals, 3-card limit, card burn, 100 s/60 s timer, unique tetromino colors | — |
| `threejs-diorama` | implemented | M1 | Sunny outdoor *Fat Princess Adventures* Low-Poly valley, Medieval Castle Keep, 360° yaw + `45°–55°` pitch ⇄ North-up top-down, crimson/cyan fiber paths, exact ground-projected tower range circle | — |
| `towers-and-runes` | designed | M2 | 5–6 tower types (incl. 2×2 mortar), Lv.1–3 upgrades, 70% refund, deck & 4 runes | — |
| `waves-and-economy` | designed | M2 | 12-wave HP curve (~1.16×), 5 enemy types + Boss, 3-pick-1 rewards | — |
| `coop-sync` | designed | M3 | Host-authoritative DO WebSocket co-op, alternating block turns, ghost previews, 60 s prep, `full_sync` reconnect | — |
| `polish-and-mobile` | idea | M4 | Dual-mode touch UX, VFX/audio polish, perf budget | — |
| `poison-bridge-tower` | idea | later | 1×3 cross-corridor poison bridge tower | — |
| `meta-progression` | idea | later | Persistent talent tree & biome map (`localStorage`) | — |
| `bomb-consumable` | idea | later | Consumable card to demolish existing stone walls | — |
| `flying-enemies` | idea | later | Flying units that bypass ground mazes | — |
| `legacy-pvp-mode` | cut | later | Replaced by co-op direction; preserved in `legacy/v2.7` / `v2.7-legacy` | — |

## Decisions

| ID | Date | Decision | Alternatives considered | Why | Affects |
|---|---|---|---|---|---|
| D-001 | 2026-12-26 | Three.js `0.187.0` 2.5D procedural Low-Poly diorama | PixiJS v8 pseudo-3D; full free-cam 3D + GLTF | Best depth without heavy external 3D asset downloads | `threejs-diorama` |
| D-002 | 2026-12-26 | Fixed angled ortho camera + 90° snap rotation (`Q`/`E`) → superseded by D-007 | Free 360° OrbitControls | Replaced by 360° horizontal orbit + North-up toggle | `threejs-diorama` |
| D-003 | 2026-12-26 | Host-authoritative co-op via existing Cloudflare DO relay | Lockstep; peer-to-peer WebRTC | Reuses battle-tested DO reconnect/grace logic | `coop-sync` |
| D-004 | 2026-12-26 | Co-op shared map with personal gold (60% bounty each) | Shared treasury; split halves | Collaborative mazing without kill-steal friction | `coop-sync`, `waves-and-economy` |
| D-005 | 2026-12-26 | Archive `v2.7` at `legacy/v2.7` & `v2.7-legacy` before refactor | Edit 6,204-line `index.html` in place | Safe rollback & clean comparison | M0 |
| D-006 | 2026-12-26 | Strictly 3 random blocks per prep round; unused burn on wave start; 100 s solo / 60 s co-op real-time timer; alternating co-op block turns | Refilling hand; untimed prep | Crisp round rhythm & co-op turn-taking | `maze-building`, `coop-sync` |
| D-007 | 2026-12-26 | Free 360° horizontal 2.5D orbit ⇄ locked North-up Top-Down (`V`); North spawns → South Castle (pitch range expanded to `45°–55°` in D-009) | 90° snap only; full 3D pitch orbit | Full inspection + zero-confusion North-up planning | `threejs-diorama`, `maze-building` |
| D-008 | 2026-12-26 | Dark dusk floating island + bonus pedestals → superseded by D-009 | — | Playtest feedback requested bright outdoor storybook style, Castle core, and removing pedestals | `threejs-diorama` |
| D-009 | 2026-12-26 | *Fat Princess Adventures* sunny outdoor valley, Medieval Castle Keep core, danger-crimson enemy fiber paths, real tree/rock obstacles, zero pedestals, unique colors per tetromino, static bottom card icons on rotate, increased waves (16–50) with `剩餘/總數` HUD, adjustable `45°–55°` pitch (default `50°`), and exact ground-projected circular tower attack range | Keep dark dusk island and raised pedestals | Resolves all 8 M1.2 playtest clarity & comfort findings | `threejs-diorama`, `maze-building`, `waves-and-economy` |

## Change log

- **1.2 (2026-12-26):** Applied 8 M1.2 playtest refinements (D-009; D-008 superseded).
- **1.1 (2026-12-26):** Applied initial M1 playtest revisions (D-006, D-007, D-008; D-002 superseded).
- **1.0 (2026-12-26):** Owner approved GDD (D-001–D-005); completed M0 backup and M1 2.5D greybox.
