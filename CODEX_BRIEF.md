# 任務：黑白棋網頁遊戲的音樂研究與音訊引擎

## 專案背景

這是一個「玩家 vs AI」的黑白棋（Othello）網頁作業，主題是**花隈千冬（Chifuyu）vs 重音テト（Teto）**。互動概念參考 Incredibox：疊加音軌，所有聲音永遠同步在拍子上。

核心設定：**棋盤就是混音台**
- 8 個**直行（column 0–7）**是千冬的 8 條音軌。千冬的歌手排在棋盤上方，一人對齊一個直行。
- 8 個**橫列（row 0–7）**是 Teto 的 8 條音軌。Teto 的歌手排在棋盤左側，一人對齊一個橫列。
- 遊戲端會依照局勢（例如某個直行裡千冬的棋子比 Teto 多）呼叫 `setTrackLevel`，開關或調整各軌音量。這個算法由遊戲端負責，**你只負責把聲音做好**。

另一位開發者正在平行製作棋盤規則、UI 和 AI，最後會把你的引擎整合進去。

## 你的範圍

**只做音樂與音訊引擎。** 不要建立或修改 `index.html`、`src/` 底下任何檔案、`package.json`、`vite.config.js`、`scripts/`、`tests/` 等其他檔案。

> 專案更新：遊戲本體已改成 Vite + Three.js（原始碼在 `src/`），並用 `node scripts/offline.mjs` 打包成單一 HTML。**你的交付方式不變**：`js/samples-data.js` 和 `js/audio.js` 仍然是 classic script、掛在 `window.GameAudio`；打包腳本會自動把它們內嵌進單檔版。`audio-lab.html` 仍是獨立頁面，雙擊用 `file://` 開要能運作。

### 交付物

| 檔案 | 內容 |
|---|---|
| `js/audio.js` | 音訊引擎 |
| `audio-lab.html` | 獨立的試聽與測試頁 |
| `assets/samples/` | 樂器取樣原始檔（wav/ogg/mp3） |
| `assets/vocals/` | 人聲原始檔放這裡（由使用者提供，你先放佔位檔） |
| `assets/midi/` | **全部 16 軌**加上 bonus/結局的 MIDI 檔：人聲軌給使用者匯入 Synthesizer V 用，樂器軌給方案 B 匯入 DAW 用 |
| `assets/loops/` | 方案 B 用：整軌 loop 音檔放這裡（使用者提供，可以是空的） |
| `tools/build-samples.(js\|py)` | 打包腳本：把 `assets/` 裡的音檔轉成 base64，輸出 `js/samples-data.js` |
| `js/samples-data.js` | 打包後的音訊資料（腳本產生） |
| `docs/audio-design.md` | 音樂研究與設計文件 |
| `docs/vocal-rendering-guide.md` | 給使用者的人聲製作步驟說明 |
| `docs/CREDITS.md` | 所有取樣的來源與授權 |

## 前置任務：下載聲庫到 `VOICE/`

使用者請你先把製作人聲需要的編輯器和聲庫下載好，放在專案根目錄的 `VOICE/` 資料夾並分類。

### 要下載的東西

| 項目 | 用途 | 官方來源 |
|---|---|---|
| Synthesizer V Studio Basic（免費版編輯器，Windows） | 算人聲用 | Dreamtonics 官方：https://resource.dreamtonics.com/download/ 或 https://dreamtonics.com/download-free-trials |
| 重音テト Synthesizer V **Lite** 聲庫 | Teto 側人聲（主要） | 同上，Dreamtonics 官方資源頁 |
| 花隈千冬 Synthesizer V **Lite** 聲庫 | 千冬側人聲 | 同上，Dreamtonics 官方資源頁 |
| 重音テト UTAU 聲庫（備案） | SynthV 不能用時的替代 | 官方站 https://kasaneteto.jp |
| OpenUtau（備案） | 搭配 UTAU 聲庫的編輯器 | 官方 GitHub Releases（stakira/OpenUtau） |

### 資料夾結構

```
VOICE/
├── README.md                  ← 下載清單（見下方要求）
├── editors/
│   ├── synthv-studio-basic/
│   └── openutau/              ← 備案
├── teto/
│   ├── synthv-lite/
│   └── utau/                  ← 備案
├── chifuyu/
│   └── synthv-lite/
└── terms/                     ← 每個聲庫和編輯器的使用條款（存成文字或 PDF）
```

### 規則

1. **只從官方來源下載**（上表的網域，或從官方頁面直接連過去的下載點）。不可以用第三方鏡像、網盤、論壇轉載。
2. **遇到以下情況就停下來，回報給使用者**，不要自己處理：
   - 需要登入、註冊帳號、填個人資料
   - 需要勾選同意條款才能下載
   - 官方清單裡**找不到花隈千冬或重音テト的 Lite 版** → 回報實際找到哪些 Lite 聲庫，**不要自行換成別的聲庫**
3. **只下載，不安裝也不執行安裝檔**。安裝過程需要同意授權條款，要由使用者本人操作。
4. 每個項目的使用條款都要存一份到 `VOICE/terms/`。
5. `VOICE/README.md` 要列出每個檔案的：檔名、來源網址、版本、下載日期、檔案大小、SHA-256、授權重點摘要（能不能用在非商業作業、是否需要署名及署名格式），以及**給使用者的安裝步驟**（裝編輯器 → 匯入聲庫 → 確認可以發聲）。
6. **`VOICE/` 不屬於作業交付內容**：聲庫和編輯器的條款通常禁止再散佈，打包作業時必須排除這個資料夾。請在 `VOICE/README.md` 開頭醒目註明，並加一個 `.gitignore` 排除 `VOICE/`。
7. 打包腳本（`tools/build-samples`）**絕對不可以**讀取 `VOICE/` 裡的任何東西。遊戲只會用到使用者算好、放進 `assets/vocals/` 的 WAV。

## 音色方針（重要）

使用者**不要**「方波、正弦波」那種很電子嗶嗶聲、像 8-bit 的聲音。整體要聽起來像真正製作過的 J-pop / Vocaloid 風格歌曲。

- **主要樂器一律使用真實取樣**：鋼琴、電鋼琴、貝斯、吉他、弦樂、鐘琴、真實鼓組 one-shot 等。
  - 來源必須是**授權明確、允許再散佈**的素材，例如 CC0，或 CC-BY 這類只要署名的授權。可以考慮 FluidR3 GM / MusyngKite SoundFont 的單音取樣，以及 CC0 鼓組取樣。
  - 每個檔案的來源網址、作者、授權都要記錄在 `docs/CREDITS.md`。授權不清楚的素材**不准用**。
  - 樂器可以用「多音高取樣 + 移調」的方式來彈奏旋律。
- **Web Audio 合成只能當輔助**：例如濾波掃頻、noise riser、reverb（可以用程式產生 impulse response），或是疊在取樣下面的 supersaw pad。**不可以拿純 oscillator 當主要樂器。**
- **人聲**用兩個 Synthesizer V Lite 免費聲庫，由使用者自己算出 WAV：
  - Teto 側：重音テト（Synthesizer V Lite）
  - 千冬側：花隈千冬（Synthesizer V Lite）
- **總大小**：打包後的 `js/samples-data.js` 盡量控制在 8 MB 以內（取樣可以用 ogg/mp3 壓縮，並裁掉多餘的尾音）。

## 硬性限制

- **雙擊 HTML 檔、用 `file://` 開啟時必須能正常運作**（助教會直接打開檔案）：
  - 瀏覽器在 `file://` 下會擋 `fetch` / XHR 讀本機音檔，所以**所有音訊都要經過打包腳本轉成 base64**，寫進 `js/samples-data.js`，執行時再用 `decodeAudioData` 解碼。
  - 不要用 ES modules（`type="module"` 在 `file://` 下會被 CORS 擋掉）。用一般 `<script src>` 載入，引擎掛在 `window.GameAudio`。
  - **不要命名成 `Audio`**，它會蓋掉瀏覽器內建的 `window.Audio`。
- 執行時不使用任何外部函式庫（包括 Tone.js），也不從網路載入任何東西。
- **版權**：所有旋律、節奏、和弦編排都必須原創，不可以使用或模仿現有歌曲的旋律（包括任何 Teto 或千冬的知名曲目）。
- AudioContext 必須在使用者手勢之後才啟動（瀏覽器的 autoplay 政策）。
- 目標瀏覽器：最新版 Chrome / Edge，Firefox 盡量支援。
- 試聽頁 console 不可以有任何錯誤。

## 音樂設計要求

### 讓任何組合都好聽（最重要）

16 軌可能以**任意組合**同時播放，從只開 1 軌到全開都有可能，每一種都要和諧、不糊。

- 全部音軌使用**同一個調性、同一組和弦進行、同一個 loop 長度**（建議 4 小節，每小節一個和弦；調性和進行由你研究決定，並在文件中說明理由）。
- 建議 BPM 約 110–128，由你決定。決定之後，人聲 MIDI 也要用同一個 BPM。
- **頻段與角色分工**：
  - **千冬（直行）**：明亮、清透、偏高音域，有「冬天、閃亮」的感覺。可以參考的角色有：鐘琴/音樂盒、鋼琴高音琶音、吉他 arpeggio、弦樂 pizzicato、hi-hat/shaker、pad、**千冬人聲主旋律切片**、**千冬和聲（ooh/aah）**。
  - **Teto（橫列）**：有 groove、偏低中音域、比較有衝勁。可以參考的角色有：大鼓、軍鼓/拍手、貝斯、電鋼琴或吉他的和弦刷奏、tom/打擊、反拍元素、**Teto 人聲切片（節奏型短句）**、**Teto 人聲 hook**。
  - 實際的 16 軌編排由你決定，但**每側建議 2 條人聲軌**，其他是樂器軌。每一軌都要有清楚的定位，並在文件中列表說明：index → 角色 → 音域 → 節奏型 → 使用的取樣。
- **常駐底層（bed）**：一條不屬於這 16 軌、永遠在播的極簡節拍或氛圍層。開局時幾乎每條軌都是平手而關閉，不能完全安靜。
- master 鏈要加 compressor/limiter，**16 軌全開再加上落子音效時不可以爆音（clipping）**。

### 人聲工作流程

你沒辦法產生人聲，但要把流程鋪好，讓使用者只需要「匯入 MIDI、填歌詞、按匯出」：

1. 每條人聲軌產生一個 `.mid` 檔放在 `assets/midi/`，包含正確的 BPM 和拍號，從第 1 小節第 1 拍開始，長度剛好等於一個 loop。
2. 另外準備 bonus（佔角）和結局要用的人聲短句 MIDI，兩側各一份。
3. `docs/vocal-rendering-guide.md` 要寫清楚：
   - 每個 MIDI 對應哪個聲庫、建議歌詞（用平假名，例如「あ」「ら」「て・と」這類短音節；不可以用現有歌曲的歌詞）
   - 在 Synthesizer V Studio Basic 中的操作步驟：匯入 MIDI → 確認 BPM → 選聲庫 → 填歌詞 → 匯出 WAV
   - 匯出設定：取樣率、從第 1 小節開始、不要多餘的尾巴，或寫明引擎會自動裁切
   - 檔名規則（例如 `chifuyu_vox_0.wav`、`teto_vox_1.wav`、`teto_bonus.wav`），以及放進 `assets/vocals/` 後要執行哪個打包指令
4. **在使用者提供 WAV 之前，引擎要能用佔位音運作**：用取樣樂器彈奏同一條旋律當替身，檔案到位後自動換成人聲，不需要改程式。
5. 人聲 loop 的播放要以小節為單位對齊全域時間軸。

### 主方案 A 與替代方案 B

- **方案 A（主方案，先做這個）**：取樣音色 + 程式寫譜。每軌的音符資料寫在程式裡，由引擎用取樣即時彈奏，上面的要求都是針對 A。
- **方案 B（替代方案，引擎要預先支援）**：使用者之後可能用 DAW（BandLab、LMMS 等）自己編曲，把某幾軌甚至全部 16 軌輸出成整段 loop 音檔，取代程式彈奏的版本。

引擎的設計要讓 B 可以**逐軌替換、不用改程式**：
1. 每一軌的聲音來源有三種，優先順序如下：
   1. `assets/loops/` 裡有對應檔案（例如 `chifuyu_2.wav`、`teto_5.wav`）→ 播放整段 loop 音檔
   2. 人聲軌在 `assets/vocals/` 裡有檔案 → 播放人聲
   3. 都沒有 → 方案 A 的程式寫譜 + 取樣彈奏
2. 換句話說，人聲機制就是 B 的特例，請用同一套「loop 音檔覆蓋」邏輯實作，不要寫兩套。
3. loop 音檔一律以小節為單位對齊全域時間軸；長度不符合 loop 長度時，自動裁切或補靜音，並在 console 印出警告（不是 error）。
4. 全部 16 軌都要輸出 MIDI 到 `assets/midi/`，讓使用者在 DAW 裡可以直接拿同一份音符重新編曲，確保和其他軌和諧。
5. `docs/audio-design.md` 加一節「方案 B 製作規格」：BPM、調性、和弦進行、loop 長度（小節數與秒數）、取樣率、檔名規則、匯出注意事項（從第 1 小節開始、不要加 master 效果、尾音如何處理等）。
6. 試聽頁每一軌要標示目前的來源是「Loop 檔」「人聲」還是「程式彈奏」。

### 同步

- 用 **lookahead scheduler**（例如每約 25ms 檢查一次，往前排程約 100–200ms 的音符），以 16 分音符為最小格，所有音符都排在 `AudioContext.currentTime` 時間軸上。
- 主執行緒偶爾被 UI 動畫佔用 50ms 以內時，不可以掉拍或走拍。
- 音軌開啟時從下一拍（或下一個 16 分音符格）開始淡入；關閉時用約 1 拍的時間淡出。不可以有爆音（click/pop）。
- 開關音軌後，loop 位置仍然對齊全域時間軸。像 Incredibox 一樣，加入時直接接在目前的小節位置，而不是從頭開始播。

## API 規格（必須完全遵守，遊戲端會照這個呼叫）

```js
window.GameAudio = {
  // 必須在使用者點擊之後呼叫；建立 AudioContext 並解碼全部取樣。
  // 解碼完成後 resolve；onProgress(0~1) 可以拿來顯示載入進度
  init(onProgress?): Promise<void>,

  start(): void,        // 開始播放（bed + 目前 level > 0 的音軌）
  stop(): void,         // 停止所有聲音

  // side: 'chifuyu' | 'teto'；index: 0–7；level: 0–1（0 = 靜音，1 = 全音量）
  // 平滑過渡；同一個值重複呼叫要冪等，而且不能出現雜音
  setTrackLevel(side, index, level): void,

  // 一次設定全部 16 軌：{ chifuyu: number[8], teto: number[8] }
  setAllLevels(levels): void,

  // 落子音效：量化到下一個 16 分音符格
  // 落子音的音高由 row/col 對應到調內音階；
  // flips = 翻子數，播放對應數量的琶音音符（上限約 12 顆，太多就加快或略過部分）
  // 兩側的音色要能清楚分辨（例如千冬用鐘琴，Teto 用 pluck 吉他或電鋼琴）
  onMove({ side, row, col, flips }): void,

  // 佔角 bonus：1–2 小節的特殊 fill（可以帶人聲短句），量化到下一小節
  onCorner(side): void,

  // 結局：winner = 'chifuyu' | 'teto' | 'draw'，播 2–4 小節的 outro 後停止
  // 回傳 Promise，在 outro 結束時 resolve
  playEnding(winner): Promise<void>,

  // 每一拍呼叫一次 cb({ beat, bar, time })，讓 UI 動畫跟拍
  // 呼叫時間要盡量貼近該拍的實際發聲時間（誤差 < 30ms）
  // 回傳 unsubscribe 函式
  onBeat(cb): () => void,

  // 下一拍的時間，讓 AI 的落子對齊拍點
  nextBeatTime(): { audioTime: number, msFromNow: number },

  setMasterVolume(v): void,   // 0–1
  getState(): object,         // 除錯用：bpm、目前 bar/beat、16 軌 level、每軌來源（loop / vocal / pattern）
};
```

如果你認為某個介面設計有問題，**不要直接改簽名**。照原樣實作，然後在最後的回報中提出建議。

## `audio-lab.html` 試聽頁需求

- 一個「Start」按鈕（處理 autoplay 政策），並顯示取樣載入進度
- 版面模擬遊戲：中央放一個 8×8 的格子示意，**上方 8 個千冬軌開關**（對齊直行），**左側 8 個 Teto 軌開關**（對齊橫列），每個開關附音量滑桿，並標示該軌的角色名稱（例如「鐘琴」「Bass」「人聲」）
- 「全開」「全關」「隨機組合」按鈕（用來測試任意組合都好聽）
- 模擬落子：點棋盤格子會觸發 `onMove`，可以選 side，flips 數量隨機或可調
- `onCorner` 測試按鈕（兩側各一個）、`playEnding` 測試按鈕（三種結果）
- 跟拍的視覺指示（用 `onBeat` 讓燈閃）、顯示 BPM 與目前小節/拍
- 每條人聲軌要標示目前是「人聲」還是「佔位」
- 樣式簡單即可。千冬先用冷色系佔位色（例如 #8EC5E8），Teto 用紅色（#D9333F 附近）

## `docs/audio-design.md` 內容

1. 調性、和弦進行、BPM、loop 長度的選擇與理由
2. 16 軌加 bed 的總表：index、角色、音域、節奏型、使用的取樣或處理方式
3. 如何避免糊在一起：頻段分配、節奏錯開、音量平衡策略
4. scheduler 的設計與同步做法
5. 落子、翻子、bonus、結局音效的設計
6. 取樣打包流程與檔案大小
7. 已知限制與後續可以改進的地方

## 驗收標準

- [ ] 執行打包腳本後，在 Chrome 中直接雙擊打開 `audio-lab.html` 就能運作，console 沒有錯誤
- [ ] 聽起來是真實樂器的質感，不是方波或正弦波的 8-bit 音色
- [ ] 16 軌任意組合（包括全開）都和諧，沒有爆音
- [ ] 反覆快速開關音軌不會走拍，也不會有 click/pop
- [ ] 快速連續觸發 `onMove`（例如 1 秒 10 次）不會卡頓或爆音
- [ ] 分頁切到背景再切回來，節奏仍然正確（可以接受背景時暫停，但回來後要能恢復同步）
- [ ] 沒有人聲 WAV 時用佔位音運作；放入 WAV 並重新打包後自動換成人聲
- [ ] 在 `assets/loops/` 放入任一軌的 loop 檔並重新打包後，該軌自動改播 loop 檔，而且和其他軌同步（請自己用程式產生一個測試用 loop 檔來驗證，驗證完再刪掉）
- [ ] `assets/midi/` 裡有全部 16 軌和 bonus/結局的 MIDI
- [ ] 所有取樣都在 `docs/CREDITS.md` 中列出來源與授權
- [ ] API 完全符合上方規格

## 完成後請回報

1. 做了什麼（簡短摘要），包括 `VOICE/` 下載了哪些、哪些因為需要登入或同意條款而停下來
2. 16 軌最終編排表（或指向文件裡的位置）
3. 使用者接下來要做的事：要算哪幾段人聲、怎麼打包
4. 偏離規格的地方，以及對介面的建議
5. 已知問題、還沒測過的地方
