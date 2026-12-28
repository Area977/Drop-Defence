# AGENTS.md — 多 AI Agent 協作通知 / Multi-Agent Collaboration Notice

> **重要通知 / IMPORTANT NOTICE**
>
> 本專案（**Drop Defence**）並非由單一 AI Agent 負責研發。
> This project (**Drop Defence**) is **not** developed by a single AI Agent. Multiple AI Agents (across local desktop and cloud Remote Agent environments) collaborate on this repository alongside the project owner (`Area977`).

## 協作說明 / Participating Agents

- **Antigravity**（本機家用主機與雲端 Remote Project）與其他參與研發的 AI Agents（例如 Cursor Agent、Codex、Claude 等）共同維護本專案。
- **開工前必查**：在開始任何開發前，請先檢查 `main` 分支最新狀態、Open Pull Requests、[`docs/GDD.md`](./docs/GDD.md) 與 [`ChangeLog.md`](./ChangeLog.md)，避免重複作業或意外覆蓋他人改動。
- Before starting work, always inspect `main`, open PRs, [`docs/GDD.md`](./docs/GDD.md), and [`ChangeLog.md`](./ChangeLog.md) to avoid conflicting or duplicated changes.

## 變更紀錄規範 / ChangeLog Policy

- **每次改動後都必須更新 [`ChangeLog.md`](./ChangeLog.md)**，記錄日期、時間、改動摘要與修改者（Agent／作者）：
  ```markdown
  - **<變更標題>** — *Date: YYYY-MM-DD | Time: HH:MM:SS ±HH:MM*
    <簡明摘要，說明變更內容與影響範圍> — *by <Agent / Author>*
  ```
- 若涉及玩法規則、鏡頭、數值或架構決策變更，請同步更新 [`docs/GDD.md`](./docs/GDD.md)。

## 目前專案備註 / Current Project Notes (v3.0)

- **現行架構（v3.0）**：模組化 ES Modules（無需 bundler，直接由靜態伺服器與 GitHub Pages 載入），以 **Three.js `0.187.0`**（CDN importmap）呈現戶外童話風 Low-Poly 2.5D 迷宮築城 Roguelite 塔防：
  - `src/core/`：純邏輯模擬（`constants.js`、`pathfinding.js`、`sim.js`），**不可引入 DOM 或 Three.js**，確保 `npm run test:core` 可於 Node 直接執行。
  - `src/render/`：Three.js 場景、地形、城堡、模型與光纖路徑（`diorama.js`、`environment.js`、`meshes.js`、`pathRibbon.js`）。
  - `src/ui/` 與 `src/audio/`：HUD（`hud.js`）、Web Audio 音效（`sfx.js`），入口為 `index.html` + `src/main.js`。
- **連線後端**：Cloudflare Worker + SQLite Durable Object WebSocket 中繼（`relay/worker.js`、`relay/wrangler.jsonc`，線上位址 `https://drop-defence-relay.area977.workers.dev`），供 M3 Host-authoritative 雙人 Co-op 使用。
- **歷史封存**：舊版側視 HD-2D 像素風 `v2.7` 已封存於分支 `legacy/v2.7` 與 tag `v2.7-legacy`；根目錄下的 `scripts/hd2d-*.js` 為 v2.7 遺留模組，非 v3.0 執行路徑。
- **發布與分支規則**：推送至 `main` 會自動觸發 GitHub Pages 部署（`https://area977.github.io/Drop-Defence/`）；所有改動請透過獨立分支與 Pull Request 協作。
- **跨環境分工**：
  - 家用主機本機 Project（如 `D:\agy-projects\Games\Drop-Defence`）：可直接搭配本機 **Blender / Affinity / Godot MCP** 製作資產，輸出後透過 PR 同步至 GitHub。
  - 雲端 Remote Project（`.agents/environment.json`）：適合純程式開發、自動化測試與外出跨裝置推進。
