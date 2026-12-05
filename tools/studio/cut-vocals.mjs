/*
 * 把 SynthV 算好的人聲（studio/synthv/render/*.wav）裁成遊戲用的 8 小節循環檔（studio/loops/*.wav）。
 * 用法：node tools/studio/cut-vocals.mjs，接著 node tools/studio/samples.mjs build。
 *
 * export-svp.mjs 寫的專案是「空 1 小節 + 同一段歌連唱 3 輪」，這裡只取中間那一輪：
 *   - 開頭帶著上一輪拖過來的尾音，結尾帶著下一輪第一個字的子音，和遊戲裡無限循環時一樣；
 *   - 但第 2 輪結尾和第 2 輪開頭是兩次不同的合成，直接首尾相接波形會跳（實測和聲上聲部跳 0.54，會爆音），
 *     所以最後 XFADE 秒淡出、同時淡入「第 1 輪接進第 2 輪前的那一小段」：
 *     循環播到結尾時聽到的正是原本接到第 2 輪開頭的聲音，接縫就連續了。
 * 千冬的和聲上、下兩聲部在這裡混成一軌（chifuyu-7）。
 * GAIN_DB 是每個檔的音量修正，用來對齊原本佔位人聲在混音裡的響度（數字的由來見 studio/DESIGN.md 第 7 節）。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RENDER = path.join(ROOT, 'studio', 'synthv', 'render');
const LOOPS = path.join(ROOT, 'studio', 'loops');
const SR = 48000;
const XFADE = 0.06;
const PRE_BARS = 1; // 要和 export-svp.mjs 一致

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'studio', 'song.js'), 'utf8'), sandbox);
const song = sandbox.window.STUDIO_SONG;
const BAR = (4 * 60) / song.bpm;

const OUTPUTS = {
  'chifuyu-0': { parts: ['chifuyu_lead'] },
  'chifuyu-7': { parts: ['chifuyu_harmony-upper', 'chifuyu_harmony-lower'] },
  'teto-0': { parts: ['teto_hook'] },
  'teto-7': { parts: ['teto_chops'] },
};
// 2026-12-04 量的：佔位人聲 vs SynthV 人聲經過同一條混音鏈的 K 加權響度差（LU）
const GAIN_DB = { 'chifuyu-0': 6.7, 'chifuyu-7': 2.6, 'teto-0': 5.9, 'teto-7': 5.0 };

function decode(file) {
  const raw = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', 'pipe:1'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/** 32 位元浮點 WAV：音量修正後峰值可能略超過 0 dBFS，不在這裡削波，交給打包時的 −1 dBFS 限幅器 */
function writeWavFloat(file, x) {
  const n = x.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8, 'latin1');
  b.write('fmt ', 12, 'latin1'); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(32, 34);
  b.write('data', 36, 'latin1'); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) b.writeFloatLE(x[i], 44 + i * 4);
  fs.writeFileSync(file, b);
}

/*
 * node tools/studio/cut-vocals.mjs theme：主題曲的副歌（export-svp.mjs 的 theme.svp）。
 * 只唱一次、不循環，所以不做交叉淡化：從副歌第一拍前 vocalPre 秒（「そ」的子音）取到最後一個音的尾巴。
 * 引擎會提早 vocalPre 秒開始播這個檔（song.js 的片段 pre），檔案長度照實際長度，不對齊 8 小節。
 */
const THEME_OUTPUTS = {
  'theme-chifuyu-0': ['theme_chifuyu-melody'],
  'theme-teto-0': ['theme_teto-melody'],
  'theme-chifuyu-7': ['theme_chifuyu-harmony'],
};
// 2026-12-05：副歌是兩人齊唱、一直在唱，照主歌的修正會比伴奏大太多（人聲單獨 −8.9 LUFS、整體 −8.2），
// 所以兩條主旋律各比主歌少 2.5 dB；和聲走 c-harmony 那條本來就小聲的軌（−15 dB），補到每條主旋律下面約 7 dB。
// 這樣三個檔的峰值都在 −1 dBFS 以下，打包時不會被限幅（和聲的高音 A♭5 最響，峰值 −1.3 dBFS）
const THEME_GAIN_DB = { 'theme-chifuyu-0': 4.2, 'theme-teto-0': 3.4, 'theme-chifuyu-7': 5.5 };
const THEME_TAIL = 0.4;

if (process.argv[2] === 'theme') {
  const pre = song.theme.vocalPre;
  const bars = song.theme.chorus.bars;
  const start = Math.round((PRE_BARS * BAR - pre) * SR);
  const len = Math.round((bars * BAR + pre + THEME_TAIL) * SR);
  const fadeIn = Math.round(0.005 * SR), fadeOut = Math.round(0.03 * SR);
  fs.mkdirSync(LOOPS, { recursive: true });
  for (const [key, parts] of Object.entries(THEME_OUTPUTS)) {
    const out = new Float32Array(len);
    for (const p of parts) {
      const file = path.join(RENDER, `${p}.wav`);
      if (!fs.existsSync(file)) throw new Error(`找不到 ${path.relative(ROOT, file)}：先在 SynthV 打開 studio/synthv/theme.svp 按渲染`);
      const x = decode(file);
      for (let i = 0; i < len && start + i < x.length; i++) out[i] += x[start + i];
    }
    const g = 10 ** (THEME_GAIN_DB[key] / 20);
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.min(1, (i + 1) / fadeIn, (len - i) / fadeOut);
      out[i] *= g * env;
      peak = Math.max(peak, Math.abs(out[i]));
    }
    writeWavFloat(path.join(LOOPS, `${key}.wav`), out);
    console.log(`${key}.wav ← ${parts.join(' + ')}  ${(len / SR).toFixed(3)} s（副歌第一拍在 ${pre} s）  峰值 ${(20 * Math.log10(peak)).toFixed(1)} dBFS`);
  }
  process.exit(0);
}

const a = Math.round((PRE_BARS + song.bars) * BAR * SR); // 第 2 輪開頭
const L = Math.round(song.bars * BAR * SR);
const N = Math.round(XFADE * SR);
fs.mkdirSync(LOOPS, { recursive: true });
for (const [key, { parts }] of Object.entries(OUTPUTS)) {
  const out = new Float32Array(L);
  for (const p of parts) {
    const file = path.join(RENDER, `${p}.wav`);
    if (!fs.existsSync(file)) throw new Error(`找不到 ${path.relative(ROOT, file)}：先在 SynthV 打開 studio/synthv/*.svp 按渲染`);
    const x = decode(file);
    if (x.length < a + L) throw new Error(`${p}.wav 太短（${(x.length / SR).toFixed(2)} s）`);
    for (let i = 0; i < L; i++) out[i] += x[a + i];
    // 結尾的交叉淡化：第 2 輪的結尾 → 第 1 輪接進第 2 輪前的那一段
    for (let i = 0; i < N; i++) {
      const th = ((i + 0.5) / N) * (Math.PI / 2);
      const j = L - N + i;
      out[j] += -x[a + j] + x[a + j] * Math.cos(th) + x[a - N + i] * Math.sin(th);
    }
  }
  const g = 10 ** (GAIN_DB[key] / 20);
  let peak = 0, sum = 0;
  for (let i = 0; i < L; i++) { out[i] *= g; peak = Math.max(peak, Math.abs(out[i])); sum += out[i] * out[i]; }
  const jump = Math.abs(out[L - 1] - out[0]);
  writeWavFloat(path.join(LOOPS, `${key}.wav`), out);
  console.log(`${key}.wav ← ${parts.join(' + ')}  ${(L / SR).toFixed(3)} s  峰值 ${(20 * Math.log10(peak)).toFixed(1)} dBFS  RMS ${(10 * Math.log10(sum / L)).toFixed(1)} dBFS  接縫跳動 ${jump.toFixed(4)}${peak > 0.89 ? `（打包時限幅約 ${(20 * Math.log10(peak / 0.89)).toFixed(1)} dB）` : ''}`);
}
