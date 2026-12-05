# Audio credits

本作曲譜、節奏、MIDI 與效果樂句為原創。48 個 WAV 取樣擷取自 **Frank Wen 的 Fluid (R3) GM 3.1 SoundFont**。上游附帶 README 說明音色由作者及協作者錄音，也含整理過的公有領域錄音。上游採 MIT 授權。Debian 的重打包授權紀錄另列 Toby Smithe。 [上游原始壓縮檔](https://deb.debian.org/debian/pool/main/f/fluid-soundfont/fluid-soundfont_3.1.orig.tar.gz) · [Debian 授權紀錄](https://sources.debian.org/src/fluid-soundfont/3.1-6/debian/copyright/)

來源壓縮檔 SHA-256 `2621acaa1c78e4abdb24bdd163230cc577e61276936d6aa6e3180582142f0343`。下表各檔案的作者、來源與授權相同。擷取時使用原取樣 PCM、音色槽指定的根音和微調，裁切並平滑尾端。有需要的長音沿原始取樣循環延長。鋼琴和長弓弦樂保留取樣的左右聲道，其餘混成單聲道。

| `assets/samples/` 檔名 | FluidR3 GM preset（program 從 0 起算） | 原始錄音標籤或聲部 |
|---|---|---|
| `piano-50.wav`, `piano-58.wav`, `piano-66.wav`, `piano-74.wav`, `piano-84.wav` | 0 Yamaha Grand Piano | P200 Piano D4、A♯4、F♯5、D6、C7（L/R） |
| `rhodes-48.wav`, `rhodes-55.wav`, `rhodes-60.wav`, `rhodes-67.wav` | 4 Rhodes EP | Rhodes C4、G4、C5、G5（L/R） |
| `glock-79.wav`, `glock-84.wav`, `glock-91.wav` | 9 Glockenspiel | Glocken G7、C8、G8 |
| `vibes-66.wav`, `vibes-71.wav`, `vibes-78.wav` | 11 Vibraphone | Vibraphone F♯5、B5、F♯6（L/R） |
| `steel-59.wav`, `steel-64.wav`, `steel-69.wav`, `steel-76.wav` | 25 Steel String Guitar | Steel B4、E5、A5、E6 |
| `clean-50.wav`, `clean-55.wav`, `clean-59.wav`, `clean-64.wav` | 27 Clean Guitar | Clean F30、F40、F50、F60（sample ID 1130、1129、1128、1127） |
| `muted-54.wav`, `muted-62.wav`, `muted-70.wav` | 28 Palm Muted Guitar | PalmMuted Guitar F♯、D5、B♭（sample ID 1313、1311、1309） |
| `bass-32.wav`, `bass-36.wav`, `bass-39.wav`, `bass-43.wav` | 33 Fingered Bass | Finger Bass E4、A3、D1、GO（原始標籤） |
| `pizz-56.wav`, `pizz-63.wav`, `pizz-70.wav`, `pizz-78.wav` | 45 Pizzicato Section | Pizz G♯4、D♯5、A♯5、F♯6（L/R） |
| `strings-64.wav`, `strings-70.wav`, `strings-76.wav` | 48 Strings | Strings E5、A♯5、E6（L/R） |
| `flute-67.wav`, `flute-74.wav`, `flute-80.wav` | 73 Flute | Flute G4、D5、G♯5（L/R） |
| `kit-36.wav`, `kit-37.wav`, `kit-38.wav`, `kit-42.wav` | Bank 128 / 0 Standard | Std Kick、Rim Tap、Std Snr 1、Hi-Hat Closed（L/R） |
| `kit-45.wav`, `kit-46.wav`, `kit-50.wav`, `kit-51.wav` | Bank 128 / 0 Standard | Low Studio、Hi-Hat Half-Open、Hi Studio、Ride1（L/R） |
| `tightkit-36.wav`, `tightkit-38.wav` | 錄音取樣衍生自 Bank 128 / 0 Standard | 分別以 `kit-36.wav`、`kit-38.wav` 降調、均衡與縮短衰減。使用同一份 MIT 授權。 |

取樣檔後綴數字為引擎使用的 MIDI 根音或鼓組擊鍵。原始錄音標籤沿用 SoundFont 的八度標記。`js/samples-data.js` 包含同一批取樣的 Base64 資料，散佈時請隨附本檔。

## 試聽頁鼓樣本

以下的真鼓與鼓機錄音使用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，可修改及再散佈。取樣均對齊起音，調整 EQ 和起音音量，並平滑尾端。`js/preview-drums-data.js` 將這四顆打包供試聽頁使用。

| 專案檔案 | 作者與原始取樣 | 處理 |
|---|---|---|
| `assets/preview-drums/tightkit-36.wav` | Versilian Studios 與 Karoryfer Samples 的 Virtuosity Drums，Austin McMahon 演奏 · [大鼓近收 `kickmic_kick_snoff_vl3_rr1.flac`](https://raw.githubusercontent.com/sfzinstruments/virtuosity_drums/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/Samples/kickmic/kick/kickmic_kick_snoff_vl3_rr1.flac) · [原始授權](https://github.com/sfzinstruments/virtuosity_drums/blob/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/LICENSE) | 增強約 70 Hz，削弱約 155 Hz 和高頻槌聲，縮短低頻衰減並裁至 147 ms。 |
| `assets/preview-drums/tightkit-38.wav` | Versilian Studios 與 Karoryfer Samples 的 Virtuosity Drums，Austin McMahon 演奏 · [偏心擊鼓皮近收 `snaremic_snare_offcenter_vl34.flac`](https://raw.githubusercontent.com/sfzinstruments/virtuosity_drums/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/Samples/snaremic/snare/snaremic_snare_offcenter_vl34.flac) · [原始授權](https://github.com/sfzinstruments/virtuosity_drums/blob/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/LICENSE) | 減少約 400 Hz 的鼓身共鳴和高頻，略補 1.85 kHz，裁至 134 ms。 |
| `assets/preview-drums/kit-36.wav` | Michael Fischer (Technopolis)，Roland TR-808 實機錄音 · [大鼓 `BD5025.WAV`](https://raw.githubusercontent.com/tidalcycles/sounds-tr808-fischer/85fbecf1bec32553395625ea659e2a56dfd7c0e1/bd8/BD5025.WAV) · [TidalCycles 版授權](https://github.com/tidalcycles/sounds-tr808-fischer/blob/85fbecf1bec32553395625ea659e2a56dfd7c0e1/LICENSE) | 略補 62 Hz、削弱 142 Hz，柔化起音尖峰並縮短低頻衰減，裁至 123 ms。 |
| `assets/preview-drums/kit-38.wav` | Michael Fischer (Technopolis)，Roland TR-808 實機錄音 · [小鼓 `SD7550.WAV`](https://raw.githubusercontent.com/tidalcycles/sounds-tr808-fischer/85fbecf1bec32553395625ea659e2a56dfd7c0e1/sd8/SD7550.WAV) · [TidalCycles 版授權](https://github.com/tidalcycles/sounds-tr808-fischer/blob/85fbecf1bec32553395625ea659e2a56dfd7c0e1/LICENSE) | 降低約 540 Hz 的鼓身共鳴，略補 1.9 kHz，裁至 119 ms。 |

## Fluid (R3) SoundFont MIT License

```text
Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
Copyright (c) 2008 Toby Smithe

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```
