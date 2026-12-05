# 黑白棋音樂設計

雙擊 [audio-lab.html](../audio-lab.html)，按 **Start** 可直接試聽「電子放克混音」。「全關」只保留常駐底層。直行、橫列分別對應千冬和 Teto，棋盤與下方按鈕可測試落子、佔角和三種結局。

## 鋼琴試聽版本

試聽頁的「鋼琴高音部」預設為 **高音琶音跑句**。播放中改選時，高音部會在可排程的下一個小節交界換譜，低音部沿用同一份獨立譜。原版與 A、B 可從同一選單選回。若千冬第 2 軌讀到方案 B 的 `chifuyu_1` Loop，試聽頁會保留該檔案的優先順序。

- **高音琶音跑句**參考《好きな隙間》製作拆解裡的上下音區分工。用 C♯5–F6 的上行琶音、下行短句和八度重音，在第 3 拍附近展開快句，第 4 拍回到清楚的落點。節奏取捨參考 Witek 等人（2014）的鼓組實驗，其中中等切分的組別讓聽者更想跟著動。 [ABM 製作拆解](https://www.youtube.com/watch?v=kn05pDmi40c&t=11s) · [Witek 等人（2014）](https://doi.org/10.1371/journal.pone.0094446) · [高音部 MIDI](../assets/midi/chifuyu_1_piano_flourish.mid)
- **鋼琴低音部**在 D3–A3 用跟著第 2、4 拍的短雙音托住和聲。前兩小節保留 F3、A3 共同音，後兩小節用鄰近音，貝斯負責根音與最底音域。 [Berklee 鋼琴聲部配置](https://online.berklee.edu/takenote/basic-piano-voicing-techniques/) · [Yamaha 合奏鍵盤分工](https://hub.yamaha.com/keyboards/k-how-to/playing-well-with-others/) · [低音部 MIDI](../assets/midi/chifuyu_3.mid)
- **A · 短和弦**保留軍鼓和第 3 拍的短和弦，句尾只加一個較輕的雙音。編排參考《展示中毒》分軌示範的鋼琴分工與放克伴奏教材。 [ABM 製作拆解](https://www.youtube.com/watch?v=L0no8kniOQI) · [Berklee 放克鍵盤課程](https://online.berklee.edu/courses/pop-rock-keyboard) · [A 版 MIDI](../assets/midi/chifuyu_1_piano_chords.mid)
- **B · 三音回應**先用輕雙音定拍，再從第 3 拍彈三個短音。四小節沿用相同的進拍位置，依和弦調整音高。 [Yamaha 切分節奏教材](https://hub.yamaha.com/keyboards/k-how-to/mastering-syncopation/) · [B 版 MIDI](../assets/midi/chifuyu_1_piano_reply.mid)
- **原版跑句**沿用原主循環的鋼琴曲譜。各版共用同一組鋼琴取樣、混音、120 BPM 和八小節範圍。 [原版 MIDI](../assets/midi/chifuyu_1.mid)

## 調性與結構

- **暗色電子放克，D 小調、4/4、120 BPM。** 每拍 0.5 秒，十六分音符格 0.125 秒。八小節共 128 格、16 秒。前後兩段共用大鼓和踩鈸的節奏，軍鼓重音固定在第 2、4 拍。
- **Dm(add9) → B♭maj7 → Gm7 → A7(♭9)**，每小節一個和弦，前後各走一次。第 4 小節末用一個輕通鼓和貝斯短 A 接向第 5 小節。第 8 小節末的貝斯 C♯ 接下一輪的 D，前一格有輕閉鈸維持拍感。
- 貝斯負責主 riff，電吉他用三音短和弦回答，柔音短句與鋼琴在不同拍點補色。分工參考《好きな隙間》的吉他與《ヤラララ》的低頻留白，曲譜為原創。 [《好きな隙間》製作拆解](https://www.youtube.com/watch?v=kn05pDmi40c) · [《ヤラララ》製作拆解](https://www.youtube.com/watch?v=i2ImbWrMP9w)
- 貝斯在前後兩段的拍點與長短一致，大鼓的下拍提供重心，貝斯在其間接短句。用固定的軍鼓背拍與少量句尾變化維持八小節的連貫。 [Ableton 背拍示範](https://learningmusic.ableton.com/make-beats/backbeats.html) · [Ableton 貝斯樂句分析](https://learningmusic.ableton.com/make-basslines/around-the-world.html)
- 音域以下以 MIDI 60 為 C4。各軌開頭、停頓、重音與旋律都由本作曲譜決定。`audio.js` 的事件表同時供瀏覽器取樣器與 MIDI 匯出器使用。

## 鼓音色

試聽頁預設 **柔和近收鼓組**，由 Virtuosity Drums 的近收真鼓組成。**電子 808 鼓組**參考〈好きな隙間〉的電子音色，選用實機錄音的大鼓與小鼓。電子版大鼓的低頻較集中，收短尾段給貝斯留空間。小鼓以短促的雜訊起音強調背拍。播放中可切換，已預排的鼓擊播完後就會換音色。兩組共用大鼓 36 與小鼓 38 的拍點和力度，底層與音效的 36、38 也跟隨選擇。方案 B 的逐軌音檔使用檔案自帶的音色。 [取樣來源與處理](CREDITS.md#試聽頁鼓樣本)

## 16 軌與常駐底層

| 側別 / index | 角色 | 音域 | 節奏和取樣 |
|---|---|---|---|
| 千冬 0 | 柔音短句 | C♯5–F5 | 每小節一至兩個短音。Rhodes 取樣搭配短包絡與低通。 |
| 千冬 1 | 鋼琴高音部 | C♯5–F6（新版） | 高音十六分音符琶音與八度落點，後四小節換輪廓，末小節 C♯ 八度接回 D。Yamaha P200 Grand。 |
| 千冬 2 | 悶弦點拍 | A3–D4 | 每小節兩個輕短音，偏左聲道。Palm Muted Guitar。 |
| 千冬 3 | 鋼琴低音部 | D3–A3 | 第 2、4 拍各一個短雙音，低切保留貝斯的音域。Yamaha P200 Grand。 |
| 千冬 4 | 閉鈸與半開鈸 | 無固定音高 | 反拍稍重，前後兩段共用四小節的踩鈸節奏。Standard Kit 42、46。 |
| 千冬 5 | 弦樂氛圍 | E4–E5 | 長弓雙音鋪底，句尾加一個輕撥奏，共用同一個音量開關。Stereo Strings 與 Pizzicato Section。 [Vienna Symphonic Library 弦樂奏法](https://www.vsl.co.at/instruments/synchronized/orchestral-strings) |
| 千冬 6 | 人聲主旋律 | E4–D5 | 句首跟第 1 拍大鼓，第 2、4 拍後半保留兩個回應音。長笛取樣略過開頭較弱的 28 ms，搭配短淡入及低通。 |
| 千冬 7 | 人聲長和聲 | F3–D4 | 第 1、3 拍進入的兩個低音域和弦音。第 2 小節後半用 D4，與 Teto 的 B♭4 保持和聲間距。Rhodes EP 佔位。 |
| Teto 0 | 切分大鼓 | 無固定音高 | 每小節第 1 拍立住重心，其餘踢擊依同一組四小節節奏循環。遊戲端使用 Standard Kit 36，試聽頁可切換近收真鼓與 TR-808。 |
| Teto 1 | 背拍軍鼓 | 無固定音高 | 每小節第 2、4 拍重擊，第 2、6 小節的第 4 拍前各有一個輕擊。遊戲端使用 Standard Kit 38，試聽頁可切換近收真鼓與 TR-808。 |
| Teto 2 | 電貝斯 Riff | D1–A2 | 同一組短句節奏走兩遍，鋼琴跑句期間留空。第 7、8 小節各換一顆收尾音，最後的 C♯2 上行到下一輪的 D2。Fingered Bass 加平行飽和。 |
| Teto 3 | 電鋼琴短和弦 | E3–F4 | 第 2、3 拍的短和弦。Rhodes EP。 |
| Teto 4 | 通鼓過門 | 無固定音高 | 第 2、6 小節各有兩顆填鼓，第 4 小節尾端用一擊輕通鼓做記號。Standard Kit 45、50。 |
| Teto 5 | 清音吉他切分 | A3–A4 | 每小節三次短和弦切分。Clean Guitar 多音高取樣。 |
| Teto 6 | 人聲節奏短句 | G3–G4 | 每小節四個切分音節。Pizzicato Section 佔位。 |
| Teto 7 | 人聲 Hook | B♭3–B♭4 | 四音短句在每小節換尾音。Rhodes EP 佔位。 |
| 底層 | 電鋼琴與鼓組 | G2–B♭3 / 無固定音高 | 低力度雙音、大鼓、鼓邊與循環尾端的輕閉鈸，所有軌關閉時維持拍點。 |

## 混音

大鼓和貝斯置中。貝斯保留取樣乾聲，平行疊入經高通、飽和和低通的中低頻，增加撥弦輪廓。清音吉他稍偏右，以 240 Hz 高通讓出貝斯空間，3.3 kHz 低通柔化起音。柔音短句的 1.9 kHz 低通收掉尖銳高頻。方案 B 的貝斯 Loop 沿用 DAW 音色，再經同軌的音量、濾波與聲像。

各音先套起音和釋音包絡，再經高通、低通、聲像與軌道音量。重音用 MIDI 力度保留動態，聲部以長短音與休止錯開。全輸出匯入 compressor（−17 dB 門限、5:1、4 ms attack、120 ms release），再經軟限幅曲線與 0–1 主音量。WaveShaper 的最大數位樣本幅度低於 0.89。

## 排程和 API

- 使用者手勢內呼叫 `init(onProgress)`。它會啟動或恢復 AudioContext，解碼所有打包的取樣、Loop 與人聲。`start()` 建立一次全域時間原點，間隔約 20 ms 檢查，預排 175 ms 的十六分音符事件。
- 每個事件的時間為 `origin + step × 0.125`。程式音軌即使靜音也預排事件，讓使用者在最近一格調高 gain 時能接上正在走的樂句。MIDI 與引擎共用拍長 500,000 微秒，逐軌替換音檔共用同一個起點和八小節週期。非零音量約 85 ms 漸變，靜音在下一格起用約一拍降至零。相同 level 重覆呼叫不會重排包絡。
- 切到背景時暫停 AudioContext，回到前景後在原本的拍點相位續播。如果系統讓排程落後，會跳過過期格子，以同一個時間原點繼續。`onBeat` 使用 `getOutputTimestamp()` 估計出聲，瀏覽器不提供時以輸出延遲作估算。主執行緒若正被長任務阻塞，畫面回呼會延後，已排程的聲音仍按音訊時鐘播放。
- `onBeat` 與 `getState()` 的小節和拍均從 1 起算，試聽頁顯示循環內的第 1–8 小節。`getState().sources` 依側別回報 `loop`、`vocal` 或 `pattern`。`nextBeatTime()` 回報可用於排程的下一個四分音符時間。`stop()` 也能中斷結局，並結束該次 `playEnding()` 的 Promise。

錯開主執行緒和音訊時鐘的做法參考 GitHub 上的節拍器與 game-audio 技能，背景暫停和輸出時間估算依 Web Audio API 行為設計。[Chris Wilson 的排程說明](https://web.dev/articles/audio-scheduling) · [GitHub 節拍器程式](https://github.com/cwilso/metronome/blob/main/js/metronome.js) · [GitHub game-audio 技能](https://github.com/PlayableIntelligence/game-creator/blob/main/skills/game-audio/SKILL.md) · [W3C Web Audio API](https://www.w3.org/TR/webaudio/)

## 音效

- **落子與翻子**。落子音起在下一個十六分格。列與行決定 D 小調內的級數，末小節可用升七音 C♯。千冬用短音 Rhodes，Teto 用悶音吉他。翻子用當下的和弦琶音，每次最多 12 個翻子音。同格最多接受三次落子以控制重疊音量。
- **佔角**。下一小節播一小節過門，千冬用長笛與短音 Rhodes，Teto 用 Rhodes、清音電吉他和通鼓。短句以 A 為主，B♭ 做短促的半音張力。每側同一小節合併重複觸發。提供對應的人聲 MIDI，供日後替換長笛或 Rhodes 短句。
- **結局**。下一小節切入兩小節 outro。千冬用 Gm7 → Dm(add9) 收束，Teto 用 A7(♭9) → Dm 配鼓、貝斯和清音吉他短和弦，平手由 B♭maj7 → Dm(add9) 的鋼琴、長笛和 Rhodes 交答。原主循環在切點前淡出，outro 播完停止並 resolve。

## 打包與整合

在專案根目錄執行 `node tools/build-samples.js`。腳本只讀 `assets/samples/`、`assets/vocals/` 和 `assets/loops/` 的 `.wav`、`.ogg`、`.mp3`，以 Base64 產出 `js/samples-data.js`。此版有 50 個取樣，打包約 6.17 MB。`node tools/build-samples.js --midi` 會從引擎的曲譜產生 16 個音軌 MIDI、4 個短句人聲 MIDI、2 個完整過門 MIDI、3 個完整結局 MIDI，以及 3 個鋼琴試聽版本 MIDI。

遊戲端整合時，依序以一般 `<script src>` 載入 `js/samples-data.js`、`js/audio.js`，再從使用者按鈕事件呼叫 `GameAudio.init()`。試聽頁已包含這個順序。引擎以 `decodeAudioData()` 解碼資料，開啟時無網路請求。原始取樣授權及檔名表在 [CREDITS.md](CREDITS.md)。

試聽頁另外載入 `js/preview-drums-data.js`，由 `node tools/build-samples.js --preview-drums` 從 `assets/preview-drums/` 打包。這份資料在試聽頁記憶體中提供 `tightkit`（柔和近收）與 `kit`（電子 808）的大鼓及小鼓。試聽頁用電子 808 取代原版鼓組的選項。

## 方案 B 製作規格

1. 以 **120 BPM、4/4、D 小調、Dm(add9) → B♭maj7 → Gm7 → A7(♭9)** 建立 DAW 專案。匯入所選 MIDI。人聲的 index 6、7 對應 `*_vox_0.mid`、`*_vox_1.mid`，其他軌依 `side_index.mid` 命名。`teto_2.mid` 為貝斯 riff，`teto_5.mid` 為清音吉他切分。MIDI 保留音符與力度，飽和與濾波可以在 DAW 重建。
2. 從第 1 小節第 1 拍起，匯出第 1–8 小節共 **16 秒**。推薦 PCM WAV 44.1 kHz、16 或 24 bit，單軌可用 mono 或 stereo。保留檔案開頭本來的休止，避免 master limiter、正規化與太長的殘響。尾音在第 9 小節開始前收好。舊版四小節音檔請依新版曲譜重新匯出。MP3 或 Ogg 也可讀取，精確對齊以 WAV 為準。
3. 放進 `assets/loops/`，使用 `chifuyu_0.wav` 至 `chifuyu_7.wav` 或 `teto_0.wav` 至 `teto_7.wav`，再重新打包。每軌優先順序為 **Loop 檔 → 人聲 WAV → 程式彈奏**。例如 `chifuyu_6.wav` 會優先於 `chifuyu_vox_0.wav`。輸入過長會裁切，過短會補靜音，並在 Console 顯示警告。裁切或補靜音保留開頭的位置，不拉伸節奏。
4. 重開試聽頁，按 Start，查看那一軌的來源標示。全部剩餘軌仍按原設定播放。人聲檔名和渲染範圍見 [人聲渲染指南](vocal-rendering-guide.md)。

千冬 `chifuyu_3` 為鋼琴低音部，`chifuyu_5` 為合併弦樂。匯入弦樂 MIDI 後，可用兩個 MIDI 聲道分配長弓和撥奏，再合成一份八小節的 `chifuyu_5.wav`。如已有舊版這兩軌的 WAV，請依新版用途重新匯出。 [合併弦樂 MIDI](../assets/midi/chifuyu_5.mid)

## 已知限制

方案 B 仰賴匯入檔案自帶正確的 BPM、調性、前導休止和拍點。程式能校正總長度，無法判斷檔案內部的拍點是否已偏移。匯出的人聲若有較早的子音起頭，要以整個小節為範圍渲染，避免匯出工具裁掉前導。暫未製作任何人聲 WAV，公開提供前請依輸出與聲庫條款確認授權。

## 驗證紀錄

逐份解析 25 份 MIDI，確認 16 軌主循環均為八小節，佔角和結局維持原有小節數。後段編曲更新後，核對五個變更聲部的 MIDI 與曲譜，並用模擬音訊時鐘驗證第 4 → 5 與第 8 → 1 小節的接點、第 5–8 小節的落子音、逐軌替換優先順序及 16 秒對齊。瀏覽器實際出聲與峰值量測待試聽。

鋼琴拍點調整後，核對了 78 個鋼琴音符的音高、時間和力度。模擬排程包含 50 ms 的主執行緒停頓，驗證連續兩輪的鋼琴事件均有排入。

千冬兩軌調整後，核對了 24 個主旋律音與 16 個長和聲音的和弦歸屬、與 Teto 並行的音程，以及兩份 MIDI 的音符與八小節長度。

兩種鋼琴試聽版本均已核對 MIDI 與曲譜。模擬排程驗證了播放中的小節切換、已預排下一小節時延至再下一小節，以及方案 B 覆蓋鋼琴時的優先順序。建立備份時，備份內的 25 份原 MIDI 均逐檔核對。

新增副鋼琴與合併弦樂後，核對了兩份 MIDI 的音符、聲道與長度。模擬排程確認長弓與撥奏共用音量，新副部在切換主部時維持原拍點，兩條軌也都能個別使用方案 B。

高低音分部更新後，核對了新版高音部 78 個音與低音部 32 個音的音高、力度和拍點。模擬排程確認從高音琶音跑句切換到其他版本時，低音部持續依原拍點播放。

電子 808 與柔和近收版經過音軌濾波與包絡後，前 40 ms 的平均能量相差不到 0.3 dB。大鼓和小鼓仍使用相同的拍點與力度，踩鈸沿用原取樣。




