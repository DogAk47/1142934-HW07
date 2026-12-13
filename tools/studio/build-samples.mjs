/*
 * 把 tools/studio/cache/ 的原始取樣處理成遊戲用的小檔：
 *   對齊起音 → 裁長度 → 尾端淡出 → 峰值正規化 → 單聲道 Ogg Vorbis
 * 人聲佔位（低音男聲「あ」）另外升高：短音直接升八度（vocal chop 的質感），
 * 長音用 rubberband 保留共振峰升八度、再把共振峰略升 3 半音，聽起來比較接近女聲。
 * 輸出 studio/samples/*.ogg 與 studio/samples-data.js（base64，file:// 也能用）。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// noteToMidi 由 samples.mjs 傳進來（避免循環 import）

const SR = 44100;

function decode(file, filters = []) {
  const args = ['-hide_banner', '-loglevel', 'error', '-i', file];
  if (filters.length) args.push('-af', filters.join(','));
  args.push('-ac', '1', '-ar', String(SR), '-f', 'f32le', '-');
  const buf = execFileSync('ffmpeg', args, { maxBuffer: 1 << 28 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function encodeOgg(pcm, dest, quality) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-',
    '-c:a', 'libvorbis', '-q:a', String(quality), dest], { input: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength) });
}

/** 10 ms 視窗的 RMS 包絡 */
function envelope(x, win = Math.round(0.01 * SR)) {
  const e = new Float32Array(x.length);
  let acc = 0;
  for (let i = 0; i < x.length; i++) {
    acc += x[i] * x[i];
    if (i >= win) acc -= x[i - win] * x[i - win];
    e[i] = Math.sqrt(Math.max(0, acc) / win);
  }
  return e;
}

/**
 * 從起音前 pre 秒開始；裁到 maxSeconds，尾端用餘弦淡出。
 * onset 是判定起音的門檻（峰值的比例）：預設 2%（第一個聲音出現就算）；
 * 弦樂群撥奏要用 50%：各聲部撥的時間不齊，零星的第一聲比主體早了 30–120 ms，聽起來會拖拍。
 */
function shape(x, maxSeconds, { onset = 0.02, pre = 0.0015, fade = 0.001 } = {}) {
  let on = 0;
  if (onset > 0.1) {
    const e = envelope(x);
    let pk = 0;
    for (const v of e) pk = Math.max(pk, v);
    while (on < e.length && e[on] < pk * onset) on++;
    on = Math.max(0, on - Math.round(0.005 * SR)); // 包絡視窗會晚半個視窗
  } else {
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    while (on < x.length && Math.abs(x[on]) < peak * onset) on++;
  }
  const start = Math.max(0, on - Math.round(pre * SR));
  const len = Math.min(x.length - start, Math.round(maxSeconds * SR));
  const y = x.slice(start, start + len);
  const fadeIn = Math.min(start > 0 ? Math.round(fade * SR) : 0, len);
  for (let i = 0; i < fadeIn; i++) y[i] *= i / fadeIn;
  // 自然結束的取樣不用淡出太長；被裁掉的才淡出最後 30%（最多 0.45 s）
  const cut = x.length - start > len;
  const fadeOut = cut ? Math.min(Math.round(len * 0.3), Math.round(0.45 * SR)) : Math.round(0.01 * SR);
  for (let i = 0; i < fadeOut; i++) y[len - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeOut);
  return y;
}

/**
 * 弦樂長音：VSCO 小提琴群的 sustain 錄音是慢慢漸強的，實測要 0.8–2.2 秒才到峰值的一半
 * （一小節才 1.94 秒），直接用會整個晚進來、聽起來不在拍子上。
 * 所以不從檔頭用，而是找錄音裡「最小音量最大」的一段（最響、最平穩），從那裡切進去，
 * 開頭 25 ms 淡入當作快速運弓的起音，長度 maxSeconds，尾端淡出。
 */
function steadySustain(x, maxSeconds) {
  // 200 ms 的包絡：夠長才不會把顫音的起伏當成音量變化；e[i] 是 [i − win, i] 這段的 RMS
  const win = Math.round(0.2 * SR);
  const e = envelope(x, win);
  const len = Math.min(x.length, Math.round(maxSeconds * SR));
  const judge = Math.round(2.4 * SR); // 一小節加釋音
  const hop = Math.round(0.05 * SR);
  let best = 0, bestMin = -1;
  for (let s = Math.round(0.3 * SR); s + Math.max(len, judge) <= x.length; s += hop) {
    let mn = Infinity;
    for (let i = s + win; i <= s + judge; i += 256) mn = Math.min(mn, e[i]);
    if (mn > bestMin) { bestMin = mn; best = s; }
  }
  const y = x.slice(best, best + len);
  const fadeIn = Math.round(0.025 * SR);
  for (let i = 0; i < fadeIn; i++) y[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeIn);
  const fadeOut = Math.min(Math.round(len * 0.3), Math.round(0.45 * SR));
  for (let i = 0; i < fadeOut; i++) y[len - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeOut);
  return y;
}

/**
 * YIN 基頻估計（de Cheveigné & Kawahara 2002）。只在預期根音 ±5 半音內找，避免八度誤判。
 * 回傳和 root 的差（cents），量不到就回傳 0。
 */
function tuneCents(y, root, from = 0.04) {
  const f0s = [];
  const W = root < 45 ? 4096 : 2048;
  const tMin = Math.floor(SR / (440 * 2 ** ((root + 5 - 69) / 12)));
  const tMax = Math.ceil(SR / (440 * 2 ** ((root - 5 - 69) / 12)));
  for (let s = Math.round(from * SR); s + W + tMax < y.length && f0s.length < 12; s += W / 2) {
    const d = new Float64Array(tMax + 2);
    for (let t = 1; t <= tMax + 1; t++) {
      let acc = 0;
      for (let i = 0; i < W; i++) { const v = y[s + i] - y[s + i + t]; acc += v * v; }
      d[t] = acc;
    }
    let run = 0;
    const cm = new Float64Array(tMax + 2);
    for (let t = 1; t <= tMax + 1; t++) { run += d[t]; cm[t] = d[t] * t / (run || 1); }
    let best = -1;
    for (let t = tMin; t <= tMax; t++) {
      if (cm[t] < 0.2 && cm[t] <= cm[t - 1] && cm[t] <= cm[t + 1]) { best = t; break; }
    }
    if (best < 0) continue;
    const a = cm[best - 1], b = cm[best], c = cm[best + 1];
    const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
    f0s.push(SR / (best + shift));
  }
  if (f0s.length < 2) return 0;
  f0s.sort((p, q) => p - q);
  const f0 = f0s[f0s.length >> 1];
  return Math.round(1200 * Math.log2(f0 / (440 * 2 ** ((root - 69) / 12))));
}

function normalize(y, target = 0.89) {
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? target / peak : 1;
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return { gainDb: 20 * Math.log10(g), y };
}

/**
 * 多支麥克風同時收的鼓：各層相對音量（dB）。第一層是基準。
 * 大鼓：鼓內＋次低頻＋近距離房間；軍鼓：上方＋下方（響弦）＋近距離房間。
 */
const LAYER_DB = {
  'kick:in': 0, 'kick:sub': -2, 'kick:room': -3,
  'snare:top': 0, 'snare:bot': -8, 'snare:room': -2,
};
const LAYER_ORDER = ['in', 'top', 'sub', 'bot', 'room'];

/**
 * 把同一擊的幾支麥克風疊成一個取樣。檔案都從同一時間點開始，所以直接相加就對齊；
 * 下方麥克風常和上方極性相反，用起音後 60 ms 的相關係數判斷，負相關就反相再加。
 */
function mixLayers(items, CACHE) {
  items = [...items].sort((a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer));
  const piece = items[0].key.split('-')[0];
  const layers = items.map((m) => ({ m, x: decode(path.join(CACHE, m.lib, m.path)) }));
  const base = layers[0].x;
  let peak = 0;
  for (const v of base) peak = Math.max(peak, Math.abs(v));
  let on = 0;
  while (on < base.length && Math.abs(base[on]) < peak * 0.05) on++;
  const win = Math.round(0.06 * SR);
  const out = new Float32Array(Math.max(...layers.map((l) => l.x.length)));
  const flips = [];
  for (const { m, x } of layers) {
    let corr = 0;
    if (x !== base) for (let i = on; i < Math.min(on + win, x.length, base.length); i++) corr += x[i] * base[i];
    const sign = corr < 0 ? -1 : 1;
    if (sign < 0) flips.push(m.layer);
    const g = sign * 10 ** ((LAYER_DB[`${piece}:${m.layer}`] ?? 0) / 20);
    for (let i = 0; i < x.length; i++) out[i] += g * x[i];
  }
  return { x: out, flips };
}

export function build({ CACHE, OUT_DIR, DATA_JS, LIBS, noteToMidi }) {
  const manifest = JSON.parse(fs.readFileSync(path.join(CACHE, 'manifest.json'), 'utf8'));
  const layerGroups = new Map();
  for (const m of manifest) if (m.layer) layerGroups.set(m.key, [...(layerGroups.get(m.key) || []), m]);
  const layered = new Set();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const libs = Object.fromEntries(LIBS.map((l) => [l.id, l]));
  const meta = {};
  const data = {};
  let rawSeconds = 0;

  for (const m of manifest) {
    if (m.key === '_sfz') continue;
    const lib = libs[m.lib];
    const src = path.join(CACHE, m.lib, m.path);
    let key = m.key;
    let root = m.root ?? null;
    const filters = [];
    let maxSeconds = m.maxSeconds ?? lib.maxSeconds ?? 2;

    if (m.lib === 'bass') {
      const [, name, vel] = key.match(/^bass-([a-g]b?\d)-(mf|f)$/);
      root = noteToMidi(name);
      key = `bass-${root}-${vel === 'f' ? 'v2' : 'v1'}`;
    }
    if (m.vox === 'short') {
      // 升八度、共振峰跟著升（不保留），長度不變：常見的 vocal chop 音色
      filters.push('rubberband=pitch=2:pitchq=quality');
      root += 12;
      maxSeconds = 0.4;
      key = `voxs-${root}-${key.endsWith('r2') ? 'r2' : 'r1'}`;
    }
    if (m.vox === 'long') {
      const formant = 2 ** (3 / 12);
      filters.push(`asetrate=${Math.round(SR * formant)}`, `aresample=${SR}`, `rubberband=pitch=${(2 / formant).toFixed(5)}:formant=preserved:pitchq=quality`);
      root += 12;
      key = `voxl-${root}`;
    }

    let x;
    if (m.layer) {
      if (layered.has(key)) continue;
      layered.add(key);
      const mixed = mixLayers(layerGroups.get(key), CACHE);
      x = mixed.x;
      if (mixed.flips.length) console.log(`${key}：${mixed.flips.join('、')} 反相後疊加`);
    } else {
      x = decode(src, filters);
    }
    let shaped;
    if (key.startsWith('strings')) shaped = steadySustain(x, maxSeconds);
    else if (key.startsWith('pizz')) shaped = shape(x, maxSeconds, { onset: 0.5, pre: 0.008, fade: 0.004 });
    else shaped = shape(x, maxSeconds);
    const { y, gainDb } = normalize(shaped);
    rawSeconds += y.length / SR;
    // 實測音準：人聲與貝斯會偏，記下 cents，播放時用 detune 補回來（差太多視為量錯，不補）
    let tune = 0;
    if (root != null && /^(vox|bass|rhodes|wurli|pizz|strings|gtr|cgtr)/.test(key)) {
      const c = tuneCents(y, root, m.lib === 'vox' ? 0.03 : 0.08);
      if (Math.abs(c) <= 110 && Math.abs(c) >= 8) tune = c;
    }
    const dest = path.join(OUT_DIR, `${key}.ogg`);
    encodeOgg(y, dest, m.lib === 'piano' || m.lib === 'rhodes' || key.startsWith('cgtr') ? 4 : 3);
    data[key] = fs.readFileSync(dest).toString('base64');
    meta[key] = {
      lib: m.lib,
      ...(root != null ? { root } : {}),
      ...(m.vel ? { vel: m.vel } : {}),
      ...(tune ? { tune } : {}),
      dur: +(y.length / SR).toFixed(3),
      gainDb: +gainDb.toFixed(1),
    };
  }

  const loops = buildLoops(path.join(path.dirname(DATA_JS), 'loops'), OUT_DIR);

  const keys = Object.keys(data).sort();
  const body = keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(data[k])}`).join(',\n');
  const sortedMeta = Object.fromEntries(keys.map((k) => [k, meta[k]]));
  const metaJson = JSON.stringify(sortedMeta);
  // 開發試聽僅需公開取樣的參數，整段人聲由本機單獨打包。
  fs.writeFileSync(path.join(path.dirname(DATA_JS), 'samples-meta.json'), JSON.stringify(sortedMeta, null, 2) + '\n');
  const loopKeys = Object.keys(loops).sort();
  const loopBody = loopKeys.length
    ? `,\nloops:{\n${loopKeys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(loops[k])}`).join(',\n')}\n}`
    : '';
  fs.writeFileSync(DATA_JS,
    '/* 由 tools/studio/samples.mjs build 產生，請勿手改。來源與授權見 studio/CREDITS.md */\n'
    + `window.STUDIO_SAMPLES={meta:${metaJson},\ndata:{\n${body}\n}${loopBody}};\n`);
  const size = fs.statSync(DATA_JS).size;
  console.log(`${keys.length} samples, ${loopKeys.length} loops, ${rawSeconds.toFixed(0)} s audio, samples-data.js ${(size / 1e6).toFixed(2)} MB`);
}

/**
 * 方案 B：studio/loops/ 裡放自己做的整段音檔（例如 SynthV 算好的人聲），
 * 檔名 chifuyu-0.wav … teto-7.wav（也接受 mp3/ogg/flac/m4a），長度 8 小節 = 15.48 秒，從第 1 拍開始。
 * 有檔的那一軌就改播這個檔，沒有的照樣由程式彈奏。只讀這個資料夾，不碰 VOICE/。
 */
function buildLoops(dir, outDir) {
  const loops = {};
  if (!fs.existsSync(dir)) return loops;
  for (const f of fs.readdirSync(dir).sort()) {
    const m = f.match(/^((?:theme-)?(?:chifuyu|teto)-[0-7])\.(wav|mp3|ogg|flac|m4a)$/i);
    if (!m) {
      if (!f.startsWith('.') && !/\.(md|txt)$/i.test(f)) console.warn(`loops：略過 ${f}（檔名要像 chifuyu-0.wav、teto-7.wav、theme-chifuyu-0.wav）`);
      continue;
    }
    const key = m[1].toLowerCase();
    const theme = key.startsWith('theme-'); // 主題曲副歌的人聲（只播一次）
    const dest = path.join(outDir, `loop-${key}.ogg`);
    // 立體聲（主題曲的檔本來就是單聲道人聲，用單聲道省一半）、限制峰值 −1 dBFS、Ogg q4；
    // 循環檔的長度由引擎載入時對齊 8 小節，主題曲的檔照原長
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, f),
      '-af', 'alimiter=limit=0.89:level=disabled', '-ac', theme ? '1' : '2', '-ar', String(SR), '-c:a', 'libvorbis', '-q:a', '4', dest]);
    loops[key] = fs.readFileSync(dest).toString('base64');
    console.log(`loop ${key} ← ${f}`);
  }
  return loops;
}
