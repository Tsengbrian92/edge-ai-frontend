# Ground 多機搜救介面驗證

日期：2026-12-23。原Frontend基準master e11d02b15af50d126bb069c1f83585028ce62f39；開發於獨立checkout、本機ui/ground-fleet分支，未推送GitHub。

## 已完成

- 原深色卡片、綠色重點、左側導覽、右側衛星地圖與HUD/任務/紀錄保留。
- 上方明確選取UAV、兩機同圖、每筆操作與結果標示目標。
- 模式/返航/任務操作二次確認；取消不發送請求。
- 依Ground權限、資料過期、未完成與UNKNOWN狀態停用控制；未知結果不自動重送。
- 草稿按UAV ID分開、本機保存、重新整理後可恢復。
- 分機／全機操作紀錄、CSV匯出、過去Ground事件與即時更新。
- 小螢幕導航與觸控排版；缺失感測欄位明示未提供，不填0。
- HTTP經Next同源服務，Ground key僅在伺服器端；WebSocket即時推送，斷線保留HTTP補查。

## 建置與瀏覽器

npx tsc --noEmit、npm run build、git diff --check通過。
正式建置下使用Linux Chromium Playwright實測：

1. 初次載入兩台機、無hydration與JavaScript例外。
2. 選UAV02、確認目標、提交GUIDED，真正Ground→DDS→UAV Bridge→Rust Gateway→假Drone Server完整通路成功；UAV01仍STABILIZE。
3. 取消LOITER確認未產生任何控制POST。
4. UAV01/02任務草稿隔離、重載保留。
5. 任務上傳確認鎖定UAV01，實際上傳成功；UAV02無航點、UAV01沒有自動切換AUTO。
6. 操作紀錄分機／全機篩選及CSV下載。
7. 設定頁顯示Ground控制狀態；Camera明確標示未接入。
8. 390px觸控版無水平溢位。
9. 瀏覽器fixtures：單台stale禁用、另一台仍可操作；唯讀權限禁用；UNKNOWN全機關注、指定機控制禁用、人工註記必填；Ground離線保留兩台最後資料與原選取目標。
10. 確認對話框可用Escape關閉，鍵盤焦點限制在對話框並於關閉後返回。

上述UI控制與任務均只對假後端，非SITL／真飛控。離線/唯讀/UNKNOWN的UI邊界以fixtures測，不誤稱真實WAN故障。

## Windows實測

- HTTP http://localhost:13111 回200；透過同源Ground API取得uav1/uav2。
- Windows WebSocket至只讀3401回101，收到initial_state含兩台UAV。
- Windows Edge以獨立臨時profile/headless實際開啟網站並產生截圖，已人工檢視兩台資料、地圖、控制目標與任務面板；不是只以HTTP200宣稱畫面正確。
- Windows轉送端確認只在127.0.0.1監聽13111與3401。

連線排查發現Windows保留範圍包含3099–3198與13010–13109，3100/13100回WinError10013；最終改用已確認可用的13111。未刪保留範圍、未更動DNS、防火牆或WSL全域設定。WSL本機預覽監聽0.0.0.0，Windows端僅loopback轉送；更換網路模式需重新核對範圍。

開發期間修正了初始時鐘SSR hydration不一致、Next.js重建origin導致合法POST被拒絕、操作完成後提交提示沒有更新。最終正式建置與瀏覽器檢查皆通過。

## 證據

完整JSON與截圖：~/code/uav_gateway_dds_ws/reports/frontend-ground/。
- browser-integration.json：實際Ground整合操作結果與POST目標。
- browser-states.json：UI邊界測試。
- windows-network.json：Windows HTTP/WebSocket資料證據。
- windows-edge.png、desktop-final.png、mobile.png、mission.png、logs.png、stale.png、unknown.png、ground-offline.png、confirm-target.png。

本repo的docs/screenshots也保留桌面、Windows及手機預覽。驗證腳本位於scripts/verify_ui.py與verify_ui_states.py，需要Python Playwright與Chromium。

## 範圍

不是現有單機Frontend與所有LLM/Camera功能的完全相容改版。Ground v0.1沒有自然語言/影像介面，所以不呈現可執行的假功能；原單機組件仍保留供比對。沒有真實搜救人員現場可用性研究、SITL／實體飛行、多操作者權限、離線地圖、搜索區域協同分配、自動避碰或正式部署驗證。低電量/定位品質等領域告警需在真實資料規格與現場需求確定後擴充，目前關注面板聚焦連線、過期與操作結果。

Ground Server只有新增health.control_enabled供UI判斷；Gateway與UAV Bridge核心沒有修改。
