# AGENTS.md — 多 AI Agent 協作通知 / Multi-Agent Collaboration Notice

> **重要通知 / IMPORTANT NOTICE**
>
> 本專案（**Drop Defence**）並非由單一 AI Agent 負責研發。
> This project (**Drop Defence**) is **not** developed by a single AI Agent. Multiple AI Agents collaborate on this repository alongside the project owner (`Area977`).

## 協作說明 / Participating Agents

- **Antigravity** 已加入成為本專案的遊戲製作助手，將協助進行功能開發、架構整理、除錯、效能最佳化與測試驗證。
- 其他參與本專案研發的 AI Agents（例如 Cursor Agent、Codex、Claude 等）在開始任何工作前，請先確認 `main` 分支的最新狀態與未合併的 Pull Requests，避免互相覆蓋或產生重複修改。
- **Antigravity** is assisting the owner as a game development assistant (feature work, refactoring, debugging, performance, and testing). Other AI Agents working in this repo should check the latest `main` branch and open PRs before making changes to avoid conflicts or overwritten work.

## 變更紀錄規範 / ChangeLog Policy

- **每次改動後都必須更新 `ChangeLog.md`**：任何程式碼、玩法、美術、連線或設定的更動，請一併更新根目錄的 `ChangeLog.md`（若尚未建立，請於改動時一併建立）。
- 建議格式：
  ```markdown
  - **<變更標題>** — *Date: YYYY-MM-DD | Time: HH:MM:SS ±HH:MM*
    <簡明摘要，說明變更內容與影響範圍> — *by <Agent / Author>*
  ```
- **Every change must update `ChangeLog.md`** in the repository root (create it on the first change if absent), recording date, time, concise summary, and which agent/author made the change.

## 目前專案備註 / Current Project Notes

- 單檔架構：`index.html`（目前為 **v2.6**：方塊築城 × 士兵塔防 Roguelite，使用 PixiJS v8 WebGL2 並保留 Canvas 2D 回退渲染）。
- PvP 連線：雙分頁 `BroadcastChannel` + PeerJS WebRTC (`1.5.4`)。
- `main` 分支會自動透過 GitHub Pages 發布（`https://area977.github.io/Drop-Defence/`）；進行中的修改建議透過獨立分支與 Pull Request 協作。
- Before renaming or replacing `index.html`, double-check recent PRs so previously merged fixes (such as PR #1 PvP sync improvements) are preserved.