/*
 * 角色立繪：打包時把 assets/characters/game/ 裡的 WebP 直接嵌進程式（data URL），
 * 這樣單檔版雙擊打開也看得到。
 *
 * game/ 是轉檔結果，由 `npm run art`（tools/art/build-art.mjs）從 assets/characters/*.png 產生：
 * 每個姿勢裁掉透明邊、閉眼和張嘴只留臉部小塊，裁切位置寫在 art.json。
 * 動態待機另由 idle-actor.js 載入原畫和拆件。此處的待機圖供載入期間與靜態備援使用。
 */
const files = import.meta.glob('../assets/characters/game/*.webp', {
  eager: true,
  query: '?inline',
  import: 'default',
});
const manifests = import.meta.glob('../assets/characters/game/art.json', { eager: true, import: 'default' });

export const POSES = ['idle', 'act', 'win', 'lose'];

/** ART.chifuyu.idle → data URL 或 undefined（還有 act、win、lose、icon、blink、mouth） */
export const ART = { chifuyu: {}, teto: {} };

for (const [path, url] of Object.entries(files)) {
  const m = path.match(/\/(chifuyu|teto)-(idle|act|win|lose|icon|blink|mouth)\.webp$/i);
  if (m) ART[m[1].toLowerCase()][m[2].toLowerCase()] = url;
}

/**
 * 裁切資料（原圖像素座標）：LAYOUT.sides.teto =
 * { canvas:[w,h], floor: 腳底那一列, poses:{ idle:[x0,y0,x1,y1], … }, patches:{ blink:[…], mouth:[…] } }
 */
export const LAYOUT = Object.values(manifests)[0] || { scale: 1, sides: {} };

/** 立繪的臉朝哪邊。千冬站左邊要面向右、テト站右邊要面向左；圖的方向相反就把這裡改成 true。 */
export const FLIP = { chifuyu: false, teto: false };
