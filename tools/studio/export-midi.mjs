/*
 * 把 studio/song.js 的四條人聲軌匯出成 MIDI，給 Synthesizer V（或任何歌聲合成軟體）匯入、填詞、算出人聲。
 * 算好的人聲照 studio/DESIGN.md「方案 B」放進 studio/loops/，再跑 `node tools/studio/samples.mjs build` 就會取代佔位人聲。
 *
 * 用法：node tools/studio/export-midi.mjs [--straight]
 *   預設把引擎的十六分搖擺（0.54）寫進音符時間，算出來的人聲才會和其他軌對齊；
 *   --straight 匯出完全對齊格線的版本（想在合成軟體裡自己調搖擺時用）。
 *
 * 和聲軌同時有兩個音，歌聲合成的一條軌只能唱一個音，所以拆成上、下兩個檔。
 *
 * 歌詞：studio/lyrics.json 的每個字會寫成音符開頭的歌詞事件（MIDI lyric meta，UTF-8），SynthV 匯入時會帶進去。
 *   「ー」寫成 SynthV 的延音記號「-」。另外在 studio/midi/romaji/ 匯出一份羅馬字版（純 ASCII），
 *   萬一 SynthV 讀日文出現亂碼就改用那一份。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'studio', 'midi');
const PPQ = 480;
const TICKS_PER_STEP = PPQ / 4;

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'studio', 'song.js'), 'utf8'), sandbox);
const song = sandbox.window.STUDIO_SONG;
const LYRICS = JSON.parse(fs.readFileSync(path.join(ROOT, 'studio', 'lyrics.json'), 'utf8')).tracks;

/** 假名 → 羅馬字（黑本式）。片假名先轉平假名；拗音（きゃ、しょ…）合成一個音節 */
const KANA = Object.fromEntries('あa いi うu えe おo かka きki くku けke こko がga ぎgi ぐgu げge ごgo さsa しshi すsu せse そso ざza じji ずzu ぜze ぞzo たta ちchi つtsu てte とto だda ぢji づzu でde どdo なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をwo んn'
  .split(' ').map((x) => [x[0], x.slice(1)]));
function romaji(word) {
  if (word === 'ー' || word === '-') return '-';
  const h = [...word].map((c) => (c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c)).join('');
  const small = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' };
  if (h.length === 2 && small[h[1]]) {
    const base = KANA[h[0]];
    if (!base) throw new Error(`不會轉的假名：${word}`);
    return (/^(shi|chi|ji)$/.test(base) ? base.slice(0, -1) : base.slice(0, -1) + 'y') + small[h[1]];
  }
  if (h.length !== 1 || !KANA[h]) throw new Error(`不會轉的假名：${word}`);
  return KANA[h];
}

/** 某軌（和聲指定 upper／lower）的歌詞，依時間順序攤平成一個音一個字 */
function lyricsFor(id, voice, count) {
  const t = LYRICS[id];
  if (!t) throw new Error(`lyrics.json 沒有 ${id}`);
  const words = (voice ? t[voice] : t.bars).flat();
  if (words.length !== count) throw new Error(`${id}${voice ? `（${voice}）` : ''}：${count} 個音，歌詞 ${words.length} 個字。先跑 node tools/studio/lyrics-check.mjs`);
  return words.map((w) => (w === 'ー' ? '-' : w));
}
const swing = process.argv.includes('--straight') ? 0.5 : song.swing;

/** 和引擎 stepTime 相同：奇數格往後推 (swing − 0.5) × 2 格 */
const tick = (s) => Math.round(s * TICKS_PER_STEP + (Math.floor(s) % 2 === 1 ? (swing - 0.5) * 2 * TICKS_PER_STEP : 0));

function vlq(n) {
  const out = [n & 0x7f];
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
  return out;
}

function chunk(type, bytes) {
  const b = Buffer.alloc(8 + bytes.length);
  b.write(type, 0, 'latin1');
  b.writeUInt32BE(bytes.length, 4);
  Buffer.from(bytes).copy(b, 8);
  return b;
}

const meta = (type, data) => [0xff, type, ...vlq(data.length), ...data];
const text = (s) => [...Buffer.from(s, 'utf8')];

/** events：[{ at, bytes }]，依時間排序後轉成 delta time */
function track(name, events) {
  events.sort((a, b) => a.at - b.at || a.order - b.order);
  const bytes = [0, ...meta(0x03, text(name))];
  let last = 0;
  for (const e of events) {
    bytes.push(...vlq(e.at - last), ...e.bytes);
    last = e.at;
  }
  bytes.push(...vlq(Math.max(0, song.steps * TICKS_PER_STEP - last)), ...meta(0x2f, []));
  return chunk('MTrk', bytes);
}

function writeMidi(file, name, notes, words) {
  const usPerBeat = Math.round(60e6 / song.bpm);
  const conductor = track(`${song.title} · ${song.bpm} BPM`, [
    { at: 0, order: 0, bytes: meta(0x51, [usPerBeat >> 16, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff]) },
    { at: 0, order: 1, bytes: meta(0x58, [4, 2, 24, 8]) },
    { at: 0, order: 2, bytes: meta(0x59, [0xfc, 1]) }, // 4 個降記號、小調 = F 小調
  ]);
  const evs = [];
  for (const n of notes) {
    const on = tick(n.s);
    // 同一條人聲軌不能重疊：結束點最多到下一個音開始前
    const off = Math.max(on + 30, Math.min(tick(n.s + n.l), n.next != null ? tick(n.next) : Infinity));
    const vel = Math.max(1, Math.min(127, Math.round(n.v * 127)));
    evs.push({ at: on, order: 1, bytes: [0x90, n.n, vel] }, { at: off, order: 0, bytes: [0x80, n.n, 0] });
  }
  // 歌詞事件放在音符開頭（同一刻的前一個音先結束、再寫歌詞、再開新音）
  notes.forEach((n, i) => evs.push({ at: tick(n.s), order: 0.5, bytes: meta(0x05, text(words[i])) }));
  const header = Buffer.alloc(14);
  header.write('MThd', 0, 'latin1');
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8); // format 1
  header.writeUInt16BE(2, 10); // 指揮軌 + 人聲軌
  header.writeUInt16BE(PPQ, 12);
  fs.writeFileSync(file, Buffer.concat([header, conductor, track(name, evs)]));
}

/** 單聲部：依時間排序，記下一個音的開始格 */
function mono(evs) {
  const sorted = [...evs].sort((a, b) => a.s - b.s);
  return sorted.map((e, i) => ({ ...e, next: sorted[i + 1] ? sorted[i + 1].s : null }));
}

const ROMAJI = path.join(OUT, 'romaji');
fs.mkdirSync(ROMAJI, { recursive: true });
const written = [];
/** 同一份音符寫兩次：日文假名版（studio/midi/）與羅馬字版（studio/midi/romaji/） */
function writeBoth(file, name, notes, words) {
  writeMidi(path.join(OUT, file), name, notes, words);
  writeMidi(path.join(ROMAJI, file), name, notes, words.map(romaji));
  written.push(file);
}
for (const side of ['chifuyu', 'teto']) {
  song.tracks[side].forEach((t, k) => {
    if (!t.vocal) return;
    const who = side === 'chifuyu' ? '千冬' : 'テト';
    const base = `${side}-${k}_${t.id}`;
    const bySlot = new Map();
    for (const e of t.events) bySlot.set(e.s, [...(bySlot.get(e.s) || []), e]);
    const poly = [...bySlot.values()].some((list) => list.length > 1);
    if (!poly) {
      const notes = mono(t.events);
      writeBoth(`${base}.mid`, `${who} ${t.name}`, notes, lyricsFor(t.id, null, notes.length));
      return;
    }
    // 和聲：每個時間點的最高音一個檔、最低音一個檔
    const hi = [], lo = [];
    for (const list of bySlot.values()) {
      const sorted = [...list].sort((a, b) => a.n - b.n);
      lo.push(sorted[0]);
      hi.push(sorted[sorted.length - 1]);
    }
    const up = mono(hi), down = mono(lo);
    writeBoth(`${base}_上.mid`, `${who} ${t.name}（上）`, up, lyricsFor(t.id, 'upper', up.length));
    writeBoth(`${base}_下.mid`, `${who} ${t.name}（下）`, down, lyricsFor(t.id, 'lower', down.length));
  });
}
console.log(`swing ${swing}，附歌詞，寫入 studio/midi/（假名）與 studio/midi/romaji/（羅馬字）：\n  ${written.join('\n  ')}`);
