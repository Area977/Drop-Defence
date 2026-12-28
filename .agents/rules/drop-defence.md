---
trigger: always_on
description: Dedicated project rules and session-onboarding guidelines for Drop Defence v3.0 (Three.js 0.187 Low-Poly maze-building roguelite TD + Cloudflare Durable Object relay).
---

# Drop Defence v3.0 — Project Rules

## 1. Self-Onboarding on Every New Conversation (No Manual Handoff Needed)
When starting a fresh conversation in this project, establish exact context from the repository before proposing or editing code:
1. Check current Git branch/status (`git status -sb`, `git log -n 5 --oneline`) and open GitHub PRs if working with remote changes.
2. Read [`docs/GDD.md`](../../docs/GDD.md) (authoritative design decisions `D-001`–`D-009` and milestone roadmap M1–M4).
3. Read the top entries of [`ChangeLog.md`](../../ChangeLog.md) to see the latest completed milestone and any pending playtest items.
4. Load `.agents/skills/drop-defence-dev/SKILL.md` for local server, relay, and verification commands.

## 2. Active v3.0 Architecture & Boundaries
- **Engine**: Plain ES Modules + **Three.js `0.187.0`** via CDN importmap in `index.html` (zero build step; must run cleanly on GitHub Pages and `http://127.0.0.1:8080`).
- **Keep `src/core/` pure**: `src/core/constants.js`, `src/core/pathfinding.js`, and `src/core/sim.js` MUST stay free of `window`, `document`, and `three` imports so `npm run test:core` runs deterministically in Node.
- **Mobile-First Priority (D-013)**: Drop Defence is primarily a mobile game; mobile GPU performance, memory hygiene (zero per-frame/per-particle material leaks, adaptive DPR/shadows, capped particles), touch ergonomics, and cellular/app-switch network resilience always take priority over PC.
- **Visual Direction (D-009)**: Bright sunlit outdoor storybook Low-Poly valley (*Fat Princess Adventures* / *Emberward* / *Thronefall* feel), 2×2 Medieval Castle Keep, real tree/rock obstacles (`CELL.OBSTACLE`), zero bonus pedestals, danger-crimson enemy fiber-optic paths, cyan build previews, 360° horizontal orbit + `45°–55°` pitch ⇄ North-up top-down (`V`), and exact ground-projected circular attack range.
- **Legacy Files**: `v2.7` side-view HD-2D is archived on `legacy/v2.7` / `v2.7-legacy`. Do not wire `scripts/hd2d-*.js` into `v3.0`.
- **Milestones**:
  - **M1 (implemented, `3.0.0-m1.3`)**: Core decoupled sim, 3-block prep loop, 100 s/60 s timer, outdoor Low-Poly diorama & Castle Keep.
  - **M2 (next)**: Towers & runes (5–6 tower types incl. 2×2 mortar, Lv.1–3 upgrades, 70% refund), 12-wave economy & 5 enemy types + Boss, 3-pick-1 rewards.
  - **M3**: Host-authoritative 2-player shared-board co-op on `relay/worker.js` (Cloudflare Durable Object `DropDefenceRoom`).
  - **M4**: Mobile touch UX polish, VFX/audio polish, performance budget.

## 3. Local Desktop Tools vs Cloud Remote Environment
- **Local Home PC** (`D:\agy-projects\Games\Drop-Defence`): May use local MCP tools (**Blender**, **Affinity**, **Godot**) to author Low-Poly `.glb` models, textures, or UI icons. Export production assets under `assets/`, verify scale/orientation/polycount against Three.js `0.187.0`, and commit them to GitHub so cloud Remote Agents immediately share the same assets.
- **Cloud Remote Agent**: Runs in an isolated Linux VM via `.agents/environment.json`; cannot reach local desktop apps. Focus on code, tests, relay work, and browser verification.

## 4. Verification, Git & ChangeLog Discipline
- Never push directly to `main` without explicit user confirmation (`main` auto-deploys GitHub Pages). Always work on a descriptive feature branch and open a Pull Request.
- Before opening a PR, run:
  - `npm run check` (syntax checks for `relay/worker.js` and all `src/**/*.js`)
  - `npm run test:core` (deterministic core simulation & pathfinding unit tests)
  - `npm run test:relay` whenever `relay/` or co-op networking is modified
- **Always update `ChangeLog.md`** (top entry, with date/time `+08:00` and agent/author name) on every change, and update `docs/GDD.md` whenever design decisions or feature statuses change.
