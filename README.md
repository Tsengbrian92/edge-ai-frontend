## Ground 功能介面

目前 Dashboard 已對應 Ground v0.1 全部現有 API，包含 ARM/DISARM、13種飛控操作、參數表單、排隊取消、任務與日誌管理及診斷。詳細對照與驗證範圍：[GROUND_FEATURES](docs/GROUND_FEATURES.md)。LLM 區塊已恢復可見，但模型服務／Ground 自然語言 API 尚未接通，因此不能送出 LLM 指令。

## DDS Ground Server 整合

Ground Server：[edge-ai-ground-server](https://github.com/Tsengbrian92/edge-ai-ground-server)。
UAV Bridge：[edge-ai-uav-dds-bridge](https://github.com/Tsengbrian92/edge-ai-uav-dds-bridge)。
共用協定：[edge-ai-dds-protocol](https://github.com/Tsengbrian92/edge-ai-dds-protocol)（均為私有 repo，需存取權）。
舊 edge-ai-ground-dds 僅保留歷史；啟動請看各新 repo README 及 docs/GROUND_UI.md。

本機模擬版本的驗證與正式使用限制見 [RELEASE_READINESS](docs/RELEASE_READINESS.md)，精選測試結果存於 [docs/evidence](docs/evidence)。

已完成介面／安全維護分別追蹤於 #1、#3。正式飛行驗收仍由 #2 追蹤；跨端命令冪等與跨主機部署見 [Ground #2](https://github.com/Tsengbrian92/edge-ai-ground-server/issues/2)、[Ground #3](https://github.com/Tsengbrian92/edge-ai-ground-server/issues/3)。本次合併不代表 SITL 或真實搜救上線核准。

# Ground 多機介面工作版本

目前啟用的是對接Ground Server的多機搜救介面，原始單機組件保留於src/components/dashboard供比對。使用方式與介面設計見[docs/GROUND_UI.md](docs/GROUND_UI.md)。

預覽：`npm run start -- --hostname 0.0.0.0 --port 13111`（先npm ci、npm run build，並啟動Ground Server）。環境變數見.env.example。

以下保留原專案單機文件作為歷史參考；舊NEXT_PUBLIC_GATEWAY_URL不再是此工作版本主畫面的資料來源。

---

# Jetson SAR Gateway — Frontend

Next.js **Mission Control** dashboard for the Jetson LLM Gateway: live drone telemetry, mission overview, flight logs, and natural-language mission prompts.

## How this ties into the project

This frontend is the operator UI for the [SAR drone system](../README.md). Prompts go to the **Gateway** (`gateway/`), which runs the LLM and applies drone tools via **drone-http** (`drone-server/`). Live telemetry, mission, and logs are proxied at `GET/WS /drone/*` on the gateway.

## Overview

- **Stack**: Next.js 15 (App Router), React 18, TypeScript, Tailwind CSS, Leaflet, Lucide React
- **Backend**: Gateway at `NEXT_PUBLIC_GATEWAY_URL` (default `http://localhost:3000`)
- **Production UI**: [https://edge-ai-frontend-mauve.vercel.app](https://edge-ai-frontend-mauve.vercel.app) — set `NEXT_PUBLIC_GATEWAY_URL=https://edge-ai.basilrari.com` in Vercel env and redeploy after changes.
- **Features**: Live map, HUD telemetry, mission waypoints, drone flight logs, send prompt to drone via `/infer`

## Setup

```bash
npm install
```

Optional `.env.local`:

```env
NEXT_PUBLIC_GATEWAY_URL=http://localhost:3000
# Production (Vercel):
# NEXT_PUBLIC_GATEWAY_URL=https://edge-ai.basilrari.com
```

Live camera: `https://edge-ai-frontend-mauve.vercel.app/camera` (WebRTC via gateway + TURN on the Jetson).

Run the [gateway](../gateway/) and [drone-http](../drone-server/) stack before using the dashboard.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server (use `-p 3001` if gateway uses 3000) |
| `npm run build` | Production build |
| `npm run start` | Production server |
| `npm run lint` | ESLint |

## Project structure

```
frontend/src/
├── app/
│   ├── layout.tsx       # Root layout, dark theme
│   ├── page.tsx         # Mission Control dashboard entry
│   └── globals.css      # Dashboard theme + Leaflet overrides
├── components/
│   ├── dashboard/       # Mission Control UI (layout, cards, map)
│   └── types.ts         # Gateway + drone API types
├── hooks/               # Telemetry, mission, flight logs, WebSocket
├── lib/                 # Gateway client, telemetry mapping, constants
└── types/drone.ts       # Dashboard view models
```

## API usage

| Endpoint | Purpose |
|----------|---------|
| `WS /drone/ws` | Live telemetry stream (single shared WS via `TelemetryProvider`) |
| `GET /drone/mission` | Uploaded mission waypoints |
| `GET /drone/logs` | Drone event log |
| `POST /infer` | Send natural-language mission prompt |

See **AGENTS.md** in this folder for agent-oriented details.
