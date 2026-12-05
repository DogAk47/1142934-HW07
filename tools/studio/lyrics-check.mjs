/*
 * 檢查 studio/lyrics.json 的字數是否和 studio/song.js 的人聲音符一一對應，並產生 studio/LYRICS.md。
 * 用法：node tools/studio/lyrics-check.mjs
 * 字數不對會列出是哪一軌、哪一小節，並以錯誤碼結束（不會寫出 LYRICS.md）。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'studio', 'song.js'), 'utf8'), sandbox);
const song = sandbox.window.STUDIO_SONG;
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'studio', 'lyrics.json'), 'utf8'));

const NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const pitch = (n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
const track = (id) => [...song.tracks.chifuyu, ...song.tracks.teto].find((t) => t.id === id);

/** 每小節的音符：[{ s, n, l }]，和聲拆成 upper / lower */
function notesByBar(id, voice) {
  const bars = Array.from({ length: song.bars }, () => []);
  // 和聲的兩個音可能是同一格的兩個事件：先把同一格的音收在一起，再挑最高／最低
  const at = new Map();
  for (const e of track(id).events) {
    const key = e.s;
    if (!at.has(key)) at.set(key, { s: e.s, l: e.l, ns: [] });
    at.get(key).ns.push(...[].concat(e.n));
  }
  for (const { s, l, ns } of at.values()) {
    ns.sort((a, b) => a - b);
    const n = voice === 'lower' ? ns[0] : ns[ns.length - 1];
    bars[Math.floor(s / 16)].push({ s: s % 16, n, l });
  }
  bars.forEach((b) => b.sort((x, y) => x.s - y.s));
  return bars;
}

const parts = [
  ['c-lead', null, '千冬主旋律'],
  ['t-hook', null, 'テト Hook'],
  ['t-chops', null, 'テト人聲切片'],
  ['c-harmony', 'upper', '千冬和聲（上）'],
  ['c-harmony', 'lower', '千冬和聲（下）'],
];
const errors = [];
const detail = {};
for (const [id, voice, label] of parts) {
  const words = voice ? L.tracks[id][voice] : L.tracks[id].bars;
  const bars = notesByBar(id, voice);
  detail[label] = bars.map((notes, b) => {
    const w = words[b] || [];
    if (w.length !== notes.length) errors.push(`${label} 第 ${b + 1} 小節：${notes.length} 個音，歌詞 ${w.length} 個字（${w.join('')}）`);
    return notes.map((x, i) => ({ ...x, w: w[i] ?? '？' }));
  });
}
if (errors.length) {
  console.error('字數不對：\n' + errors.join('\n'));
  process.exit(1);
}

const line = (id, b) => L.tracks[id].bars[b].join('');
const out = [];
out.push(`# 歌詞：${L.title}`, "", "2026-12-04 使用者確認採用。");
out.push('由 `studio/lyrics.json` 產生，請改 JSON 再執行 `node tools/studio/lyrics-check.mjs`，不要直接改這份。', '');
out.push('## 概念', '');
out.push('- 8 小節一直循環，所以是一段「吵不完」的對話：第 8 小節テト說「全部都是紅的」，又接回第 1 小節千冬叫她。');
out.push('- 每小節前半是千冬（主旋律，直行 a），後半是テト回嘴（Hook，橫列 1）。兩條線由棋盤分別控制，單獨出來也說得通。');
out.push('- 顏色對齊遊戲：千冬的棋子是藍色（そらいろ，天空色），テト是紅色（あか）。');
out.push('- 「パタン」是翻棋子的聲音，テト的人聲切片在翻棋聲和「輪到テト了」之間交替。');
out.push('- 全部用平假名或片假名，一個字對一個音；「ー」是延長前一個音的母音（SynthV 裡輸入 `-`）。刻意避開促音「っ」，免得落在單獨的音符上不好唱。', '');
out.push('## 對話（每小節）', '');
out.push('| 小節 | 千冬（前半） | 中文 | テト（後半） | 中文 |', '|---|---|---|---|---|');
for (let b = 0; b < song.bars; b++) {
  out.push(`| ${b + 1} | ${line('c-lead', b)} | ${L.tracks['c-lead'].zh[b]} | ${line('t-hook', b)} | ${L.tracks['t-hook'].zh[b]} |`);
}
out.push('', '## 其他兩軌', '');
out.push('| 小節 | テト人聲切片 | 中文 | 千冬和聲（上／下） |', '|---|---|---|---|');
for (let b = 0; b < song.bars; b++) {
  const h = L.tracks['c-harmony'];
  out.push(`| ${b + 1} | ${line('t-chops', b)} | ${L.tracks['t-chops'].zh[b]} | ${h.upper[b].join('')}ー／${h.lower[b].join('')}ー |`);
}
out.push('', `千冬和聲：${L.tracks['c-harmony'].zh[0]}`, '');
out.push('## 逐音對照（在 SynthV 填詞用）', '');
out.push('「格」是十六分音符的位置（0–15），「長」以十六分音符為單位。', '');
for (const [label, bars] of Object.entries(detail)) {
  out.push(`### ${label}`, '', '| 小節 | 格 | 長 | 音高 | 歌詞 |', '|---|---|---|---|---|');
  bars.forEach((notes, b) => notes.forEach((x) => out.push(`| ${b + 1} | ${x.s} | ${x.l} | ${pitch(x.n)} | ${x.w} |`)));
  out.push('');
}
fs.writeFileSync(path.join(ROOT, 'studio', 'LYRICS.md'), out.join('\n'));
const count = Object.values(detail).reduce((a, bars) => a + bars.reduce((c, n) => c + n.length, 0), 0);
console.log(`字數全部對上（${count} 個音），已寫出 studio/LYRICS.md`);
