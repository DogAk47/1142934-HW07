/*
 * 主題曲歌詞：照播放位置算出 LED 牆上現在要顯示哪幾句、每個字唱到了沒。
 * 歌詞和時間在 studio/song.js 的 THEME_LYRICS（StudioAudio.song.theme.lyrics）。
 */

/**
 * @param {Array} lyrics  [{ side, slot, at, end, title?, syl: [{ s, t, sp? }] }]
 * @param {number} pos    主題曲的第幾格（小數）
 * @returns {{ key: string, items: Array<{ slot: string, side: string, syl: Array<{ t: string, sp: boolean, on: boolean }> }> }}
 *   key 只有在顯示內容改變時才會變，用來決定要不要重畫
 */
export function lyricFrame(lyrics, pos) {
  const items = [];
  let key = '';
  for (let n = 0; n < lyrics.length; n++) {
    const L = lyrics[n];
    if (pos < L.at || pos >= L.end) continue;
    const syl = L.syl.map((x) => ({ t: x.t, sp: !!x.sp, on: !!L.title || pos >= x.s }));
    const lit = syl.reduce((c, x) => c + (x.on ? 1 : 0), 0);
    items.push({ slot: L.slot, side: L.side, syl });
    key += `${n}:${lit};`;
  }
  return { key, items };
}
