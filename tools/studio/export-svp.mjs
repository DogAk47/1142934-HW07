/*
 * 把 studio/song.js 的人聲軌和 studio/lyrics.json 的歌詞直接寫成 Synthesizer V 專案檔（.svp），
 * 不經過 MIDI 匯入：音高、搖擺、歌詞、歌手、輸出設定都在這裡決定，改了歌就重跑一次。
 *
 * 用法：node tools/studio/export-svp.mjs
 * 產出：studio/synthv/chifuyu.svp（主旋律、和聲上、和聲下）
 *       studio/synthv/teto.svp（Hook、人聲切片）
 * 在 SynthV 打開，按「渲染」輸出 → WAV 會寫到 studio/synthv/render/，
 * 再跑 node tools/studio/cut-vocals.mjs 裁成 studio/loops/ 的循環檔。
 *
 * 為了讓循環接得起來：開頭空 1 小節（讓第一個子音有地方放），8 小節的歌連寫 3 輪，
 * 裁切時只取中間那一輪——第 8 小節的尾音會自然拖進第 1 小節、下一輪第一個字的子音也在尾巴上，
 * 跟遊戲裡無限循環時聽到的一樣。
 *
 * 非 ASCII 字一律寫成 \uXXXX（SynthV 自己存檔也是這樣），不怕系統語系不同讀成亂碼。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'studio', 'synthv');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'studio', 'song.js'), 'utf8'), sandbox);
const song = sandbox.window.STUDIO_SONG;
const LYRICS = JSON.parse(fs.readFileSync(path.join(ROOT, 'studio', 'lyrics.json'), 'utf8')).tracks;

export const BLICKS_PER_QUARTER = 705600000;
const STEP_B = BLICKS_PER_QUARTER / 4;
export const PRE_BARS = 1; // 開頭空幾小節
export const CYCLES = 3; // 連寫幾輪（取中間那輪）
const CYCLE_STEPS = song.steps;

// 在這台電腦的 SynthV 裡選歌手後存檔讀出來的值（2026-12-04，SynthV Studio Basic 1.11.2）
const DB = {
  chifuyu: { name: 'Hanakuma Chifuyu AI (Lite)', language: 'japanese', phoneset: 'romaji', languageOverride: '', phonesetOverride: '', backendType: 'SVR2AI', version: '100' },
  teto: { name: 'Kasane Teto (Lite)', language: 'japanese', phoneset: 'romaji', languageOverride: '', phonesetOverride: '', backendType: 'SVR2AI', version: '100' },
};

/** 和引擎 stepTime 相同的搖擺：奇數格往後推 (swing − 0.5) × 2 格。s 是從第 1 輪第 1 拍算起的格數 */
const blick = (s) => Math.round((PRE_BARS * 16 + s) * STEP_B + (Math.floor(s) % 2 === 1 ? (song.swing - 0.5) * 2 * STEP_B : 0));

function lyricsFor(id, voice, count) {
  const t = LYRICS[id];
  const words = (voice ? t[voice] : t.bars).flat();
  if (words.length !== count) throw new Error(`${id}${voice ? `（${voice}）` : ''}：${count} 個音，歌詞 ${words.length} 個字。先跑 node tools/studio/lyrics-check.mjs`);
  return words.map((w) => (w === 'ー' ? '-' : w)); // SynthV 的延音記號
}

/** 某條人聲軌拆成單聲部：[{ s, n, l, v }]，和聲取每個時間點的最高或最低音 */
function voiceLine(id, voice) {
  const t = [...song.tracks.chifuyu, ...song.tracks.teto].find((x) => x.id === id);
  const bySlot = new Map();
  for (const e of t.events) bySlot.set(e.s, [...(bySlot.get(e.s) || []), e]);
  const line = [...bySlot.values()].map((list) => {
    const sorted = [...list].sort((a, b) => a.n - b.n);
    return voice === 'lower' ? sorted[0] : sorted[sorted.length - 1];
  });
  return line.sort((a, b) => a.s - b.s);
}

const takes = () => ({ activeTakeId: 0, takes: [{ id: 0, expr: 0.0, liked: false }] });
const curve = () => ({ mode: 'cubic', points: [] });

/** 單聲部的音符清單 [{ s, n, l, w }] 轉成 SynthV 音符：下一個音的開頭決定這個音最多唱到哪（同一軌不能重疊） */
function toSv(all) {
  return all.map((e, i) => {
    const on = blick(e.s);
    const next = all[i + 1] ? blick(all[i + 1].s) : Infinity;
    const off = Math.min(blick(e.s + e.l), next);
    if (off - on < STEP_B * 0.5) throw new Error(`音太短：第 ${e.s} 格`);
    return {
      musicalType: 'singing', onset: on, duration: off - on, lyrics: e.w, phonemes: '', accent: '',
      pitch: e.n, detune: 0, instantMode: true,
      attributes: { evenSyllableDuration: true }, systemAttributes: { evenSyllableDuration: true },
      pitchTakes: takes(), timbreTakes: takes(),
    };
  });
}

function svNotes(line, words) {
  // 連寫 CYCLES 輪
  const all = [];
  for (let c = 0; c < CYCLES; c++) line.forEach((e, i) => all.push({ s: c * CYCLE_STEPS + e.s, n: e.n, l: e.l, w: words[i] }));
  return toSv(all);
}

function svTrack(name, singer, notes, order, color) {
  const uuid = crypto.randomUUID();
  return {
    name, dispColor: color, dispOrder: order, renderEnabled: true, // = 渲染面板裡這一軌的輸出勾選框
    mixer: { gainDecibel: 0.0, pan: 0.0, mute: false, solo: false, display: true },
    mainGroup: {
      name: 'main', uuid,
      parameters: Object.fromEntries(['pitchDelta', 'vibratoEnv', 'loudness', 'tension', 'breathiness', 'voicing', 'gender', 'toneShift'].map((k) => [k, curve()])),
      vocalModes: {}, notes,
    },
    mainRef: {
      groupID: uuid, blickAbsoluteBegin: 0, blickAbsoluteEnd: -1, blickOffset: 0, pitchOffset: 0, isInstrumental: false,
      systemPitchDelta: curve(), database: DB[singer], dictionary: '',
      voice: { vocalModeInherited: true, vocalModePreset: '', vocalModeParams: {} },
      pitchTakes: takes(), timbreTakes: takes(),
    },
    groups: [],
  };
}

function project(tracks, file) {
  const doc = {
    version: 153,
    time: { meter: [{ index: 0, numerator: 4, denominator: 4 }], tempo: [{ position: 0, bpm: song.bpm }] },
    library: [], tracks,
    renderConfig: {
      destination: path.join(OUT, 'render'), filename: file, numChannels: 1, aspirationFormat: 'noAspiration',
      bitDepth: 24, sampleRate: 48000, exportMixDown: false, exportPitch: false,
    },
  };
  // SynthV 存檔時非 ASCII 字都寫成 \uXXXX，這裡照做
  const json = JSON.stringify(doc).replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  fs.writeFileSync(path.join(OUT, `${file}.svp`), json);
}

fs.mkdirSync(path.join(OUT, 'render'), { recursive: true });
const COLORS = ['ff7db235', 'ff3e8ed0', 'ffd0613e'];
const only = process.argv[2]; // 'theme'：只寫主題曲副歌的專案

if (only !== 'theme') {
  const parts = {
    chifuyu: [['lead', 'c-lead', null], ['harmony-upper', 'c-harmony', 'upper'], ['harmony-lower', 'c-harmony', 'lower']],
    teto: [['hook', 't-hook', null], ['chops', 't-chops', null]],
  };
  let total = 0;
  for (const [singer, list] of Object.entries(parts)) {
    const tracks = list.map(([name, id, voice], k) => {
      const line = voiceLine(id, voice);
      const notes = svNotes(line, lyricsFor(id, voice, line.length));
      total += line.length;
      return svTrack(name, singer, notes, k, COLORS[k]);
    });
    project(tracks, singer);
  }
  const cycleSec = (CYCLE_STEPS / 4) * (60 / song.bpm);
  console.log(`寫出 studio/synthv/chifuyu.svp、teto.svp（${total} 個音 × ${CYCLES} 輪，${song.bpm} BPM，搖擺 ${song.swing}）`);
  console.log(`取用區段：${(PRE_BARS * 4 * 60 / song.bpm + cycleSec).toFixed(4)} s 起，長 ${cycleSec.toFixed(4)} s`);
}

/*
 * 主題曲的副歌（song.js 的 THEME.chorus）：不是循環，只唱一次，所以不用連寫 3 輪。
 * 開頭一樣空 1 小節，裁切時從副歌第一拍前一點開始取（留給「そ」的子音），見 cut-vocals.mjs。
 * 一個專案三軌，各自選歌手：千冬主旋律、テト主旋律（齊唱）、千冬上方和聲。
 */
const chorus = song.theme && song.theme.chorus;
if (chorus) {
  const rows = (list) => list.map(([b, s, n, l, w]) => ({ s: b * 16 + s, n, l, w: w === 'ー' ? '-' : w }));
  const tracks = [
    ['chifuyu-melody', 'chifuyu', rows(chorus.melody)],
    ['teto-melody', 'teto', rows(chorus.melody)],
    ['chifuyu-harmony', 'chifuyu', rows(chorus.harmony)],
  ].map(([name, singer, line], k) => svTrack(name, singer, toSv(line), k, COLORS[k]));
  project(tracks, 'theme');
  const bar = (4 * 60) / song.bpm;
  console.log(`寫出 studio/synthv/theme.svp（副歌 ${chorus.melody.length} 個音 × 2 人＋和聲 ${chorus.harmony.length} 個音）`);
  console.log(`副歌第一拍：${(PRE_BARS * bar).toFixed(4)} s`);
}
