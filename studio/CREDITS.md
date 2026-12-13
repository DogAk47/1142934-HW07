# 取樣來源與授權（studio/）

公開的 `studio/samples/` 取樣來自下列開放授權音色庫。`studio/samples-meta.json` 記錄播放參數。本機製作用的 `studio/samples-data.js` 還可以包含另有使用條款的合成人聲。

- 依固定 commit 下載。
- 每檔的 sha256 記在 `tools/studio/cache/manifest.json`（重新下載時產生）。
- 處理方式（裁切、正規化、轉 Ogg、人聲升調）見 `DESIGN.md` 第 4 節。

曲子本身（`song.js` 的旋律、節奏、編曲）、歌詞（`lyrics.json`）與引擎程式為本作原創。

## 必須署名（CC BY）

散布這些取樣（包含把它們打包進遊戲）時，必須在顯示製作名單的地方保留以下署名。試聽頁底部已經放上。

- **Naked Drums**：大鼓、軍鼓、鈸、筒鼓（所有鼓聲；踩鈸已依使用者意見拿掉）。
  - 作者 Wilkinson Audio（Yamaha Recording Custom 鼓組），SFZ 版由 kinwie 製作。
  - 授權 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
  - 來源 [sfzinstruments/WilkinsonAudio.NakedDrums](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums)，commit `407732a548606ac715ad8f3fbac63d9f4df77c0d`。
  - 本作把大鼓與軍鼓的多支麥克風疊成單一取樣，並裁短、正規化、轉為 Ogg Vorbis。
- **jRhodes3c**：Rhodes 和弦軌、Rhodes 切分軌、常駐底層的 Rhodes 墊。
  - 作者 Jeff Learman，錄自他 1977 年的 Rhodes Mark I Stage 73。
  - 授權 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
  - 依作者要求的署名方式：Samples based on jRhodes3d – https://github.com/sfzinstruments/jlearman.jRhodes3d
  - 實際使用的是同系列的 looped 版本 [jlearman.jRhodes3c](https://github.com/sfzinstruments/jlearman.jRhodes3c)，commit `a61459a0cbf9c8f20d269b68693c656ff352de78`，mono 版、力度層 1 與 4。
  - 本作裁短、正規化並轉為 Ogg Vorbis。
- **Wurlitzer EP200**：Wurli 切分軌、テト落子音效。
  - 作者 [Greg Sullivan](http://www.sullivang.net/)，sfz 對應由 kinwie 製作。
  - 授權 [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/)。
  - 來源 [sfzinstruments/GregSullivan.E-Pianos](https://github.com/sfzinstruments/GregSullivan.E-Pianos)，commit `8c3e581acda3594b553948ff0222d4f84a698376`，mp／f 兩個力度層。
  - 本作裁短、正規化並轉為 Ogg Vorbis。

## CC0（公眾領域，不強制署名，仍列出致謝）

| 音色庫 | 作者 | 用在 | 來源（commit） |
|---|---|---|---|
| Osiris Piano | Versilian Studios & Karoryfer Samples | 鋼琴 riff、千冬落子 | [sfzinstruments/Osiris_Piano](https://github.com/sfzinstruments/Osiris_Piano) `18c6afcc` |
| Fashionbass | D. Smolken / Karoryfer Samples | 電貝斯、テト落子、結局 | [sfzinstruments/karoryfer.fashionbass](https://github.com/sfzinstruments/karoryfer.fashionbass) `0703973b` |
| Black And Green Guitars（green：staccato 與 ord 清音長音） | Karoryfer Samples | 吉他切音、清音吉他琶音、落子琶音 | [sfzinstruments/karoryfer.black-and-green-guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars) `b3b3249d` |
| VSCO 2 Community Edition | Versilian Studios | 小提琴撥奏、小提琴長音 | [sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE) `44030090` |
| Legato Vocal Tutorial（「a」母音） | Karoryfer Samples | 四條人聲佔位軌（升調處理；現在被 SynthV 人聲取代，取樣仍在包裡當備用） | [sfzinstruments/legato_vocal_tutorial](https://github.com/sfzinstruments/legato_vocal_tutorial) `fac6461e` |

## 歌聲合成（Synthesizer V）

正式版含四段對局人聲與三段主題曲副歌，使用 Synthesizer V Studio Basic 1.11.2 製作。旋律與歌詞為本作原創。

- 千冬主旋律、千冬和聲：**Synthesizer V AI 花隈千冬 ライト版を使用**（AHS Co., Ltd.）
- テト Hook、テト人聲切片：**Synthesizer V AI 重音テト ライト版を使用**（AHS Co., Ltd.）

以上為非商業用途的 Lite 版標示。歌聲適用 [AHS 使用許諾](https://www.ah-soft.com/synth-v/eula.html)、[Basic 與 Lite 版條款](https://www.ah-soft.com/trial/synth-v.html)與[重音テト音源規範](https://kasaneteto.jp/guideline/voice.html)，不適用前述樂器取樣的 CC 授權。製作工程、分軌、循環音檔及含歌聲的開發用資料包只留在本機。

## 程式產生的聲音

以下聲音由 `engine.js` 即時合成，只當輔助層，不是主音色：

- 殘響的脈衝響應。
- 貝斯下方的正弦次低頻。
- 千冬中央軌「808 滑音」：正弦＋輕微飽和。這是唯一的合成主音色，因為使用者指定要「ブレインロット」開頭那種連續滑音的 808，取樣做不到。

先前版本用過、2026-12-04 改版後已不再使用（不在成品裡）：Virtuosity Drums、Body Percussion、VSCO 2 CE 的鐘琴。

## 參考曲

使用者提供的參考曲只用來做風格分析，作品中沒有使用其中任何聲音或旋律：

- ABM「展示中毒」feat. 初音ミク
- ABM「ヤラララ」feat. 重音テト
- ABM「好きな隙間」feat. 音街ウナ
- 東京真中「プアプア」feat. 重音テト
- 東京真中「ブレインロット」feat. 重音テト（只分析開頭主旋律的音色與手法，見 DESIGN.md 第 3 節）

分析的是速度、調性、和弦色彩、頻段平衡、動態等統計量，結果在 `tools/music-research/out/analysis.json`，該資料夾不進版本控制。音檔本身不在專案內。
