# Wheelway｜輪椅友善路徑導航系統

第 11 組的 Wheelway 協助輪椅使用者和陪同者在出發前比較路線。以臺大校園為例，選好起點和終點後，可以比較距離與時間，查看沿途坡度、路寬、路面狀況及街景影像。

## Final MVP（2026/12/7）

[查看 12/7 定版原始碼](https://github.com/Alanchou888/ntu-wheelway-11/tree/aaff1ffc7d2588e3029f425167ae6783251b5b09) · [開啟公開網站（現行版）](https://ntu-wheelway-11.hsb7023.chatgpt.site/)

期末成果以 12/7 的 v64 為準。現行版另含定位修復、導航功能調整與現勘資料補充。

## 使用方式

首頁可選起終點規劃路線，或從「幫忙補路況」開啟工作表的待補照及待量測點。使用者可從點位發起回報，登入後在地圖確認位置、上傳照片或填量測，發布後可由其他人核對。館舍卡的展示數值標為模擬情境。

「街景」可查看補照前後的道路覆蓋、影像判讀、取景與待量測點。可逐表搜尋，團隊實勘照片在點位卡顯示。Mapillary 以來源預覽呈現，Google 街景以原始連結開啟。若持有原始 Excel，可在點位卡或工作表選定的列中，選取本機工作簿查看這一列的內嵌圖片。讀取在瀏覽器內完成。覆蓋率以樣本道路長度計算，代表相鄰節點兩端有近照的比例。更新快照可執行 `python scripts/import-street-review.py <原始檔資料夾>`。

從首頁按「規劃新路線」搜尋或選起終點，查看距離、估時、候選路線與沿途已知路況。原有去回程現在可從「示範路線」查看。地圖搜尋、設施、路況、分享、收藏和預演也可使用。

「路況」有使用者回報和示範練習。示範可免登入練習送出與核對。登入後可從校園地圖或規劃路段發布位置、觀察、單點量測與照片，其他人可補充或核對同一位置。示範練習留在頁面中，使用者回報會存到網站並供其他人查看。

公開路網來源、目前涵蓋範圍及更新方式見 [動態路徑規劃](docs/動態路徑規劃.md)。試走介面和團隊工具見 [MVP 公開介面整理](docs/MVP-公開介面整理.md)。

<details>
<summary>維護與更新紀錄</summary>

### 校園導航（12/12）

- **從任意起點找系館**。開啟「路線規劃」，選「用我的位置當起點」，或用地圖選擇起點 A，再搜尋系館 B。館舍缺少已知入口時，會以鄰近的館外步道接入路網。若附近沒有連通的路網，請用地圖改選步道或入口。
- **定位自動恢復**。收到過期座標時繼續等候新位置。精確定位逾時可改用約略定位；誤差太大時可改用手動起點。GPS 起點只供目前會話使用。
- **選路沿用現有圖資**。排除圖資及可對應路段的實勘資料所標示的禁行、階梯及封閉。路況未知的已建道路可參與試算，仍需以現場通行狀況為準。既有照片可從沿途實勘點查看。 [校園館舍圖資](public/data/ntu-campus-places.json) · [路網快照](public/data/routing-network.json) · [111 點查核表](docs/field-review/point-review.csv)
- **在本機開啟**。依「啟動」安裝鎖定的依賴並開啟開發站。組員合併並重新部署後，線上站才會顯示新版。

### 現勘照片與定位修正

組員於 12/7 整理的 v2.5.2-field-review 在 12/12 整合至主專案。

- **看現勘照片**。下載並開啟[團隊影像索引](docs/field-review/index.html)，可以依影片和秒數查看 **449 張影片截圖**及 **11 張現勘照片**。公開版採用路面裁切圖。街景參考連回原平台。 [逐張照片索引](docs/field-review/frame-matches.csv)
- **查待補點**。在「幫忙補路況」選擇「優先補照」，可從地圖查看 **111 個 PDF 點位**（主線 82 點、支線 29 點）。N1531 和 N2418 有近旁照片，兩處的目標路面仍待確認。目前確認對點為 0 筆。 [111 點查核表](docs/field-review/point-review.csv)
- **定位重試**。首次精確定位逾時或無法取得位置時，會改用裝置的約略定位重試一次，並在成功後顯示誤差範圍。若定位權限被拒絕，介面會提示檢查系統及瀏覽器設定。

逐點複核時，請以固定地標、道路側別和畫面實際拍到的路面為依據。入口階差與街旁動線分開記錄，坡角須現地量測。 [團隊交接說明](docs/field-review-2026-12-07.md) · [影像比對程式](docs/geometric-review.py) · [版本紀錄](https://github.com/hushushus360/ntu-wheelway-field-review/releases/tag/v2.5.2-field-review)

</details>

## 既有版本功能紀錄

以下記錄 v2.5 與更早版本的功能。目前的操作方式見上方「使用方式」。

- 新增障礙精準落點、路況參與選路，以及路線／路況／坡度／設施四種地圖主題。落點選填且需在所選路段附近，舊整段回報繼續有效。避開近期受阻回報會列出排除原因，資料需要更新時暫不提供符合避開條件的結果。詳見 [v2.5 路況選路與主題圖層](docs/v2.5-路況選路與主題圖層.md)。

- 新增校園地點探索：搜尋建物與設施、鍵盤搜尋建議、最近查看、地圖點選與地點分享。地點卡片呈現來源、取得日期、入口與缺少的資訊，總圖及博雅可設為起終點。詳見 [v2.4 校園地點探索](docs/v2.4-校園地點探索.md)。
- 目前地點快照包含 65 個建物、5 個地標與 18 個公開斜坡道。廁所、電梯、飲水與休息設施 API 本次未取得有效資料，分類保留明確說明，不填入示範設施。
- 新增裝置定位：由使用者按「同意並開啟定位」後取得自己的位置，顯示定位點、誤差範圍與更新時間。支援地圖跟隨、停止及清除，背景自動暫停。位置只在本頁記憶體使用，不存入本站紀錄、回報或分享連結。詳見 [v2.3 裝置定位](docs/v2.3-裝置定位.md)。
- 新增路段社群回報：公開閱讀，登入後可發布文字與照片、確認現況、檢舉與撤回。D1 與 R2 提供跨裝置共用儲存，使用者回報持續與實勘證據分開。詳見 [v2.2 社群路況](docs/v2.2-社群路況.md)。
- 新增路線預演：沿道路幾何播放、逐段暫停、前後跳段、1×／2×／4× 速度及鍵盤進度操作。手機播放時會收合面板。
- 新增互動路況時間軸：按路段距離排列坡度與路寬，選段會同步更新地圖、說明與照片。未知值保留，資料不完整時不判定全程極值。
- 手機可用按鈕、把手拖曳或鍵盤調整面板高度。拖動地圖會解除預演跟隨，背景自動暫停，系統減少動態時保留手動查看。

- 可選擇坡度、路寬、階差與查核期限，條件會保留於分享連結。
- 收藏及偏好保存在目前瀏覽器，可移除收藏並復原。
- 實勘編輯器增加輸入驗證、保存狀態與多分頁寫入衝突保護。
- 照片可逐張檢視及放大，確認路線頁提供列印版面。
- 正式建置產生離線外殼與同版本資料快取，不快取外部地圖圖磚。
- 提供實勘 JSON 審查及本地資料發布工具，流程見 [實勘發布流程](docs/實勘發布流程.md)。

v2.0 的 93 項自動測試與 16 項瀏覽器主要流程檢查保留於 [產品檢查與改善](docs/產品檢查與改善.md) 與 [驗證資料](docs/evidence/v2-ui-qa.json)。v2.1 新增預演幾何、暫停邊界、反向路線、未知值與減少動態的測試，驗證範圍見 [v2.1 操作與驗證](docs/v2.1-路線預演.md)。實際受測者測試、完整輔助科技檢查與真實路況實勘仍待團隊執行。

公開原始碼不包含實際受測者紀錄、本機 IndexedDB 草稿、使用者照片、API 憑證或課程 PDF。公開已查核路線目前為空，需由團隊實勘及審核後接入。

![v2.1 桌面路線預演](docs/evidence/v21-desktop-preview.png)

## 前端設計規則

- [DESIGN.md](DESIGN.md) 記錄字級、色彩、配置、互動與選用 skill 的版本。
- [前端美化提示詞](docs/前端美化提示詞.md) 可直接用於後續修改。
- 實作時使用 Anthropic Frontend Design 與 UI UX Pro Max，已排除不適合地圖工具的行銷頁建議。
- Skill 安裝於開發者本機，不屬於執行網站的必要依賴。

## v1.1 新增

- 實勘編輯器可建立兩條空白動線草稿，逐段填寫量測、入口座標、照片、來源及日期。支援目前瀏覽器自動儲存、JSON 匯入匯出與 CSV 彙整。目前由本機團隊入口提供。
- 差異摘要：比較表直接呈現距離、最大坡度及最窄路寬，以及多走多少公尺、坡度差幾個百分點、路寬差多少公尺。
- 瓶頸標記：標出所選路線最陡與最窄的路段，保留並列情況。地圖標記與清單可互相切換，地圖標記支援 Enter 與空白鍵。

草稿只存在當前瀏覽器的 IndexedDB，公開網址不包含本機草稿。網站不會自動發布草稿。將 JSON 交給團隊審核後，才可接入公開的已查核路線。清除網站資料或更換裝置會失去本機紀錄，請定期匯出備份。

## 啟動

建議使用 Node.js 24，專案保留 npm lockfile。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:local
npm.cmd run dev:api
```

開啟 `http://127.0.0.1:8787/` 查看正式建置與本機 API。前端開發可另開終端執行 `npm.cmd run dev -- --host 127.0.0.1`，開啟 `http://127.0.0.1:5173/`，可使用本機模擬登入。檢查與重新建置：

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run preview
```

網站包含 `dist/client` 前端、`dist/server` Worker 與 `dist/.openai` 發布資訊。社群功能需要 Sites 的 D1 與 R2，相關設定見 v2.2 文件。規劃路線的分享連結帶有起終點和選路偏好，重開時會用當時的資料重算。

團隊可執行 `npm.cmd run team`，從 `http://127.0.0.1:5173/team` 編輯本機草稿或下載空白範本。

`npm.cmd run places:refresh` 更新周邊設施快照。Overpass 暫時無法取得時，可用總圖與博雅周邊的小範圍 OpenStreetMap 地圖資料更新。若原有較大範圍的快照，則保留上一版。`npm.cmd run places:refresh -- --offline` 只驗證現有快照，不連線。搜尋與地點分類使用同站 `data/places.json`。樓層與輪椅可用性依來源標記顯示。最近查看只保存目前瀏覽器內最多 8 個公開地點 ID，可從搜尋建議清除。

`npm.cmd run campus-places:refresh` 更新臺大校總區的建物、地標及建物外框。腳本依校方校區界線篩選，寫入 `public/data/ntu-campus-places.json`。官方 API 或任一圖層更新失敗時會保留上版資料與取得日期。建物點位提供找路參考，實勘入口保存在路線資料中。 [臺大建物座標 API 與地圖服務](https://map.ntu.edu.tw/ntuga/login.htm)

全市地點另存於 `public/data/taipei-places.json`。安裝 Python 的 `pyshp` 與 `pyproj` 後，執行 `python scripts/refresh-taipei-places.py` 下載更新。腳本使用臺北市官方區界篩選景點、無障礙廁座數大於零的公廁，以及捷運出入口電梯和坡道。路線試算範圍見 `scripts/routing-bounds.json`，路網使用 OpenStreetMap。政府設施點位與社群回報可在地圖上查閱，尚缺的路寬、坡度與通行資訊維持未知。

OpenStreetMap 補充的具名公園、藝文與歷史景點等另存於 `public/data/taipei-osm-landmarks.json`，依 [ODbL 1.0](https://www.openstreetmap.org/copyright) 提供。安裝 `osmium`、`shapely`、`pyshp` 與 `pyproj` 後，執行 `python scripts/extract-taipei-attractions.py taiwan-latest.osm.pbf`。網站合併搜尋結果時，會優先顯示名稱相同且位置接近的官方或校園既有點位。可用「北投 公園」等關鍵字搜尋。

## 資料範圍

公開介面顯示第 11 組試走的去回程和 12 個實勘點。室外路線依現場地標與公開步道重繪。博雅館內用文字標示約略走向，距離只估算室外部分。沿途注意與地圖標記都可開啟實勘卡。手機單點傾角的來源見[實勘傾角核對](docs/實勘傾角核對.md)。

## 團隊後續工作

- [圖資更新與實勘資料接入](docs/資料維護.md)
- [空白使用者測試與設計決策紀錄](docs/使用者測試紀錄.md)
- [空白實勘 CSV](docs/templates/field-survey.csv)
- 執行 `npm.cmd run survey:template` 可建立可編輯的路線 JSON 範本。

實勘、使用者訪談與正式測試結果需由團隊實際蒐集。程式測試不代表已完成課程要求的受測者測試。

## 技術與 AI 使用紀錄

使用 React、TypeScript、Vite、Leaflet 與 Lucide，社群服務使用 Cloudflare Workers、D1 與 R2。瀏覽路線與公開回報無需登入，發布與確認使用 ChatGPT 登入，無需自行提供付費地圖 API key。實勘草稿仍以瀏覽器 IndexedDB 儲存。

本版由 AI 協助實作介面、公開資料處理及程式驗證。公開版採滿版地圖、浮動面板與路線預演。團隊在實際使用者測試後記錄操作問題與改版依據。

地圖來源：臺大校園公開 API 與 WMS、OpenStreetMap contributors（ODbL）、臺北市輪行臺北設施 API。各筆來源網址與取得日期保存在資料快照中。

## 重跑瀏覽器驗證

啟動開發伺服器後，另開終端執行。需要已安裝 Chrome 的環境，輸出截圖會寫入 `output/playwright/`。

```powershell
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway open http://localhost:5173/
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway run-code --filename scripts/browser-qa.js
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway run-code --filename scripts/browser-v11-qa.js
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway run-code --filename scripts/browser-failure-qa.js
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway run-code --filename scripts/accessibility-qa.js
npx.cmd --yes --package @playwright/cli playwright-cli -s=wheelway close
```

`browser-failure-qa.js` 會故意模擬 HTTP 錯誤、圖層故障與圖片遺失，因此瀏覽器網路紀錄會出現預期錯誤。腳本會檢查介面復原、清單可用性及未捕捉的 JavaScript 例外。`browser-v11-qa.js` 會在獨立的自動測試瀏覽器填入明確標示的程式測試資料，檢查本機儲存、照片與匯入匯出，測試資料僅寫入忽略的 `output/`，不放入公開實勘資料。自動無障礙檢查使用 axe-core，不能取代真實輔助科技與使用者測試。
