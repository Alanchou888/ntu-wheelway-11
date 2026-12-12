# Wheelway｜輪椅友善路徑導航系統

第 11 組的 Wheelway 協助輪椅使用者和陪同者在出發前比較路線。以臺大校園為例，選好起點和終點後，可以比較距離與時間，查看沿途坡度、路寬、路面狀況及街景影像。

## Final MVP（2026/12/7）

[查看 12/7 定版原始碼](https://github.com/Alanchou888/ntu-wheelway-11/tree/aaff1ffc7d2588e3029f425167ae6783251b5b09) · [開啟公開網站（現行版）](https://ntu-wheelway-11.hsb7023.chatgpt.site/)

期末成果以 2026/12/7 定版為準，公開網站持續維護與改善。完整紀錄請見[更新日誌](CHANGELOG.md)。

## 核心功能

| 想了解什麼 | 可以怎麼做 |
| --- | --- |
| 哪條路比較適合我？ | 比較各條路線的距離、預估時間與通行提示，依手動輪椅、電動輪椅或陪同者的需求查看路況。 |
| 哪一段比較費力？ | 在「各段路況」選取路段，對照地圖查看坡度、路面材質和顛簸位置。 |
| 出發前能先看現場嗎？ | 查看沿線街景與實勘照片，將選好的路線分享給同行者。 |
| 遇到障礙怎麼辦？ | 在「路況」標出位置、附上照片或量測值，讓其他使用者補充或確認。 |

## 使用方式

1. 按「規劃路線」，搜尋或點選起終點。若要從所在位置出發，按「用我的位置當起點」並允許定位。
2. 選擇通行方式與路線偏好，點選候選路線，查看地圖和沿途路況。
3. 按「開始行程」，查看剩餘距離與下一段提示。定位誤差過大時，可在地圖上手動指定起點。

## 資料來源與技術架構

路線規劃涵蓋公館、臺大校園至大安森林公園一帶。路況資訊結合公開圖資、團隊實勘與社群回報。標示「展示」的數值為模擬資料。

地圖來源：臺大校園公開 API 與 WMS、OpenStreetMap contributors（ODbL）、臺北市輪行臺北設施 API。各筆來源網址與取得日期保存在資料快照中。

使用 React、TypeScript、Vite、Leaflet 與 Lucide，社群服務使用 Cloudflare Workers、D1 與 R2。瀏覽路線與公開回報無需登入，發布與確認使用 ChatGPT 登入，無需自行提供付費地圖 API key。實勘草稿仍以瀏覽器 IndexedDB 儲存。

[動態路徑規劃](docs/動態路徑規劃.md) · [實勘傾角核對](docs/實勘傾角核對.md) · [實勘與團隊工具](docs/MVP-公開介面整理.md) · [前端設計](DESIGN.md)

## 本機啟動方式

建議使用 Node.js 24，專案保留 npm lockfile。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run db:local
npm.cmd run dev:api
```

開啟 <http://127.0.0.1:8787/> 查看本機網站。

<details>
<summary>開發、圖資維護與測試</summary>

前端開發可另開終端執行 `npm.cmd run dev -- --host 127.0.0.1`，在 <http://127.0.0.1:5173/> 使用本機模擬登入。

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

街景快照可執行 `python scripts/import-street-review.py <原始檔資料夾>` 更新。覆蓋率以樣本道路長度計算，代表相鄰節點兩端有近照的路段佔比。

### 前端設計規則

- [DESIGN.md](DESIGN.md) 記錄字級、色彩、配置、互動與選用 skill 的版本。
- [前端美化提示詞](docs/前端美化提示詞.md) 可直接用於後續修改。
- 實作時使用 Anthropic Frontend Design 與 UI UX Pro Max，已排除不適合地圖工具的行銷頁建議。
- Skill 安裝於開發者本機，不屬於執行網站的必要依賴。

### 團隊後續工作

- [圖資更新與實勘資料接入](docs/資料維護.md)
- [空白使用者測試與設計決策紀錄](docs/使用者測試紀錄.md)
- [空白實勘 CSV](docs/templates/field-survey.csv)
- 執行 `npm.cmd run survey:template` 可建立可編輯的路線 JSON 範本。

實勘、使用者訪談與正式測試結果需由團隊實際蒐集。程式測試不代表已完成課程要求的受測者測試。

### AI 使用紀錄

本版由 AI 協助實作介面、公開資料處理及程式驗證。公開版採滿版地圖、浮動面板與路線預演。團隊在實際使用者測試後記錄操作問題與改版依據。

### 重跑瀏覽器驗證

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

</details>
