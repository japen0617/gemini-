# AudioScribe & Subtitle Studio

AudioScribe & Subtitle Studio 是一個以 React、Vite、Express 與 Google Gemini（**Gemini Transcribe 1** 主引擎 ＋ **Gemini 3.5 Transcribe + VAD** 備援 ＋ **Gemini 4 Hydrogen**）建立的瀏覽器語音轉錄與字幕工作室。它可以將音訊或影片轉成精準逐字稿、時間軸 SRT/VTT 字幕、AI 深度摘要與多語言翻譯，並提供**轉譯前自訂詞彙提示**與**轉譯後大語言模型錯字與字義修正**，支援匯出常見字幕及完整報告套件。

## 核心功能

- **多元音訊與視訊輸入**：支援上傳本機音檔、瀏覽器即時麥克風錄音（含波形視覺化）與內建範例音訊。
- **MP4 / MOV 純音軌自動抽取**：支援 MP3、WAV、M4A、AAC、OGG、FLAC、WebM、MP4、MOV、M4V，影片檔案會先在瀏覽器剝離影像僅保留純音訊以大幅縮減體積。
- **自訂音訊切割單位（0.5 ～ 15 分鐘）**：可自由挑選預設分段（1 / 2 / 3 / 5 / 10 / 15 分鐘）或自訂分鐘數，系統採用原始二進位上傳（`application/octet-stream`）與自適應單聲道 WAV 採樣率（16kHz / 12kHz / 8kHz），確保單段皆低於 14.4 MB，徹底避免 `413 Request Entity Too Large` 錯誤並無縫對齊時間軸。
- **Gemini Transcribe 1 原生逐字時間軸主引擎**：Google AI Studio 模式下優先透過 `v1beta` Interactions API 呼叫 **`gemini-transcribe-1`**（啟用 `verbatim` 模式、逐字時間戳 `timestamp_granularities: ['word']`、15 分鐘內說話者分離 `diarization_mode: 'speaker'` 與原生最高 1,000 筆 `custom_vocabulary` 詞庫），單次請求即可取得每個詞彙的毫秒級起訖時間，直接於後端組裝自然斷句的廣播級 SRT 字幕，徹底消除開頭與中段累積飄移並大幅減少 API 呼叫次數。
- **波形語音偵測（VAD）短窗對齊備援引擎**：完整保留既有 PCM16 WAV 25ms 動態底噪／雙門檻遲滯 VAD 短窗切割管線（自動排除 ≥1.8 秒靜音並將有效人聲打包為 ≤32 秒樣本級短窗），逐窗送交 **Gemini 3.5 Transcribe**（或 Agent Platform 的 `gemini-3.5-transcribe-preview`）與 **Gemini 4 Hydrogen** 多模態聽聲對齊並貼合人聲邊界；當主引擎暫時不可用、未回傳逐字時間戳或切換至 Agent Platform 模式時自動無縫接手。
- **轉譯前自訂詞彙／專有名詞詞庫**：在開始轉譯前可預先輸入專有名詞、人名、英文縮寫或「`誤聽詞 => 正確詞`」對照表（自動記憶於本機），主引擎原生注入 `custom_vocabulary` 並支援確定性詞彙替換，備援引擎則注入轉錄提示詞。
- **轉譯後 AI 錯字與字義修正工作室**：支援將逐字稿與字幕送交預設的 **Gemini 4 Hydrogen** 大語言模型進行三種模式校對（錯別字與同音誤聽、錯字＋字義流暢優化、專有名詞詞庫嚴格對齊），提供逐句 Diff 差異對照、音訊跳轉核對原聲、勾選式套用與**一鍵還原至校對前版本**。
- **雙平台獨立金鑰與端點管理**：
  - **Google AI Studio**：嚴格限定使用 `https://generativelanguage.googleapis.com/v1beta` 主端點，優先採用 `gemini-transcribe-1`（Interactions API），自動備援 `gemini-3.5-transcribe` + VAD 短窗管線。
  - **Agent Platform / Vertex AI**：支援 API Key 直連模式（Express Mode），僅輸入 API Key 即可連線至官方 `aiplatform.googleapis.com`（GCP Project ID 與合法部署區域皆收合於選填進階選項），採用 `gemini-3.5-transcribe-preview` + VAD 短窗管線。
  - Google AI Studio 與 Agent Platform 的 API Key 完全分開儲存，且不做金鑰前綴猜測（全面相容 `AQ...` 與各類金鑰格式）。
- **智慧 5 層模型降級與節流復原機制（Waterfall Cascade）**：文字校對、AI 摘要、多語言翻譯與轉錄備援預設優先使用 **`gemini-4-hydrogen`**，若遇到配額上限（429）或高負載（503），依序自動降級至 `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` → **`gemini-3.5-flash-lite`**（超低延遲保底）；末層遇到暫時性 503/429 會自動進行退避重試與配額視窗冷卻輪替，不輕易中斷長任務。
- **非同步分批上下文多語言翻譯與多元匯出**：支援翻譯成繁體中文（含正體轉換）、簡體中文、英文、日文、韓文、西班牙文、法文、德文、越南文、印尼文；長影片採每批 90 句精簡格式、前後文連貫與自訂詞庫提示循序節流翻譯並於介面顯示即時批次進度條，並支援單一或一鍵打包匯出 SRT、雙語 SRT、WebVTT、TXT、Markdown、JSON 與 ZIP。
- **本機離線專案保存**：專案資料與音訊快取儲存在瀏覽器 IndexedDB（不支援時自動退回 localStorage）。

## 模型配置總覽

| 任務類型 | Google AI Studio (`v1beta`) | Agent Platform (`aiplatform`) | 備援／配額滿自動降級順序 |
| --- | --- | --- | --- |
| 語音轉錄主引擎 | `gemini-transcribe-1`（Interactions API 原生逐字時間戳） | `gemini-3.5-transcribe-preview` + VAD 短窗 | 自動切換 `gemini-3.5-transcribe` + VAD 短窗 → 預設 LLM 降級鏈 |
| 錯字與字義修正（預設 LLM） | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite` |
| AI 摘要與章節分析 | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite` |
| 多語言字幕翻譯 | `gemini-4-hydrogen` | `gemini-4-hydrogen` | `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite` |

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
| `POST` | `/api/transcribe-job` | 非同步提交音訊轉錄任務（立即回傳 `202 Accepted` 與 `jobId`，防止長音檔或備援流程觸發反向代理 502/504 逾時） |
| `GET` | `/api/transcribe-job/:jobId` | 輪詢非同步轉錄任務的即時階段狀態與最終字幕／摘要結果 |
| `POST` | `/api/transcribe` | 同步轉錄音訊並產生字幕與摘要（向下相容；支援 `application/octet-stream` 原始二進位上傳與 JSON，支援 `x-custom-vocabulary` 詞庫標頭） |
| `POST` | `/api/proofread` | 以預設 `gemini-4-hydrogen`（具自動降級機制）進行錯字、同音誤聽、專有名詞與字義修正並回傳結構化 Diff |
| `POST` | `/api/translate-job` | 非同步提交分批多語言字幕翻譯任務（每批 90 句含上下文連貫、詞庫提示與 503/429 節流冷卻重試，立即回傳 `202 Accepted` 與 `jobId`） |
| `GET` | `/api/translate-job/:jobId` | 輪詢非同步翻譯任務的即時批次進度與最終譯文字幕 |
| `POST` | `/api/translate-subtitles` | 同步分批翻譯字幕 segments（向下相容；預設 `gemini-4-hydrogen` 並具 5 層自動降級與遞迴切半重試） |
| `POST` | `/api/summarize-job` | 非同步提交 AI 深度內容摘要與章節分析任務（立即回傳 `202 Accepted` 與 `jobId`，避免上游高負載降級時觸發反向代理逾時） |
| `GET` | `/api/summarize-job/:jobId` | 輪詢非同步摘要任務的即時模型切換進度與最終結構化摘要結果 |
| `POST` | `/api/summarize` | 同步重新產生或深度萃取摘要與章節（向下相容；預設 `gemini-4-hydrogen` 並具 5 層自動降級至 `gemini-3.5-flash-lite`） |
| `POST` | `/api/sample-audio` | 產生或取得範例音訊 |
| `POST` | `/api/validate-key` | 驗證金鑰與目標端點連線健康度與延遲 |

自訂平台與金鑰設定透過 `x-gemini-api-key`、`x-ai-studio-key`、`x-agent-platform-key`、`x-platform-type`、`x-gcp-project-id`、`x-gcp-location` 與 `x-custom-vocabulary` headers 傳遞；所有對外連線均嚴格鎖定於官方 Google 端點。

## 金鑰與資料安全

- `.env` 不應提交至版本庫；請使用 `.env.example` 作為範本。
- 預設環境變數金鑰只在伺服器端讀取；使用者在設定視窗輸入的各平台自訂金鑰會儲存在瀏覽器 localStorage，請只在受信任的裝置使用。
- 音訊、逐字稿、詞庫與請求會送往所選 Google AI Studio 或 Vertex AI / Agent Platform 端點；請確認符合你的資料保護要求。
- 此專案沒有內建登入、使用者隔離或伺服器端資料庫；不要將服務公開給未驗證的使用者。
- **官方端點鎖定與伺服器金鑰保護**：所有後端 SDK 連線皆嚴格鎖定於 Google 官方端點（`generativelanguage.googleapis.com/v1beta` 與官方 `aiplatform.googleapis.com`，不接受外部覆寫自訂代理主機）。若請求未提供自訂 API Key，伺服器會改用環境變數 `GEMINI_API_KEY`，因此請勿讓不受信任的使用者直接呼叫已設定伺服器端金鑰的公開服務。
- 對外提供服務前，還需設置身份驗證、HTTPS、適當的來源存取控制與速率限制。

## 儲存與清除

專案與音訊快取預設留在目前瀏覽器的 `AudioScribeStudioDB` IndexedDB。若瀏覽器不支援 IndexedDB，專案摘要會退回 `audioscribe_projects` localStorage，最多保留 30 筆。清除瀏覽器網站資料會移除本機歷史專案、快取音訊與自訂設定；匯出 ZIP 可作為人工備份。

## 疑難排解

- **無法連線或 401/403**：確認選擇的平台（Google AI Studio 或 Agent Platform）與對應金鑰是否具備權限，並於設定視窗點選「隨時測試端點」。
- **413 Entity Too Large**：系統已改採原始二進位上傳與自適應 WAV 採樣率（單段 ≤ 14.4 MB）；若外部反向代理限制更嚴格，請將「音訊切割單位長度」調小（建議 3～5 分鐘）。
- **無法讀取音訊/影片**：改用瀏覽器原生支援的格式（例如 MP3、WAV、WebM），或先轉檔。
- **麥克風無法使用**：允許瀏覽器麥克風權限；除 localhost 外通常需要 HTTPS。
- **摘要、校對或翻譯遭遇配額限制或 503 高負載**：系統已內建 5 層自動降級（`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite`）、末層退避重試與 429 12 秒冷卻輪替續傳，並透過非同步任務佇列避免反向代理逾時；若所有模型同時額滿，稍候 1 分鐘再點選重試即可。

## 更新日誌 (Changelog)

### 2026-12-16 — 升級 `gemini-transcribe-1` 為主轉錄與時間軸引擎（保留 `gemini-3.5-transcribe` + VAD 短窗備援）
- **導入 `gemini-transcribe-1` 原生逐字時間軸主引擎**：
  - 於後端 `POST /api/transcribe` 優先透過 Google AI Studio `v1beta` Interactions API（`ai.interactions.create`）呼叫 `gemini-transcribe-1`，配置 `verbatim` 模式、`timestamp_granularities: ['word']`、15 分鐘內自動啟用 `diarization_mode: 'speaker'`（遇到不支援自動退回不含說話者分離重試）與原生最高 1,000 筆 `custom_vocabulary` 詞庫（自動拆解 `誤聽詞 => 正確詞` 格式並套用確定性詞彙替換）。
  - 新增 `extractWordsFromInteraction` 與 `assembleSrtSegmentsFromWords`：直接解析 `word_info` 毫秒級 `start_offset` / `end_offset` 與 UTF-8 區段索引，依說話者切換、自然語音停頓、中英句尾標點與可讀字寬直接組裝零飄移 SRT 字幕，單段音訊僅需 1 次轉錄呼叫即可完成，徹底消除中段累積飄移並大幅減少 API 呼叫次數。
- **保留 `gemini-3.5-transcribe` + PCM16 VAD 短窗對齊管線為自動備援**：當主引擎遇到配額／暫時性異常、未回傳逐字時間戳或使用者切換至 Agent Platform 模式時，無縫切換至既有波形 VAD 短窗管線，並回傳 `engineUsed` 與 `nativeWordCount` 供前端進度與專案狀態記錄。
- **修復長音檔轉錄 HTTP 502 Bad Gateway 與暫時性 503 雜訊**：新增非同步轉錄任務佇列（`POST /api/transcribe-job` 立即回傳 `202 Accepted` ＋ `GET /api/transcribe-job/:jobId` 即時輪詢進度與結果），避免長時間佔用單一 HTTP 連線觸發反向代理逾時；同時於 `server.ts` 調整 Node HTTP `keepAliveTimeout`（65s）／`headersTimeout`（70s）消除 Cloud Run GFE 連線復用競態、為 `gemini-transcribe-1` 加入 120 秒逾時保護與 3 次抖動退避重試（將已妥善處理的重試紀錄調整為一般資訊日誌避免誤報錯誤），並修正中文字幕寬度計算避免單字誤斷句。
- **修復分段轉錄摘要誤輸出預設佔位文字與高負載逾時問題**：將分段與單段轉錄階段統一與 AI 摘要解耦（移除未生成摘要時的預設佔位文案），新增非同步摘要任務端點（`POST /api/summarize-job` ＋ `GET /api/summarize-job/:jobId`）即時回報模型切換進度並避免反向代理逾時；同時於智慧降級鏈末端加入超低延遲保底模型 **`gemini-3.5-flash-lite`**（搭配 `ThinkingLevel.MINIMAL`），即使主模型暫時遇到 503 高需求尖峰也能於數秒內穩定完成繁體中文深度摘要與章節分析。
- **重構長影片多語言字幕翻譯引擎（分批上下文翻譯＋非同步進度條＋503/429 節流保底）**：將 `POST /api/translate-subtitles` 重構為每批 90 句的精簡行格式上下文連貫分批翻譯管線（循序 1 秒節流發送避免 RPM 突波），搭配 `ThinkingLevel.LOW`（降級至 `gemini-3.5-flash-lite` 自動採 `MINIMAL`）、自訂詞庫注入、首批鎖定健康模型（Sticky Model）、末層 503 退避重試與 429 12 秒冷卻跨模型輪替援救、解析異常批次自動遞迴對半切分重試，並新增非同步任務端點（`POST /api/translate-job` ＋ `GET /api/translate-job/:jobId`）於前端顯示即時批次進度條，同時徹底移除失敗時硬加上 `[語言名稱] 原文` 的假譯文佔位邏輯。
- **同步更新前端介面與文件**：更新平台狀態列、API 設定視窗、上傳頁標示、非同步轉錄／摘要／翻譯即時階段進度與單段／分段重試機制，並同步更新 `README.md`。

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
