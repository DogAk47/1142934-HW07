# 人聲渲染指南

目前的千冬與 Teto 人聲聲部以錄音樂器取樣佔位。完成一段 WAV 後即可逐軌替換。Synthesizer V Studio 1.11.2 與兩個 Lite 聲庫的安裝方式在 [VOICE 下載清單](../VOICE/README.md)。本流程也可以在相容的 Synthesizer V Studio 第 1 代編輯器中操作。

## 要算的八段

每一組音節依序對應一顆 MIDI 音符。表中的 `/` 代表換小節，空格分隔音符。主循環的人聲第 5–8 小節沿用表中第 1–4 小節的音節。先試日語音節，再視需要調整咬字和延長母音。

| MIDI | 聲庫 | 建議音節 | 匯出檔名 | 範圍 |
|---|---|---|---|---|
| [chifuyu_vox_0.mid](../assets/midi/chifuyu_vox_0.mid) | 花隈千冬 AI Lite | ら り る / ゆ ら る / ら る ら / ゆ る ら | `chifuyu_vox_0.wav` | 8 小節 / 16 秒 |
| [chifuyu_vox_1.mid](../assets/midi/chifuyu_vox_1.mid) | 花隈千冬 AI Lite | う あ / う あ / う あ / う あ | `chifuyu_vox_1.wav` | 8 小節 / 16 秒 |
| [teto_vox_0.mid](../assets/midi/teto_vox_0.mid) | 重音テト AI Lite | て と た ら / て と た と / と た て ら / て と た ら | `teto_vox_0.wav` | 8 小節 / 16 秒 |
| [teto_vox_1.mid](../assets/midi/teto_vox_1.mid) | 重音テト AI Lite | た ら ら る / と ら る ら / た ら ら る / と ら る ら | `teto_vox_1.wav` | 8 小節 / 16 秒 |
| [chifuyu_bonus.mid](../assets/midi/chifuyu_bonus.mid) | 花隈千冬 AI Lite | ら り る | `chifuyu_bonus.wav` | 1 小節 / 2 秒 |
| [teto_bonus.mid](../assets/midi/teto_bonus.mid) | 重音テト AI Lite | て と た ら | `teto_bonus.wav` | 1 小節 / 2 秒 |
| [chifuyu_ending.mid](../assets/midi/chifuyu_ending.mid) | 花隈千冬 AI Lite | ゆ ら る / り る ら | `chifuyu_ending.wav` | 2 小節 / 4 秒 |
| [teto_ending.mid](../assets/midi/teto_ending.mid) | 重音テト AI Lite | て と た ら / る り ら | `teto_ending.wav` | 2 小節 / 4 秒 |

平手結局由器樂演奏。在 DAW 可匯入 `*_arrangement.mid` 作為完整伴奏參考。Synthesizer V 每次匯入上表的一個單聲部檔。

## Synthesizer V Studio Basic 操作

1. 啟動第 1 代編輯器。將新版 `.mid` 拖進視窗，或選 **File → Import…**。每個 MIDI 開成一個專案，確認曲速 **120 BPM**、拍號 **4/4**、調性 **D 小調**、樂句起點為第 1 小節第 1 拍。 [Dreamtonics 匯入說明](https://sv1.docs.dreamtonics.com/en/synthv/basic-usage/project)
2. 在歌唱軌的聲庫欄選上表的 Lite 聲庫。逐顆音符填入平假名，按播放確認發音。雙聲道疊唱、和聲或人聲效果可留待 DAW 調整，遊戲需要單軌。
3. 在 **Render** 面板選好存放位置與單一歌唱軌，選 **WAV / Mono / 44,100 Hz / 16-bit**，輸入對應檔名並按 **Bounce to Files**。匯出前減少峰值到約 −6 dBFS，保留中間休止。 [Dreamtonics 渲染說明](https://sv1.docs.dreamtonics.com/en/synthv/basic-usage/render)
4. 如果軟體匯出時只算到最後一顆音符，或另外加了一段尾音，可在 DAW 對齊第 1 小節第 1 拍，再依表內範圍匯出。引擎也會從檔案起點裁尾或補靜音，前導子音與休止需由匯出時保留。44.1 kHz 下，八、二、一小節分別為 705,600、176,400、88,200 個取樣。
5. 把 WAV 放在 `assets/vocals/`。從專案根目錄執行 `node tools/build-samples.js`，重開 [試聽頁](../audio-lab.html) 並按 Start。使用聲庫渲染 WAV 的主循環會顯示「人聲」。若同軌有方案 B 的 Loop 檔，來源會顯示「Loop 檔」。

請保留對應 Lite 聲庫的署名。個人試作與公開分享的用途依聲庫、編輯器和角色條款判斷，輸出 WAV 隨網頁散佈前請先核對 [授權摘要](../VOICE/README.md#授權與署名)。
