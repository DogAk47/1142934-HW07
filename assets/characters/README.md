# 角色立繪

這個資料夾放**原圖**（Codex 生的 PNG）。遊戲實際打包的是轉檔後的 `game/`：

```
npm run art            # 原圖 → game/*.webp + game/art.json
npm run build:offline  # 打包單檔版；原圖比 game/ 新的話會自動先轉檔
```

轉檔（`tools/art/build-art.mjs`，要 ffmpeg）會：

- 每個姿勢裁掉透明邊，縮成 0.75 倍，轉 WebP（每張約 100 KB）；
- 閉眼、張嘴兩張只取和待機圖不一樣的那一小塊（臉），邊緣羽化，遊戲裡疊在待機圖上做眨眼和對嘴；
- 把裁切位置寫進 `art.json`，程式靠它讓每個姿勢的腳底對齊同一條地板線。

原圖本身不會被打包。

## 檔名

| 檔名 | 用途 | 必要 |
| --- | --- | --- |
| `chifuyu-idle.png` | 千冬待機（跟拍子點頭、眨眼、對嘴） | 建議 |
| `chifuyu-idle-blink.png` | 待機圖只改成閉眼（要和待機圖同尺寸同位置，只有臉不一樣） | 選用 |
| `chifuyu-idle-mouth.png` | 待機圖只改成張嘴唱歌（同上） | 選用 |
| `chifuyu-act.png` | 千冬落子時的表演姿勢（約 0.5 秒） | 選用 |
| `chifuyu-win.png` | 千冬勝利 | 選用 |
| `chifuyu-lose.png` | 千冬失敗 | 選用 |
| `chifuyu-icon.png` | 比數條上的圓形頭像（正方形圖） | 選用 |
| `teto-idle.png` … `teto-icon.png` | テト，同上 | |

生圖提示詞和流程見 [PROMPTS.md](PROMPTS.md)。官方參考圖放 `ref/`，那個資料夾不會被打包。

副檔名可以是 `.png`、`.webp`、`.jpg`。缺的姿勢會用待機圖代替；沒有待機圖時顯示全息剪影。

## 規格

- 透明背景，所有姿勢同一個畫布尺寸（目前 1024×1536），角色大小一致。
- 千冬站左邊、面向右；テト站右邊、面向左。方向相反的話，到 `src/character-art.js` 把 `FLIP` 改成 `true`。
- 腳底的高度以待機圖為準，其他姿勢的腳底在同一條線上（跳起來的圖腳底比較高，遊戲裡就會浮在空中）。
- テト的雙鑽頭會晃：範圍寫在 `src/characters3d.js` 的 `DRILLS`（待機圖的原圖座標）。換了 `teto-idle.png` 要重新量。

## 授權

遊戲內「製作名單」已署名：

- 立繪：AI 生成（Codex；テト待機動畫的部分圖層為 Gemini，圖集在 `teto-demo/`）。
- 角色：花隈千冬（TOKYO6 ENTERTAINMENT）、重音テト（線／小山乃舞世／TWINDRILL），版權屬各權利方。
- 重音テト的規範準用 [PCL](https://piapro.jp/license/pcl/summary)，名單依 PCL 的格式標示。
