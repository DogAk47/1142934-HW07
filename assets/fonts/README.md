# 字型

遊戲 UI 用的兩套開源字型。兩套都是**原檔、沒改過**：OFL 規定改過的字型不能沿用保留名稱，所以不裁字，整份嵌進單檔版。授權全文跟字型放在一起，打包時也會附在單檔開頭。

| 檔案 | 字型 | 用在 | 來源 | 授權 |
|---|---|---|---|---|
| `DSEG7Classic-Bold.woff2` | DSEG7 Classic Bold v0.46（keshikan） | 比分、倒數：七段顯示器數字 | [GitHub Releases v0.46](https://github.com/keshikan/DSEG/releases/tag/v0.46) 的 `fonts-DSEG_v046.zip` 裡 `DSEG7-Classic/` | SIL OFL 1.1，保留名稱「DSEG」 → `DSEG-LICENSE.txt` |
| `Cubic_11.woff2` | 俐方體11號 Cubic 11 v1.500（ACh-K） | 機台小螢幕、標題：11×11 點陣中文（含假名） | [GitHub](https://github.com/ACh-K/Cubic-11) `fonts/web/Cubic_11.woff2` | SIL OFL 1.1，保留名稱「Cubic」「俐方體」 → `Cubic_11-OFL.txt` |

下載日期 2026-12-07。原始下載放在 `tools/fonts/cache/`（不進 git）。

SHA-256：

```
a6c2f43520971ca8067262e78d49025e605f749bf716ec5394bad9a0ee1c238c  fonts-DSEG_v046.zip（原始壓縮檔）
ec2e7499bc8ac8f8225e1fb6a5d45ff6083c6e2b0efbaf99d37fa7b42a5767ff  DSEG7Classic-Bold.woff2
d28e92846e00c3696b30d950d4eddf445dd90b2a970e67cdb629796c1997ef67  Cubic_11.woff2
```

點陣字在 11 的整數倍（11、22、33、44 px…）最清楚，其他大小會糊。
