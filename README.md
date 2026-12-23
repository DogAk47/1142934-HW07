# 1142934-HW07　千冬 × テト｜OTHELLO MIX

[線上遊玩](https://dogak47.github.io/1142934-HW07/)　·　[音樂與取樣來源](studio/CREDITS.md)

這是一款用黑白棋混音的非營利課堂作品。千冬控制直行，テト控制橫列。落子翻棋會改變各行、列的優勢，讓人聲與樂器隨著棋局加入或淡出。

要離線遊玩，請下載 `1142934-HW07.html`，用瀏覽器直接開啟。這個檔案與線上版相同，包含完整的 16 軌互動混音，不需另裝聲庫。

## 開發與試聽

使用 Node.js 22.13 以上版本，執行 `npm ci` 和 `npm run dev`。開發伺服器的 `/studio/` 是獨立試聽頁。也可以先執行 `npm run preview:audio`，再直接開啟 `studio/index.html`。

公開原始碼提供 149 個開放授權取樣。首次啟動時會建立本機試聽資料包，以母音取樣演奏人聲聲部。若本機已有完整資料包，會沿用原檔。SynthV 工程、獨立人聲分軌及製作用資料包不隨原始碼提供。缺少完整人聲時，`npm run build:offline` 會保留正式遊戲檔。

## 作品與授權

本作為非官方二次創作。花隈千冬的角色權利屬 [TOKYO6 ENTERTAINMENT](https://tokyo6.tokyo/guidelines/)，重音テト的角色權利屬[線、小山乃舞世等權利人，規範由 TWINDRILL 公布](https://kasaneteto.jp/guideline/character.html)。

この作品は[ピアプロ・キャラクター・ライセンス](https://piapro.jp/license/pcl/summary)（準用）に基づいて線／小山乃舞世／TWINDRILLのキャラクター「重音テト」を描いたものです。

立繪為 AI 生成（Codex；テト待機動畫的部分圖層為 Gemini）。

- Synthesizer V AI 花隈千冬 ライト版を使用
- Synthesizer V AI 重音テト ライト版を使用

歌聲供遊戲內互動演出使用。本專案未授權將合成歌聲抽出、作為素材再散布或用於其他作品。請參閱 [AHS 使用許諾](https://www.ah-soft.com/synth-v/eula.html)、[Basic 與 Lite 版條款](https://www.ah-soft.com/trial/synth-v.html)及[重音テト音源規範](https://kasaneteto.jp/guideline/voice.html)。

樂器取樣、字型與程式庫各依原授權使用。詳見遊戲內「製作名單」、[遊戲音樂署名](studio/CREDITS.md)、[舊版試聽頁取樣署名](docs/CREDITS.md)與[字型授權](assets/fonts/README.md)。
