# Drop Defence v3.0 — Game Design Document

**Version:** 1.4 (M3 Host-Authoritative Co-op & Mobile Cross-Play) · **Updated:** 2026-12-29 · [Features](#feature-index) · [Decisions](#decisions) · [Change log](#change-log)

## Summary

Players act as royal fortress architects defending a sunlit **Medieval Castle Keep** in a bright outdoor Low-Poly valley inspired by *Fat Princess Adventures*, *Emberward*, and *Thronefall*. Real trees and mossy boulders act as tactical battlefield obstacles (no bonus pedestals). Each round grants **3 uniquely colored random tetromino stone walls** (no mid-round refills; unused pieces burn on wave start; bottom card icons stay upright on rotate) within a prep countdown (**100 s solo / 60 s co-op**). Enemies march from **North war-gates (`row 0`) toward the South Castle gate** along danger-crimson **fiber-optic light ribbons**. Supports **solo** and **2-player shared-board co-op** (alternating block placement while the partner builds towers or saves gold). Legacy side-view `v2.7` is preserved at branch `legacy/v2.7` and tag `v2.7-legacy`.

| | |
|---|---|
| Genre and camera | Roguelite maze-building TD; **free 360° horizontal 2.5D orbit + adjustable 45°–55° pitch** (default North `0°` / **`55°` pitch**, smooth `1.35s` mechanical reset after defense ends) ⇄ **fixed North-up top-down view** (`V`) |
| Audience | Casual to core strategy, spatial puzzle, and roguelite TD players |
| Platforms and input | **Mobile-First** (primary target: mobile touch browsers — GPU performance, memory hygiene, touch ergonomics & cellular reconnect take priority over PC); also supports desktop browsers (drag-rotate/tilt, wheel pitch, `Q`/`E`, `W`/`S`, `V`, `R`, `T`, `Space`) |
| Session | 12 waves (`24–80+` spawns per wave, `1.19×` HP growth + per-wave speed & armor scaling, Wave 6 Elite Mini-Boss, Wave 12 Final Boss, next-wave preview), 1×/2× combat speed toggle (prep countdown stays real-time, paused during 3-pick-1 rewards), early-call gold bonus |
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
| `towers-and-runes` | implemented | M2 | 5 towers (`arrow`, `frost`, `flame`, `arcane`, 2×2 `mortar`), all unlocked Wave 1, Lv.1–3 upgrades, 70% sell refund, targeting toggle, per-tower 1-slot 4-rune system (`ember`, `sunder`, `chain`, `bounty`) | — |
| `waves-and-economy` | implemented | M2 | 12-wave curve (`24–80+` spawns, `1.19×` HP + speed/armor scaling, strict curve-checked), 5 regular enemies + `slimelet` split + Wave 6 Elite Mini-Boss + Wave 12 Final Boss, next-wave preview, Boss HP bar, early-call bonus, 3-pick-1 reward after every wave | — |
| `coop-sync` | implemented | M3 | Host-authoritative DO WebSocket co-op (`coop-v3`), desktop+mobile cross-play, `?room=XXXX` invites, alternating block turns, live drag ghosts, owner-colored tower rings, dual-player rewards, 60%/75% bounty/clear shares | — |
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
| D-010 | 2026-12-28 | M2 approved design (1A–6A): 5 towers incl. `flame` AoE burn & 2×2 `mortar` (all unlocked from Wave 1), per-tower 1-slot rune system (`ember`, `sunder`, `chain`, `bounty`, freely socket/swap & auto-returned on sell), 3-pick-1 reward modal after **every** cleared wave (Waves 1–11, pausing prep timer), 12 waves with `slime` (splits into 2 `slimelet`s), `healer` (halved by burn), Wave 6 `boss_elite` & Wave 12 `boss` (`1.16×` HP growth verified with `td_curve_check.py --strict`), CTA label renamed `"開波"` → `"下一波"`, pure Three.js procedural Low-Poly meshes, tabbed pop-up trays (`石牆`/`防禦塔`) with vector icon + name below (`I形`/`方形`/`T形`/`S形`/`Z形`/`L形`), live-rotating wall tray SVG previews, drag-and-drop placement with Cancel Drop Zone (towers dropped on empty ground cancel silently), and large brief center-screen Toast | Banner buff tower, global relics, gated tower unlocks, every-2-wave rewards, Blender GLBs in M2, sticky click-to-place | Strong tactical depth & counter-play while staying zero-bundler and effortless on both desktop and mobile | `towers-and-runes`, `waves-and-economy`, `threejs-diorama` |
| D-011 | 2026-12-28 | Start Screen (`單人遊戲` / `合作` / `離開遊戲` with `是/否` exit confirm), default North `0°` / `55°` pitch with `1.35s` mechanical reset after defense ends, live-rotating wall tray previews, `J` display label unified as `L形`, and strict phase separation (**walls and new towers can only be placed during `prep`; `combat` only allows upgrading already-built towers with gold**) | Enter game directly at 50° angled yaw without title screen; allow building new towers during combat | Clearer spatial orientation before planning each maze, immediate rotation feedback in tray, proper game entry/exit flow, and preserves tactical meaning of Prep vs Combat | `threejs-diorama`, `maze-building`, `towers-and-runes` |
| D-012 | 2026-12-29 | M3 Host-authoritative 2-player shared-board online co-op (`3.0.0-m3.0`) on Cloudflare Durable Object relay (`coop-v3` protocol, `MAX_MESSAGE_BYTES=32768`, backward-compatible with `pvp-v1`): `?room=XXXX` auto-join invite links, numeric mobile keyboard (`inputmode="numeric"`), `100dvh` responsive layout, `sessionStorage` reconnect on app switch, alternating wall placement turns (`coopBlockTurnIndex`) while both players concurrently build/manage own towers, cyan (`#38bdf8` P1) / pink (`#f472b6` P2) owner rings + read-only teammate Inspector, live teammate drag ghosts (`80ms` throttled), `60%` kill bounty share & `75%` clear bonus share, independent rune inventories/rewards/modifiers (waits until both pick), Guest Ready toggle / Host Start Wave, and Host-only `coop_sync`/`coop_match_end` spoofing guards | Lockstep P2P; shared treasury; single-player-picks reward | Reuses battle-tested DO relay for reliable desktop + mobile cross-play without kill-steal friction or desync | `coop-sync`, `waves-and-economy` |
| D-013 | 2026-12-29 | **Mobile-First performance & cellular connection hardening**: `Drop Defence` prioritizes mobile GPU performance, memory hygiene, and cellular/app-switch resilience over PC. Adaptive pixelRatio (`1.25` mobile / `1.5` desktop) & shadow map (`1024` mobile / `2048` desktop), shared cached projectile/HP-bar/particle materials (zero per-spawn GPU material leaks), capped burst particles (`28` mobile / `80` desktop), smooth 60 fps Guest entity interpolation (`lerp` + shortest-angle heading), slimmed `coop_sync` enemy payloads (rehydrated from `ENEMIES[type]`), `bufferedAmount` backpressure guard on non-full syncs, foreground `ping` liveness probe (`3.5s` half-open socket force-close on `visibilitychange`/`pageshow`/`online`), Guest `request_sync` on resume, `relay/worker.js` `MATCH_GRACE_MS = 45_000` & `MAX_MESSAGE_BYTES = 65536`, and `execCommand('copy')` fallback for mobile browsers | Uncapped PC-tuned shadows/particles; verbose snapshot payloads; 20s grace | Two-phone real-world testing over Wi-Fi/5G demands smooth frame pacing, zero memory growth over 12 waves, and instant recovery from app switches | `coop-sync`, `threejs-diorama`, `polish-and-mobile` |

## Change log

- **1.4 (2026-12-29):** Implemented M3 (`3.0.0-m3.0`) — Host-authoritative 2-player shared-board online co-op on Cloudflare DO WebSocket relay (`coop-v3`), desktop + mobile cross-play lobby & `?room=XXXX` invite auto-join, alternating wall turns, live teammate drag ghosts, cyan/pink owner tower rings, dual-player 3-pick-1 rewards, 60%/75% bounty/clear bonus shares, `exportCoopSnapshot`/`applyCoopSnapshot` sync, stacked `.hud-top-stack` mobile HUD layout fix, and **Mobile-First GPU/memory/cellular hardening** (`D-012`, `D-013`).
- **1.3 (2026-12-28):** Implemented M2 (`3.0.0-m2.0`) — 5 towers incl. 2×2 mortar, Lv.1–3 upgrades, 70% sell refund, per-tower 1-slot 4-rune system, 12 waves with splitter/healer/Wave 6 Elite/Wave 12 Boss, 3-pick-1 rewards after every wave, `"下一波"` CTA wording, procedural Low-Poly meshes, tabbed drag-and-drop trays, Start Screen, mechanical North `55°` reset, and Prep-only tower placement lock (D-010, D-011).
- **1.2 (2026-12-26):** Applied 8 M1.2 playtest refinements (D-009; D-008 superseded).
- **1.1 (2026-12-26):** Applied initial M1 playtest revisions (D-006, D-007, D-008; D-002 superseded).
- **1.0 (2026-12-26):** Owner approved GDD (D-001–D-005); completed M0 backup and M1 2.5D greybox.
