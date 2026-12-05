# 角色立繪生圖指示（給 Codex）

用 Codex 的生圖工具產生千冬和テト的立繪。動畫（眨眼、對嘴、身體起伏、テト雙鑽頭擺動）由 Claude 在 Three.js 裡用程式做，
所以每個角色只需要一張主圖，加上「閉眼」「張嘴」兩張改圖，其他姿勢各一張。

## 已經決定的方向（2026-12-05 選的）

| 項目 | 決定 |
| --- | --- |
| 畫風 | 賽璐璐動畫風：線條乾淨、色塊分明 |
| 比例 | 稍 Q，約 5 頭身 |
| 千冬服裝 | 寬鬆滑板風：敞開的超大拉鍊帽T、內搭白襯衫配鬆鬆的領帶、寬版工作褲 |
| テト服裝 | 運動辣妹風：短版背心＋滑到手肘的運動外套＋工作褲 |
| 配色 | 配合遊戲主題色：千冬藍（#2f9bff）、テト紅（#ff1f3d），底色黑白灰 |
| 配件 | 厚底球鞋、小飾品（鏈條、徽章、髮夾、手環）。不戴耳機、不戴帽子 |
| 個性 | 千冬害羞淡笑，テト自信得意 |
| 落子動作 | 指向對手：千冬有點拘謹，テト很囂張 |
| 勝利 | 千冬雙手在胸前小小握拳、害羞開心；テト雙腳落地站穩、比 V、另一手叉腰、身體前傾、得意大笑（跳躍感由程式做）。原本跳起來的版本腳畫壞了，2026-12-05 改成落地站姿 |
| 失敗 | 千冬抓緊帽T袖子、低頭含淚；テト雙手叉胸、嘟嘴不服氣 |
| 光線 | 中性打光，加一道角色色的邊緣光（千冬藍、テト紅） |
| 保留的角色特徵 | 千冬：黑長髮、低麻花辮配白蝴蝶結、呆毛、綠眼。テト：紅色鑽頭雙馬尾、白色緞帶髮飾、呆毛、紅眼 |

衣服是原創的街頭風，參考圖只用來對照**臉、髮型、髮色、瞳色**，不照參考圖的衣服畫。

## 流程

1. **參考圖已經放好了**，在 `assets/characters/ref/`：
   - `teto-ref-1.png`（全身）、`teto-ref-2.png`（臉部特寫）：SynthV 版テト的官方圖（新畫風），從你裝好的 Teto Lite 聲庫裡複製出來的。
   - `chifuyu-ref-1.png`（全身）、`chifuyu-ref-2.png`（臉部特寫）：SynthV 版千冬的官方圖。
   - `chifuyu-ref-sheet.png`：你找到的千冬官方設定圖。
   - 這個資料夾不會被打包進遊戲，只給 Codex 對照外型用。聲庫附的圖版權屬於各權利方，只能當參考，不能直接放進遊戲。
2. **把下面「給 Codex 的指示」整段貼給 Codex**。它會先只做兩張待機圖，做完停下來給你看。
3. **你確認像不像、喜不喜歡**。不滿意就叫它重做，具體說哪裡不對（例如「臉太成熟」「帽T不夠大件」）。
4. **確認後讓 Codex 做第二階段**：閉眼和張嘴兩張改圖、三種姿勢、頭像。
5. **告訴 Claude 圖好了**。Claude 會負責：
   - 用 `npm run art` 裁掉透明邊、轉 WebP（每張約 100 KB），閉眼和張嘴只留臉部小塊；
   - 接上眨眼、對嘴、テト鑽頭擺動（2026-12-05 已完成）；
   - 依照立繪重新調整舞台配色。

## 要的檔案

| 檔名 | 內容 | 尺寸 |
| --- | --- | --- |
| `chifuyu-idle.png` / `teto-idle.png` | 主圖：待機站姿，閉嘴，看鏡頭 | 1024×1536 直式 |
| `chifuyu-idle-blink.png` / `teto-idle-blink.png` | 以主圖編輯：**只把眼睛改成閉上** | 同主圖 |
| `chifuyu-idle-mouth.png` / `teto-idle-mouth.png` | 以主圖編輯：**只把嘴巴改成唱歌張開** | 同主圖 |
| `chifuyu-act.png` / `teto-act.png` | 落子時指向對手（約 0.5 秒） | 1024×1536 |
| `chifuyu-win.png` / `teto-win.png` | 勝利姿勢 | 1024×1536 |
| `chifuyu-lose.png` / `teto-lose.png` | 失敗姿勢 | 1024×1536 |
| `chifuyu-icon.png` / `teto-icon.png` | 正方形大頭照（比數條上的小圓頭像） | 1024×1024 |

全部背景透明。千冬站舞台左邊、身體朝右；テト站右邊、身體朝左。

## 授權

- テト：TWINDRILL 的使用規範沒有禁止 AI 生圖，個人非商業使用可以；標示「線／小山乃舞世／TWINDRILL」比較好。
- 千冬：TOKYO6 ENTERTAINMENT 只禁止販售 AI 生成的成人向圖片，非商業使用不必申請。
- 這是作業用、不販售、全年齡。圖做好後，Claude 會在選角畫面的署名加上「立繪：AI 生成（Codex），角色版權屬各權利方」。

---

## 給 Codex 的指示（整段貼上）

```text
請用你的圖片生成工具，為這個專案產生兩個角色的立繪，存到 assets/characters/。
所有提示詞和規格都在 assets/characters/PROMPTS.md 的「PROMPTS」段落，請照著做。

規則
- 只新增 assets/characters/ 底下的圖片檔。不要修改任何程式碼、文件或其他資料夾。
- 官方參考圖在 assets/characters/ref/。每次生圖都要附上該角色的參考圖：
  - テト：teto-ref-1.png（全身）、teto-ref-2.png（臉部特寫）。
  - 千冬：chifuyu-ref-1.png（全身）、chifuyu-ref-2.png（臉部特寫）、chifuyu-ref-sheet.png（設定圖）。
  - 參考圖只用來對照臉、髮型、髮色、瞳色和髮飾。衣服是新設計的街頭風，照提示詞畫，不要照參考圖的衣服。
  - 千冬設定圖裡的眼鏡、手寫字、熊玩偶都不要畫。臉部特寫右下角的「AI」方塊是軟體介面的標籤，不要畫進去。
- 背景透明（PNG alpha）。如果工具做不到透明，改用純綠 #00FF00 平塗背景，並在回報裡說明。
- 不要文字、商標、浮水印、簽名、邊框、舞台、地板、地面陰影。衣服上的圖案也不要有可讀的文字。
- 兩個角色畫風要一致（同一套線條、上色、光線、頭身比例），像同一部動畫裡的兩個角色。
- 每張完成後回報：檔名、尺寸、背景是否透明、用了哪幾張參考圖。

第一階段：只做 chifuyu-idle.png 和 teto-idle.png，做完就停，等我確認。

第二階段（我說可以之後才做）：
1. chifuyu-idle-blink.png、teto-idle-blink.png、chifuyu-idle-mouth.png、teto-idle-mouth.png：
   用「編輯」功能，以對應的 idle 圖當輸入圖。只改眼睛或嘴巴，其他每個地方保持不變：
   同尺寸、同構圖、同位置、同姿勢、同髮絲、同顏色。
2. act、win、lose：附上參考圖和該角色的 idle 圖一起生成，維持同一個角色、同樣的服裝、配件和畫風。
3. icon：附上該角色的 idle 圖生成。
```

## 修圖：テト勝利圖（2026-12-05，已完成）

第一版跳起來的勝利圖，前腳鞋底正對鏡頭、腳踝像扭了 90 度。已移到 `backups/art/teto-win-jump-v1.png`，照下面這段改成落地站姿重畫，新圖已經接進遊戲。

```text
請重畫一張圖：assets/characters/teto-win.png（1024×1536，透明背景）。
提示詞在 assets/characters/PROMPTS.md 的「PROMPTS」段落，用 teto-win.png 那一段，前面接テト描述、最後接 [STYLE]。

規則
- 只新增 assets/characters/teto-win.png 這一個檔案。不要修改任何程式碼、文件、其他圖片或其他資料夾。
- 附上這些圖一起生成：
  - assets/characters/ref/teto-ref-1.png、teto-ref-2.png（臉、髮型、瞳色）
  - assets/characters/teto-idle.png（服裝、配件、畫風、腳和鞋子的畫法照這張）
  - backups/art/teto-win-jump-v1.png（只參考上半身：笑臉、比 V 的手、叉腰的手；它的腿是錯的，不要照它的腿）
- 雙腳要落地，腳底大約在圖片下緣上方 20–30 px，和 teto-idle.png 一樣高。
- 鞋子要看得到鞋面和鞋帶，鞋底不可以朝向鏡頭；腳踝、膝蓋要自然。
- 背景透明（PNG alpha）。不要文字、商標、浮水印、地板、地面陰影。
- 完成後回報：檔名、尺寸、背景是否透明、用了哪幾張參考圖。
```

## PROMPTS

每張提示詞 = **角色描述** + **該張的內容** + **[STYLE]**。

**[STYLE]**：每張都接在最後

```text
Style: wholesome all-ages anime character art in clean cel shading, crisp confident lineart, flat color blocks
with one or two shadow tones, bright clean colors. Slightly chibi proportions, about 5 heads tall, large expressive eyes.
Neutral soft lighting plus a thin colored rim light along the outline (color given in the character description).
Full-body character, entire figure inside the frame with a small empty margin on all sides, feet fully visible,
standing on an invisible floor. Transparent background. No text, no logos, no watermark, no signature, no border,
no floor, no cast shadow, no headphones, no hat. Face, hairstyle, hair color and eye color must match the attached
reference images; the outfit is the new street-fashion design described here, not the reference outfit.
```

**千冬（chifuyu）的角色描述**：放在千冬每張提示詞開頭

```text
Character: Hanakuma Chifuyu. Face, hair and eyes exactly as in the attached references: long black hair with a small ahoge,
side bangs, two low braids resting in front of the shoulders tied with small white ribbons, green eyes, no glasses.
Shy, gentle personality.
Outfit (new skater street style, blue palette #2f9bff with black, white and gray): an oversized blue zip-up hoodie
worn open and slightly slipping off the shoulders, sleeves covering half of her hands; underneath a white collared shirt
with a loosely knotted light-blue tie; wide gray cargo pants bunching over chunky white-and-blue platform sneakers.
Small accessories: a couple of enamel pins on the hoodie, a thin silver chain on the belt loop, a blue hair clip, a wristband.
Rim light color: blue.
```

**テト（teto）的角色描述**：放在テト每張提示詞開頭

```text
Character: Kasane Teto. Face, hair and eyes exactly as in the attached references: bright crimson-red hair in her
signature twin drill curls, an ahoge, a white ribbon ornament on one side of her head, red eyes.
Confident, cheeky personality.
Outfit (new sporty street style, red palette #ff1f3d with black, white and gray): a fitted black crop tank top showing
a small modest strip of midriff; a red-and-black track jacket with white side stripes worn slipped down to the elbows;
loose black cargo pants with red details; chunky red-and-white platform sneakers.
Small accessories: a silver chain necklace, a few bangles and a sweatband, a red hair clip near the ribbon.
Rim light color: red.
```

### 第一階段

`chifuyu-idle.png`（1024×1536）

```text
[千冬描述] Standing idle pose, body turned about 20 degrees toward the viewer's right, face and eyes looking at the viewer.
Shy gentle closed-mouth smile, light blush, eyes fully open. Hands loosely holding the hoodie's front edges,
shoulders slightly raised in a shy way. Braids and bangs not covering the eyes or mouth. [STYLE]
```

`teto-idle.png`（1024×1536）

```text
[テト描述] Standing idle pose, body turned about 20 degrees toward the viewer's left, face and eyes looking at the viewer.
Confident smug closed-mouth smile, one eyebrow slightly raised, eyes fully open. One hand on her hip, weight on one leg.
Both drill twintails fully visible and hanging freely on each side, not overlapping the arms.
Hair not covering the eyes or mouth. [STYLE]
```

### 第二階段：閉眼、張嘴（用編輯功能，以 idle 圖為輸入）

`*-idle-blink.png`

```text
Edit the input image. Change ONLY the eyes: both eyes gently closed in a natural relaxed blink
(upper eyelids lowered, eyelashes pointing down, calm expression, not a smiling ^^ shape).
Keep everything else pixel-identical: same canvas size, same pose, same position, same hair strands,
same colors, same lineart, same rim light, same transparent background.
```

`*-idle-mouth.png`

```text
Edit the input image. Change ONLY the mouth: open it as if singing the vowel "ah", medium opening,
a little upper teeth and tongue visible. Keep the same mood as the original expression.
Keep everything else pixel-identical: same canvas size, same pose, same position, same eyes, same hair strands,
same colors, same lineart, same rim light, same transparent background.
```

### 第二階段：姿勢（附參考圖和 idle 圖）

`chifuyu-act.png`（1024×1536）

```text
[千冬描述] Move moment: pointing toward the viewer's right (where her opponent stands) with one arm extended,
a little hesitant and shy, the other hand clutching her hoodie sleeve near her chest, small determined expression,
mouth slightly open. Same facing direction, outfit, accessories and style as the attached idle image. [STYLE]
```

`teto-act.png`（1024×1536）

```text
[テト描述] Move moment: dramatic over-the-top point toward the viewer's left (where her opponent stands),
arm fully extended, leaning forward, the other hand on her hip, big cocky grin with mouth open, twintails swinging.
Same facing direction, outfit, accessories and style as the attached idle image. [STYLE]
```

`chifuyu-win.png`（1024×1536）

```text
[千冬描述] Victory: both hands in small fists held close to her chest, shy but happy smile, blushing,
eyes slightly closed with joy, a tiny happy bounce. Whole figure inside the frame.
Same outfit, accessories and style as the attached idle image. [STYLE]
```

`teto-win.png`（1024×1536）

```text
[テト描述] Victory: standing with both feet planted on the ground, upper body leaning slightly forward toward the viewer,
one hand making a V sign next to her face, the other hand on her hip, big smug triumphant laugh with mouth open,
twintails bouncing. One heel lifted with only the toe touching the ground, knee slightly bent.
Legs and feet drawn exactly like the attached idle image: shoes seen from the front and side, laces visible,
soles NOT facing the viewer, ankles natural. Whole figure including the raised hand inside the frame.
Same outfit, accessories and style as the attached idle image. [STYLE]
```

`chifuyu-lose.png`（1024×1536）

```text
[千冬描述] Defeat: clutching the ends of her hoodie sleeves with both hands, head lowered, teary eyes
glancing up at the viewer, small trembling frown. Still cute, not dramatic.
Same outfit, accessories and style as the attached idle image. [STYLE]
```

`teto-lose.png`（1024×1536）

```text
[テト描述] Defeat: arms crossed tightly, cheeks puffed in a pout, looking away to the side with a stubborn unconvinced face,
a small anger mark optional. Still cute and cheeky.
Same outfit, accessories and style as the attached idle image. [STYLE]
```

`chifuyu-icon.png` / `teto-icon.png`（1024×1024）

```text
[角色描述] Bust-up portrait for a small round avatar: head and shoulders only, face centered and facing the viewer,
face filling about 60% of the frame, her idle expression (Chifuyu: shy gentle smile; Teto: confident smug smile),
eyes open. Same character, outfit collar, lighting and style as the attached idle image.
Transparent background, no text, no border.
```
