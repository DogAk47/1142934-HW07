/*
 * 舞台配色。立繪本身就是千冬藍、テト紅，背景再塗滿同色光，衣服會融進去，
 * 所以這裡集中管理「環境光要多少顏色」。
 *
 * 2026-12-05 選定 spot：中性黑舞台、角色打白色追蹤燈、背後淡淡一圈白光，
 * 藍紅留在搖頭燈、LED 牆、pad、螢光棒。網址加 ?stage=current 可以看原本的樣子對照。
 *
 * pool    控制器兩側的大片地板光：倍率、顏色（null = 角色色）
 * glow    立繪背後的光暈：倍率、顏色（null = 角色色）
 * beam    搖頭燈光束和地上的光斑：倍率
 * follow  打在角色身上的追蹤燈（從燈架往下的光柱 + 腳下的光圈）：null = 沒有
 * hemi    環境光 [天空色, 地面色, 強度]
 * bg      背景和霧的顏色
 */
export const THEMES = {
  spot: {
    pool: 0, poolColor: null, glow: 0.35, glowColor: '#dfe6ff', beam: 0.75,
    follow: { color: '#f2f5ff', beam: 0.26, floor: 0.17 },
    hemi: ['#b6bccd', '#131318', 0.3], bg: '#09090c',
  },
  // 原本的樣子：兩側大片藍紅地板光、角色背後同色光暈
  current: {
    pool: 1, poolColor: null, glow: 1, glowColor: null, beam: 1,
    follow: null,
    hemi: ['#8a9cff', '#1a0d18', 0.35], bg: '#0b0c13',
  },
};

export const DEFAULT_THEME = 'spot';

/**
 * 立繪站位。網址加 ?staging=current 可以看原本的站位對照。
 * scale 放大倍率、offsetX 離控制器中心多遠、standZ 前後（越大越靠近鏡頭）
 * fit：'board' = 下棋鏡頭只框棋盤和立繪的腳、寬度（棋盤大小不變，立繪太高就讓頭頂到畫面上緣）；省略 = 連頭頂都要框進去
 *
 * 2026-12-05 選定 front：放大 1.5 倍站到前面，像 FNF 兩邊對嗆；棋盤大小和原本一樣。
 * 5:4、4:3 的螢幕上角色會貼到兩邊，テト外套邊緣可能被切到一點。
 */
export const STAGINGS = {
  front: { scale: 1.5, offsetX: 7.6, standZ: 0.6, fit: 'board' },
  current: { scale: 1, offsetX: 7.7, standZ: -2.4 },
};

export const DEFAULT_STAGING = 'front';

export function pickStaging() {
  let name = DEFAULT_STAGING;
  try { name = new URLSearchParams(location.search).get('staging') || DEFAULT_STAGING; } catch { /* 沒有 location */ }
  return STAGINGS[name] || STAGINGS[DEFAULT_STAGING];
}

export function pickTheme() {
  let name = DEFAULT_THEME;
  try { name = new URLSearchParams(location.search).get('stage') || DEFAULT_THEME; } catch { /* 沒有 location */ }
  return THEMES[name] || THEMES[DEFAULT_THEME];
}
