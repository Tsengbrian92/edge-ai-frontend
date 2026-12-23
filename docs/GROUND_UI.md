# 多機搜救介面設計與操作

基準：Tsengbrian92/edge-ai-frontend master e11d02b15af50d126bb069c1f83585028ce62f39。
介面已合併至自己的 fork；Ground／Bridge 已分庫。此輪只更新文件與啟動路徑，不改變 HTTP／WS API。

## 保留熟悉的操作

保留深色主題、綠色重點、SAR CONTROL標誌、左側Dashboard/Mission/Camera/Flight Logs/Settings導覽、右側地圖與下方HUD/任務/操作卡。頁面路徑不變。英文功能名搭配繁體中文說明；不以大量動畫、浮動數字或重新排列導覽增加學習負擔。

原本單機LLM prompt/output區改為目前Ground實際支援的明確操作、機隊關注與分機結果；自然語言控制與AI尚未接Ground，不能把舊prompt直接當新API可用。Camera保留入口並明示未接入，不呈現假影像。

## 搜救操作流程

1. 先看上方機隊狀態與需要關注數；再點選UAV卡片或地圖標記。
2. 操作卡、HUD、任務、日誌都跟著明確的UAV ID切換；不以最近收到資料的機體推定控制目標。
3. LOITER/GUIDED/AUTO/RTL操作前，確認視窗再次顯示目標UAV、影響範圍與操作內容。取消不送請求。
4. HTTP202只顯示已提交，結果依Ground命令狀態更新；模式變更要等Ground以新遙測確認。提示不會把提交誤顯示為完成。
5. UNKNOWN用黃色顯示、暫停該機控制，不能自動重送；查驗需操作人員輸入紀錄且機體資料新鮮。
6. Ground離線或遙測過期時保留最後資料與原選取機體、停用控制；地圖標記與HUD註明最後已知資料，不會自動切到另一台。

資料正常、Bridge連線與實際飛行狀態不是同義詞。卡片另顯示armed狀態；未提供的電量、高度等用—或未提供，不填0、不推算搜尋覆蓋率或剩餘時間。

## 多機任務規劃

地圖預設導航模式，啟用「在地圖上新增航點」後才新增點。每台機的草稿分開保存於本機localStorage，可重新整理；不會因切換UAV混入另一台草稿。上傳與清除機上任務均有目標確認。上傳不自動啟動AUTO，清除機上任務不清本機草稿。

目前草稿高度範圍2–120m，對應現有Drone Server規劃約束；真正飛行限制與合法性仍以後端及場域設定為準。沒有自動分配搜尋區域、避碰或多機協同飛行演算法。

## 資料與介面

- src/hooks/useGroundFleet.tsx：單一Ground WebSocket連線，兩秒HTTP快照／紀錄補查，依UAV分區。
- src/lib/ground.ts：Ground API型別、有效資料判斷與操作狀態文案。
- src/app/api/ground/[...path]/route.ts：Next.js本機同源轉送，憑證只在伺服器讀取。
- src/components/dashboard/fleet/FleetLayout.tsx：機隊總覽、任務、日誌與設定。
- FleetMap.tsx：真實API位置、多機標記、過期標記、航點草稿。

HTTP呼叫Ground Server的/api/uavs、/api/uavs/{id}/telemetry/mission/logs/mavlink_logs、/api/uavs/{id}/mode/commands/mission/upload/mission/clear、/api/commands、/api/commands/{id}/resolve與/api/events/history。WebSocket連Ground /api/events。

GROUND_SERVER_URL與GROUND_API_KEY不暴露給browser；NEXT_PUBLIC_GROUND_WS_URL只有公開連線位址。Ground健康介面新增control_enabled布林值供按鈕權限判斷，不回傳key。原始Rust Gateway未修改。

底圖沿用原衛星視覺，以Esri影像與參考標籤顯示並保留attribution，也可切換OpenStreetMap。無API key；第三方底圖需要網路，失敗有提示，遙測不依賴底圖下載。這不是離線地圖或正式搜救航圖。

## 啟動

在[獨立 Ground repo](https://github.com/Tsengbrian92/edge-ai-ground-server)啟動本機模擬（兩台假UAV，無SITL／真飛控）。UAV Bridge 及共用 protocol 以各自 repo checkout；完整建置步驟見 Ground README：

```bash
# 先依 Ground repo README checkout 三個 repo 並建置整合 workspace
source /opt/ros/lyrical/setup.bash
source ~/code/edge_ai_dds_ws/install/setup.bash
export ROS_AUTOMATIC_DISCOVERY_RANGE=LOCALHOST
ROS_DOMAIN_ID=147 python3 ~/code/edge-ai-ground-server/scripts/ground_demo.py
```

Frontend：
```bash
cd ~/code/edge-ai-frontend-ground
npm ci
npm run build
npm run start -- --hostname 0.0.0.0 --port 13111
```

網站：http://localhost:13111。需要改位址時把.env.example複製為.env.local再設定。若Ground開啟GROUND_API_KEY，Frontend伺服器環境必須設定相同值。沒有把key放在NEXT_PUBLIC環境變數。

## 驗證與限制

已用實際Ground、DDS Bridge、Rust Gateway與假Drone後端驗證UAV02的GUIDED操作，UAV01保持STABILIZE；另測取消確認、分機草稿與reload、日誌篩選、390px手機排版及JavaScript錯誤。
過期、唯讀、UNKNOWN與Ground斷線以瀏覽器fixtures驗證UI狀態，沒有宣稱真實WAN斷線實測。相機、AI、多機路徑協作、真SITL、瀏覽器多人權限與公開部署均未完成。本版本只作本機演練。

具體結果與截圖在~/code/uav_gateway_dds_ws/reports/frontend-ground/。驗證腳本scripts/verify_ui.py與verify_ui_states.py需要Python Playwright及Chromium。

## Windows localhost 預覽補充

目前這台WSL的NAT環境，僅綁127.0.0.1的Linux服務沒有被Windows localhost轉送；預覽改為在WSL監聽0.0.0.0:13111，已確認Windows轉送端只監聽127.0.0.1。未修改Windows DNS、防火牆、WSL全域設定或建立網際網路公開服務。

Ground API仍綁WSL loopback。Windows即時事件可額外啟動只讀WS轉送：
```bash
cd ~/code/edge-ai-frontend-ground
python3 scripts/ground_ws_proxy.py
```

它在WSL3401僅提供GET /api/events，轉至127.0.0.1:3400，不能轉送控制POST。瀏覽器先嘗試Ground3400，連不到時改用3401；HTTP則一直經Next.js同源轉送。若有自訂NEXT_PUBLIC_GROUND_WS_URL，會只使用該位址。上述兩個WSL預覽服務需以Ctrl+C停止。此設定只用於目前本機NAT預覽；更換網路模式時應重新檢查監聽範圍。

Windows的3100埠實際bind回WinError10013，無法被WSL localhost轉送；最終預覽使用13111，不去更動Windows保留埠。
