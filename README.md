# AudioScribe & Subtitle Studio

AudioScribe & Subtitle Studio 是一個以 React、Vite、Express 與 Google Gemini（**Gemini 3.5 Transcribe** + **Gemini 4 Hydrogen**）建立的瀏覽器語音轉錄與字幕工作室。它可以將音訊或影片轉成精準逐字稿、時間軸 SRT/VTT 字幕、AI 深度摘要與多語言翻譯，並提供**轉譯前自訂詞彙提示**與**轉譯後大語言模型錯字與字義修正**，支援匯出常見字幕及完整報告套件。

## 核心功能

- **多元音訊與視訊輸入**：支援上傳本機音檔、瀏覽器即時麥克風錄音（含波形視覺化）與內建範例音訊。
- **MP4 / MOV 純音軌自動抽取**：支援 MP3、WAV、M4A、AAC、OGG、FLAC、WebM、MP4、MOV、M4V，影片檔案會先在瀏覽器剝離影像僅保留純音訊以大幅縮減體積。
- **自訂音訊切割單位（0.5 ～ 15 分鐘）**：可自由挑選預設分段（1 / 2 / 3 / 5 / 10 / 15 分鐘）或自訂分鐘數，系統採用原始二進位上傳（`application/octet-stream`）與自適應單聲道 WAV 採樣率（16kHz / 12kHz / 8kHz），確保單段皆低於 14.4 MB，徹底避免 `413 Request Entity Too Large` 錯誤並無縫對齊時間軸。
- **波形語音偵測（VAD）短窗對齊引擎**：後端對 16-bit PCM WAV 執行 25ms 自適應能量波形偵測（動態底噪＋雙門檻遲滯），自動剔除開頭、結尾與中段長靜音（≥1.8 秒），並將有效人聲無損切割為最長 32 秒的樣本級精準短窗，逐窗送交 **Gemini 3.5 Transcribe** 轉錄與 **Gemini 4 Hydrogen** 多模態聽聲對齊，最後強制貼合 VAD 人聲邊界，徹底杜絕開頭與中段時間軸累積飄移；瀏覽器端長檔分段亦會自動尋找自然靜音谷底切割避免截斷字詞。
- **轉譯前自訂詞彙／專有名詞詞庫**：在開始轉譯前可預先輸入專有名詞、人名、英文縮寫或「`誤聽詞 => 正確詞`」對照表（自動記憶於本機），直接注入語音轉錄提示詞，讓輸出貼近實際領域內容。
- **轉譯後 AI 錯字與字義修正工作室**：支援將逐字稿與字幕送交預設的 **Gemini 4 Hydrogen** 大語言模型進行三種模式校對（錯別字與同音誤聽、錯字＋字義流暢優化、專有名詞詞庫嚴格對齊），提供逐句 Diff 差異對照、音訊跳轉核對原聲、勾選式套用與**一鍵還原至校對前版本**。
- **雙平台獨立金鑰與端點管理**：
  - **Google AI Studio**：嚴格限定使用 `https://generativelanguage.googleapis.com/v1beta` 主端點，採用 `gemini-3.5-transcribe`。
  - **Agent Platform / Vertex AI**：支援 API Key 直連模式（Express Mode），僅輸入 API Key 即可連線至官方 `aiplatform.googleapis.com`（GCP Project ID 與合法部署區域皆收合於選填進階選項），採用 `gemini-3.5-transcribe-preview`。
  - Google AI Studio 與 Agent Platform 的 API Key 完全分開儲存，且不做金鑰前綴猜測（全面相容 `AQ...` 與各類金鑰格式）。
- **智慧模型降級機制（Waterfall Cascade）**：文字校對、AI 摘要、多語言翻譯與轉錄備援預設優先使用 **`gemini-4-hydrogen`**，若遇到配額上限（429）或暫時性錯誤，依序自動降級至 `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash`。
- **多語言翻譯與多元匯出**：支援翻譯成繁體中文、簡體中文、英文、日文、韓文、西班牙文、法文、德文、越南文、印尼文（含繁體正體轉換），並支援單一或一鍵打包匯出 SRT、雙語 SRT、WebVTT、TXT、Markdown、JSON 與 ZIP。
- **本機離線專案保存**：專案資料與音訊快取儲存在瀏覽器 IndexedDB（不支援時自動退回 localStorage）。

## 模型配置總覽

| 任務類型 | Google AI Studio (`v1beta`) | Agent Platform (`aiplatform`) | 配額滿自動降級順序 |
| --- | --- | --- | --- |
| 語音轉錄主模型 | `gemini-3.5-transcribe` | `gemini-3.5-transcribe-preview` | 轉入下方預設 LLM 降級鏈 |
| 錯字與字義修正（預設 LLM） | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` |
| AI 摘要與章節分析 | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` |
| 多語言字幕翻譯 | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` |

## 技術架構

```text
瀏覽器 (React + Vite)
  ├─ 音訊/視訊解碼、自適應 WAV 採樣、自訂分段切割與匯出
  ├─ 自訂詞彙管理、AI 校對 Diff 審閱與一鍵還原
  ├─ IndexedDB / localStorage 專案儲存
  └─ Express API (/api/*)
       ├─ Google AI Studio (https://generativelanguage.googleapis.com/v1beta)
       └─ Agent Platform / Vertex AI (https://aiplatform.googleapis.com/v1beta1)
```

主要目錄：

- `src/App.tsx`：頁面狀態、二進位音訊上傳與分段轉錄管線。
- `src/types.ts`：專案、字幕、自訂詞彙與 AI 校對紀錄型別定義。
- `src/components/`：儀表板、上傳與詞庫設定（`AudioUploader`）、處理進度、平台與金鑰設定（`ApiSettingsModal`、`PlatformStatusBar`）及工作室檢視（`TranscriptDetailView`）。
- `src/utils/audioUtils.ts`：格式判斷、metadata、音訊解碼、自適應採樣與切割。
- `src/utils/subtitleUtils.ts`：SRT/VTT/TXT/Markdown/ZIP 匯出。
- `src/utils/db.ts`：IndexedDB / localStorage 儲存層。
- `server.ts`：Express 伺服器、Gemini SDK 客戶端工廠、模型降級重試引擎與代理 API。

## 環境需求

- Node.js 18+（建議使用 LTS 版本），或 Bun。
- 可存取 Google AI Studio 或 Vertex AI / Agent Platform 的 API Key。
- 支援 Web Audio API、MediaRecorder 與 IndexedDB 的現代瀏覽器。

## 快速開始

```bash
git clone <repository-url>
cd gemini-
npm install
cp .env.example .env
```

編輯 `.env`：

```dotenv
GEMINI_API_KEY=你的_Gemini_API_Key
APP_URL=http://localhost:3000
```

啟動開發伺服器：

```bash
npm run dev
```

開啟 <http://localhost:3000>。`npm run dev` 會執行 `tsx server.ts`，Express 會在開發模式中掛載 Vite middleware。

### Bun

專案包含 `bun.lock`，也可以使用：

```bash
bun install
bun run dev
```

## 建置與啟動

```bash
npm run lint   # TypeScript 型別檢查
npm run build  # Vite 前端 + esbuild 後端
npm start      # 以 NODE_ENV=production 的方式啟動 dist/server.cjs
```

正式環境請設定 `NODE_ENV=production`，並在啟動前完成 `npm run build`。伺服器監聽 `0.0.0.0:3000`。

## 部署至 Google Cloud Run

本專案可部署至 Cloud Run。部署前請先安裝並設定 Google Cloud CLI、選定 GCP 專案、啟用 Cloud Run 與 Cloud Build API，並在 Secret Manager 建立名為 `gemini-api-key` 的 Secret。請將該 Secret 的讀取權限（`roles/secretmanager.secretAccessor`）授予 Cloud Run 執行身分，勿將 API Key 寫入映像檔、原始碼或公開指令。

```bash
gcloud run deploy audioscribe \
  --source . \
  --region asia-east1 \
  --port 3000 \
  --no-allow-unauthenticated \
  --set-secrets=GEMINI_API_KEY=gemini-api-key:latest
```

此部署設定只允許具 Cloud Run Invoker 權限的身分存取服務。Cloud Run 代理可用於本機瀏覽器測試：

```bash
gcloud run services proxy audioscribe --region asia-east1
```

代理啟動後，開啟 <http://localhost:8080>。目前應用程式沒有內建登入與使用者隔離；若要提供一般使用者直接存取，請先實作應用程式層的登入與授權，並處理下方列出的安全風險，不要改成允許未驗證的公開存取。

## 使用方式

1. 在首頁或「新增語音轉錄」頁面選擇上傳檔案、麥克風錄音或範例音訊。
2. 視需要調整「音訊切割單位長度（0.5 ～ 15 分鐘）」並填寫「自訂詞彙／專有名詞詞庫」以提高專有名詞與人名辨識率。
3. 選擇主語言、是否同步翻譯及是否產生摘要；若需切換平台或使用自訂金鑰，可在右上角 API 設定分開管理 Google AI Studio 與 Agent Platform 金鑰並即時測試端點。
4. 轉錄完成後進入專案工作室，可切換至「AI 校對與字義修正」分頁，送交 **Gemini 4 Hydrogen** 檢查錯字與語意，逐條勾選套用或隨時還原至校對前版本。
5. 確認內容後，於「多元匯出中心」下載單一格式或一鍵打包 ZIP 套件。

## API 端點

所有端點由同一個 Express 伺服器提供，前端以相對路徑呼叫：

| 方法 | 路徑 | 用途 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康檢查 |
| `POST` | `/api/transcribe` | 轉錄音訊並產生字幕與摘要（支援 `application/octet-stream` 原始二進位上傳與 JSON，支援 `x-custom-vocabulary` 詞庫標頭） |
| `POST` | `/api/proofread` | 以預設 `gemini-4-hydrogen`（具自動降級機制）進行錯字、同音誤聽、專有名詞與字義修正並回傳結構化 Diff |
| `POST` | `/api/translate-subtitles` | 翻譯字幕 segments（預設 `gemini-4-hydrogen`） |
| `POST` | `/api/summarize` | 重新產生或深度萃取摘要與章節（預設 `gemini-4-hydrogen`） |
| `POST` | `/api/sample-audio` | 產生或取得範例音訊 |
| `POST` | `/api/validate-key` | 驗證金鑰與目標端點連線健康度與延遲 |

自訂平台與金鑰設定透過 `x-gemini-api-key`、`x-ai-studio-key`、`x-agent-platform-key`、`x-platform-type`、`x-gcp-project-id`、`x-gcp-location` 與 `x-custom-vocabulary` headers 傳遞；所有對外連線均嚴格鎖定於官方 Google 端點。

## 金鑰與資料安全

- `.env` 不應提交至版本庫；請使用 `.env.example` 作為範本。
- 預設環境變數金鑰只在伺服器端讀取；使用者在設定視窗輸入的各平台自訂金鑰會儲存在瀏覽器 localStorage，請只在受信任的裝置使用。
- 音訊、逐字稿、詞庫與請求會送往所選 Google AI Studio 或 Vertex AI / Agent Platform 端點；請確認符合你的資料保護要求。
- 此專案沒有內建登入、使用者隔離或伺服器端資料庫；不要將服務公開給未驗證的使用者。
- **自訂端點風險**：API 請求可透過 `x-custom-endpoint` 指定 Agent Platform 端點；若請求未提供自己的 API Key，伺服器可能改用 `GEMINI_API_KEY` 環境變數。不要讓不受信任的使用者呼叫配置了伺服器端金鑰的服務；公開服務前，應限制端點為管理者設定的可信任清單，且不可將伺服器金鑰轉送至請求者指定的主機。
- 對外提供服務前，還需設置身份驗證、HTTPS、適當的來源存取控制與速率限制。

## 儲存與清除

專案與音訊快取預設留在目前瀏覽器的 `AudioScribeStudioDB` IndexedDB。若瀏覽器不支援 IndexedDB，專案摘要會退回 `audioscribe_projects` localStorage，最多保留 30 筆。清除瀏覽器網站資料會移除本機歷史專案、快取音訊與自訂設定；匯出 ZIP 可作為人工備份。

## 疑難排解

- **無法連線或 401/403**：確認選擇的平台（Google AI Studio 或 Agent Platform）與對應金鑰是否具備權限，並於設定視窗點選「隨時測試端點」。
- **413 Entity Too Large**：系統已改採原始二進位上傳與自適應 WAV 採樣率（單段 ≤ 14.4 MB）；若外部反向代理限制更嚴格，請將「音訊切割單位長度」調小（建議 3～5 分鐘）。
- **無法讀取音訊/影片**：改用瀏覽器原生支援的格式（例如 MP3、WAV、WebM），或先轉檔。
- **麥克風無法使用**：允許瀏覽器麥克風權限；除 localhost 外通常需要 HTTPS。
- **摘要、校對或翻譯遭遇配額限制**：系統會自動對暫時性 429/503 錯誤重試並依序降級模型（`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash`）。

## 更新日誌 (Changelog)

### 2026-12 — 重構波形語音偵測（VAD）短窗對齊引擎、安全性強化、自訂詞庫與 Gemini 4 Hydrogen 預設模型
- **重構核心音訊轉錄與人聲時間軸對齊架構**：
  - 於後端 `POST /api/transcribe` 導入樣本級精準 **PCM16 WAV 語音活動偵測（VAD）與短窗無損切割管線**（`detectVadAlignmentWindows` + `slicePcm16Wav`）：以 25ms RMS 動態底噪／雙門檻遲滯精準標定每段有效人聲，物理排除開頭、結尾與中段 ≥1.8 秒靜音停頓，將人聲打包為 ≤32 秒短窗，逐窗進行 `gemini-3.5-transcribe` 轉錄與 `gemini-4-hydrogen`（`ThinkingLevel.LOW`）多模態聽聲對齊，再以 `snapSegmentsToVadRegions` 貼合人聲波形邊界，從架構根源消除全片開頭與中段字幕飄移。
  - 升級瀏覽器端音訊前處理（`optimizeAudioFile` 與 `sliceAudioFile`）：統一轉為自適應採樣率 PCM16 WAV 以啟用後端 VAD，長音檔切割自動對齊 ±10 秒內的靜音谷底避免切斷詞彙；多分段長檔改於全片對齊完成後彙整所有段落生成完整摘要與章節。
  - 專案工作室標題列新增「重新辨識」快捷按鈕，既有本機專案免重新上傳即可一鍵改以最新波形短窗引擎重新對齊辨識。
- **安全性強化（鎖定官方連線端點）**：移除請求與介面可任意覆寫自訂代理端點（`x-custom-endpoint` / `customEndpoint`）的機制，所有後端 SDK 請求嚴格限制僅連線至 Google 官方端點（`generativelanguage.googleapis.com/v1beta` 與官方 `aiplatform.googleapis.com`），並新增 GCP 部署區域白名單與專案 ID 格式驗證，避免伺服器預設金鑰被導向非官方主機。
- **字幕校正後自動同步 AI 內容摘要**：套用 AI 錯字與字義修正時，預設會自動以修正後的時間軸字幕與自訂詞彙重新生成「AI 深度內容摘要」、關鍵要點、待辦清單與章節時間軸；一鍵還原也會同步復原校對前的摘要版本，並於「AI 深度內容摘要」分頁提供「依最新字幕重新同步摘要」按鈕。
- **新增轉譯前自訂詞彙功能**：在音訊上傳設定區加入「自訂詞彙／專有名詞詞庫」，支援多行／逗號分隔與 `誤聽詞 => 正確詞` 格式並自動記憶於 localStorage，轉錄時透過 `x-custom-vocabulary` 注入至語音轉錄提示詞。
- **新增轉譯後 AI 錯字與字義修正功能**：新增後端 `POST /api/proofread` 端點與前端「AI 校對與字義修正」分頁（支援每 50 句自動分批避免逾時），提供「錯別字與同音誤聽」、「錯字＋字義流暢優化」、「專有名詞詞庫嚴格對齊」三種模式、逐條差異對照、點擊時間戳播放核對、勾選套用與一鍵還原。
- **升級預設大語言模型至 `gemini-4-hydrogen`**：升級 `@google/genai` SDK 至最新版本，將校對、摘要、翻譯與轉錄備援預設模型升級為 `gemini-4-hydrogen`（搭配 `ThinkingLevel.LOW` 加速處理），配額滿或異常時自動依序降級至 `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash`。
- **更新 `README.md`**：補齊新功能說明、模型配置表、API 端點文件與版本更新日誌，便於 Git / GitHub 版本追蹤。

### 先前重要修訂
- **修復 413 Request Entity Too Large 錯誤**：改用 `application/octet-stream` 原始二進位上傳音訊片段（消除 Base64 +33% 膨脹），並依切割時長自動調整 WAV 採樣率（16kHz / 12kHz / 8kHz）與防止小檔壓縮音訊被膨脹，確保每段穩定低於 14.4 MB。
- **修復 Agent Platform 端點驗證誤報 401**：改以 `countTokens` / `generateContent` 探針驗證 API Key，避開 `models.get` 在 API Key 直連模式下回傳 401 的問題。
- **簡化 Agent Platform 設定（API Key 直連模式）**：支援僅輸入 API Key 直接連線，將選填 GCP Project ID、區域與自訂代理收合至進階選項。
- **新增自訂音訊切割分鐘數**：開放使用者在 0.5 ～ 15 分鐘之間自由設定或使用快速預設鍵調整分段單位。
- **Google AI Studio 嚴格鎖定 `v1beta` 端點與雙平台金鑰分離**：明確強制 Google AI Studio 使用 `https://generativelanguage.googleapis.com/v1beta` 與 `gemini-3.5-transcribe`，分開儲存兩平台金鑰並完全移除 API Key 前綴偵測（完整相容 `AQ...` 金鑰）。

## 授權

本儲存庫目前未提供明確的 LICENSE 檔案，因此目前沒有明確授權他人使用、修改或散布本專案。若希望採寬鬆的開源授權，建議優先考慮 **MIT License**（簡單且廣泛採用）；若也希望明確授予專利使用權，可考慮 **Apache License 2.0**。選定前請確認專案內程式碼、依賴與素材的權利狀態，並在加入對應的 `LICENSE` 檔案後再宣告授權。
