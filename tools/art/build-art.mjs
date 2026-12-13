// 立繪轉檔：assets/characters/*.png（Codex 生的原圖）→ assets/characters/game/（遊戲實際打包的檔案）。
//   node tools/art/build-art.mjs        （npm run art）
//
// 做的事：
// - 每個姿勢裁掉透明邊，縮成 SCALE 倍，轉成 WebP。
// - 閉眼、張嘴兩張改圖只取和待機圖不一樣的那一小塊（臉），邊緣羽化，疊在待機圖上用。
// - 分層用的千冬表情另保留原尺寸臉部區域，與 chifuyu-demo/build.mjs 相同。
// - 寫 art.json：每張裁切的位置（原圖座標），程式靠它把各姿勢的腳底對齊同一條地板線。
// 需要 ffmpeg / ffprobe（解碼和編碼都交給它，所以不必在專案裡裝影像套件）。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const SRC = path.join(root, 'assets/characters');
const OUT = path.join(SRC, 'game');
const SIDES = ['chifuyu', 'teto'];
const POSES = ['idle', 'act', 'win', 'lose'];
const SCALE = 0.75;      // 1536 高 → 1152 高；舞台上立繪最多約 800 px 高，留一點餘裕
const QUALITY = 90;
const ICON_SIZE = 192;   // 比數條頭像 40 px，高 DPI 螢幕也夠
const ALIGN = 4;         // 裁切座標取 4 的倍數，乘 0.75 後還是整數，改圖才對得準
const MARGIN = 8;        // 裁切留邊（原圖 px）
const PATCH_PAD = 12;    // 改圖小塊往外多取幾 px（這圈和待機圖一樣，羽化後看不出接縫）
const FEATHER = 8;

function find(name) {
  for (const ext of ['png', 'webp', 'jpg', 'jpeg']) {
    const p = path.join(SRC, `${name}.${ext}`);
    if (existsSync(p)) return p;
  }
  return null;
}

function run(cmd, args, input) {
  const r = spawnSync(cmd, args, { input, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr?.toString() || r.error}`);
  return r.stdout;
}

/** 解碼成 RGBA：{ w, h, data: Uint8Array } */
function load(file) {
  const [w, h] = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
    '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
  const data = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  if (data.length !== w * h * 4) throw new Error(`unexpected size for ${file}`);
  return { w, h, data: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}

/** 從 img 切出 rect，縮 scale 倍後存成 WebP */
function save(img, [x0, y0, x1, y1], scale, file, transform) {
  const w = x1 - x0, h = y1 - y0;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = ((y0 + y) * img.w + x0) * 4;
    buf.set(img.data.subarray(src, src + w * 4), y * w * 4);
  }
  // 全透明像素的 RGB 歸零：縮圖和 GPU 取樣時邊緣才不會混進奇怪的顏色（立繪本來就有深色描邊）
  for (let i = 0; i < buf.length; i += 4) if (buf[i + 3] === 0) buf[i] = buf[i + 1] = buf[i + 2] = 0;
  transform?.(buf, w, h);
  const sw = Math.round(w * scale), sh = Math.round(h * scale);
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-',
    '-vf', `scale=${sw}:${sh}:flags=lanczos`, '-c:v', 'libwebp', '-quality', String(QUALITY),
    '-compression_level', '6', '-pix_fmt', 'yuva420p', '-frames:v', '1', file], buf);
}

const floorTo = (v) => Math.floor(v / ALIGN) * ALIGN;
const ceilTo = (v) => Math.ceil(v / ALIGN) * ALIGN;

/** 不透明部分的外框，留邊後對齊 ALIGN */
function contentRect(img, minAlpha = 8) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.data[(y * img.w + x) * 4 + 3] < minAlpha) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) throw new Error('image is fully transparent');
  return [Math.max(0, floorTo(x0 - MARGIN)), Math.max(0, floorTo(y0 - MARGIN)),
    Math.min(img.w, ceilTo(x1 + 1 + MARGIN)), Math.min(img.h, ceilTo(y1 + 1 + MARGIN))];
}

/** 腳底：不透明像素最下面那一列 */
function feetY(img) {
  for (let y = img.h - 1; y >= 0; y--) {
    for (let x = 0; x < img.w; x++) if (img.data[(y * img.w + x) * 4 + 3] >= 128) return y + 1;
  }
  return img.h;
}

/** 改圖和待機圖不一樣的範圍 */
function diffRect(a, b) {
  if (a.w !== b.w || a.h !== b.h) throw new Error('variant size differs from idle');
  let x0 = a.w, y0 = a.h, x1 = -1, y1 = -1, count = 0;
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const i = (y * a.w + x) * 4;
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a.data[i + c] - b.data[i + c]));
      if (d <= 24) continue;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  if (area > a.w * a.h * 0.08) {
    console.warn(`  ! variant differs over a large area (${x1 - x0 + 1}×${y1 - y0 + 1}); was it edited from idle?`);
  }
  return {
    rect: [Math.max(0, floorTo(x0 - PATCH_PAD)), Math.max(0, floorTo(y0 - PATCH_PAD)),
      Math.min(a.w, ceilTo(x1 + 1 + PATCH_PAD)), Math.min(a.h, ceilTo(y1 + 1 + PATCH_PAD))],
    count,
  };
}

/** 外圈 FEATHER px 的 alpha 漸淡，疊上去看不出方框 */
function feather(buf, w, h) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (d >= FEATHER) continue;
      const i = (y * w + x) * 4 + 3;
      buf[i] = Math.round(buf[i] * ((d + 0.5) / FEATHER));
    }
  }
}

// ---------------------------------------------------------------- main

if (existsSync(OUT)) {
  for (const f of readdirSync(OUT)) if (/\.(webp|json)$/.test(f)) rmSync(path.join(OUT, f));
} else {
  mkdirSync(OUT, { recursive: true });
}

const manifest = { scale: SCALE, sides: {} };
let total = 0;
const report = (file) => {
  const size = statSync(file).size;
  total += size;
  console.log(`  ${path.basename(file).padEnd(22)} ${(size / 1024).toFixed(0).padStart(5)} KB`);
};

for (const side of SIDES) {
  const idleFile = find(`${side}-idle`);
  if (!idleFile) { console.log(`${side}: no idle art, skipped`); continue; }
  console.log(side);
  const idle = load(idleFile);
  const entry = { canvas: [idle.w, idle.h], floor: feetY(idle), poses: {}, patches: {} };

  for (const pose of POSES) {
    const file = pose === 'idle' ? idleFile : find(`${side}-${pose}`);
    if (!file) { console.log(`  (no ${pose})`); continue; }
    const img = pose === 'idle' ? idle : load(file);
    if (img.w !== idle.w || img.h !== idle.h) throw new Error(`${side}-${pose} canvas differs from idle`);
    const rect = contentRect(img);
    const out = path.join(OUT, `${side}-${pose}.webp`);
    save(img, rect, SCALE, out);
    entry.poses[pose] = rect;
    report(out);
  }

  for (const kind of ['blink', 'mouth']) {
    const file = find(`${side}-idle-${kind}`);
    if (!file) continue;
    // 千冬的獨立眼瞼、虹膜及口型與展示頁共用原尺寸座標，不經 WebP 縮放。
    if (side === 'chifuyu') {
      run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', 'format=rgba,crop=184:156:432:160',
        '-frames:v', '1', path.join(OUT, 'chifuyu-rig-' + kind + '.png')]);
    }
    const img = load(file);
    const d = diffRect(idle, img);
    if (!d) { console.log(`  (${kind} identical to idle)`); continue; }
    const out = path.join(OUT, `${side}-${kind}.webp`);
    save(img, d.rect, SCALE, out, feather);
    entry.patches[kind] = d.rect;
    report(out);
  }

  const iconFile = find(`${side}-icon`);
  if (iconFile) {
    const icon = load(iconFile);
    const out = path.join(OUT, `${side}-icon.webp`);
    save(icon, [0, 0, icon.w, icon.h], ICON_SIZE / Math.max(icon.w, icon.h), out);
    report(out);
  }
  manifest.sides[side] = entry;
}

writeFileSync(path.join(OUT, 'art.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`total ${(total / 1024).toFixed(0)} KB → ${path.relative(root, OUT)}`);
