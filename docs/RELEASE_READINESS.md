# Frontend 上線前檢查 — 2026-12-23

## 判定

**可用於這台 Windows 的 localhost 本機模擬演練。真機搜救、多人內網及網際網路正式上線：尚不核准。**
測試不能保證完全無缺陷。本輪驗證的是正式建置，後端為實際 Ground Server、DDS Bridge、Rust Gateway 與兩台假 Drone HTTP backend；不是 ArduPilot SITL 或實體飛控。

網址：http://localhost:13111；同一畫面選擇 UAV 01／UAV 02。WSL 的 3401 為唯讀事件 relay，HTTP 經 Next 同源 BFF。服務仍在執行，沒有對外發布或推送 GitHub。

## 修正

- Next 15.5.9 更新為 15.5.31，ESLint 9.39.5；PostCSS 8.5.35。
- Next 相依套件以 overrides 固定 PostCSS 8.5.35、sharp 0.35.6，解除上游舊版固定依賴；package-lock 同步更新，npm ls 無 invalid。後續更新 Next 時應重新評估 overrides。
- 恢復可執行的 ESLint 9 檢查命令，新增 typecheck。
- 瀏覽器儲存被拒時不崩潰；驗證 HTTP/WS 外層資料格式；序號較舊遙測不覆蓋較新資料；序列化 refresh；HTTP 查詢逾時保護。
- 限制任務草稿座標、地圖經度正規化；人工查驗動作也檢查 Ground 控制權限。
- Proxy 讀取 body 時即限制 1 MiB，拒絕跨 Origin POST，新增 nosniff、禁止嵌入與基本 CSP。此 CSP 不等於完整的 script-src 防護。

Next 15.5.31 是官方同分支安全更新：[December 2026 security release](https://nextjs.org/blog/december-2026-security-release)。本輪 npm audit 結果為 0 個已知漏洞，不代表未來或所有漏洞皆不存在。

## 實測結果

- 正式建置、TypeScript、git diff --check：PASS。
- ESLint：0 errors、4 warnings。3 個來自未掛載的舊單機元件，1 個為原有 PostCSS 設定匯出風格；未隱藏警告。
- 11 組真實服務整合瀏覽器檢查：PASS。含雙機顯示、UAV02 GUIDED 經完整 DDS 路徑完成、UAV01 保持 STABILIZE、取消不送出、草稿隔離與 reload、UAV01 任務上傳不自動啟動、紀錄與 CSV、設定、相機未啟用提示、390px 排版與 runtime errors。
- 4 組狀態 fixtures：PASS。過期、唯讀、UNKNOWN、Ground 失聯禁用控制且保留目標。
- 3 組新增防護／恢復檢查：PASS。storage denied／錯誤 WS；不支援路由／跨 Origin／過大 body／安全 headers；HTTP 失聯恢復且不切換操作目標。
- Windows HTTP 200 與兩台機資料、WebSocket 101 initial_state：PASS。
- Windows Edge headless 實際渲染與截圖：PASS，已檢視 windows-edge.png。非只以 HTTP 200 判斷。

斷線與異常情境使用瀏覽器攔截 fixtures，沒有宣稱已實測實體 WAN 或電信網路中斷。控制只測假後端，不等於所有飛行模式／任務操作經飛控驗收。

證據：browser-integration.json、browser-states.json、browser-release.json、windows-network.json、windows-edge.png、dependency-audit.json、production-build.log、lint.log。

## 正式使用仍需完成

1. 至少雙 ArduPilot SITL 驗證全部會開放的控制、任務／錯誤回覆與每台機的隔離；真機需獨立現場驗收。
2. 控制請求在 Ground 已接受但 HTTP 回覆遺失時，目前無完整 end-to-end idempotency key／對帳契約。**不得直接重送，先查 Ground 操作紀錄及機體狀態。** 正式版需新增持久化 idempotency 與 UI 不確定提交鎖定，並測試斷線窗口。
3. 內網多人／公開部署需登入、角色／機體控制權、TLS、WS 存取限制及部署監控備份。現有 localhost BFF 不構成這些措施。
4. 長時間 soak、真實延遲／封包遺失、Ground 重啟／資料還原、多瀏覽器競爭與完整無障礙尚未在本輪驗證。
5. 電量／GPS 等領域告警、離線地圖、相機／AI 未完成；底圖需要外網，無網地圖不可保證。

## 重跑

```bash
cd ~/code/edge-ai-frontend-ground
npm ci
npm run typecheck
npm run lint
npm audit
# 先停止 Next 預覽再 build，避免重寫其正在服務的 .next
npm run build
npm run start -- --hostname 0.0.0.0 --port 13111
```

Ground demo 與唯讀 relay 啟動後，另一終端：

```bash
cd ~/code/edge-ai-frontend-ground
/tmp/sar-browser-env/bin/python scripts/verify_ui.py
/tmp/sar-browser-env/bin/python scripts/verify_ui_states.py
/tmp/sar-browser-env/bin/python scripts/verify_ui_release.py
```

verify_ui.py 會控制本機測試 UAV 並上傳測試任務，僅限假後端 lab，絕不可指向真機。要求 UAV01 初始 STABILIZE；測試環境與 ROS 啟動方式見 docs/GROUND_UI.md。
