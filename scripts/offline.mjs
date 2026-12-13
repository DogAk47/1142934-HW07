// 打包成單一 HTML 檔：雙擊就能在教室電腦上離線開啟（file://）。
// 做法和 HW06 相同：Vite 以 IIFE 格式建置，再把 JS、CSS 內嵌進 index.html。
// 音樂引擎（studio/samples-data.js、studio/song.js、studio/engine.js）也一起內嵌。
import { readFile, writeFile, access } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));

// 公開原始碼只有試聽用取樣，避免打包時把正式版的七段歌聲蓋掉。
const samples = await readFile(path.join(root, 'studio/samples-data.js'), 'utf8').catch((error) => {
  if (error.code === 'ENOENT') return '';
  throw error;
});
const requiredVocals = ['chifuyu-0', 'chifuyu-7', 'teto-0', 'teto-7', 'theme-chifuyu-0', 'theme-chifuyu-7', 'theme-teto-0'];
if (requiredVocals.some((key) => !samples.includes(`"${key}":"T2dnUw`))) {
  throw new Error('缺少正式版人聲，已保留原本的 1142934-HW07.html。開發試聽請使用 npm run dev。');
}

// 立繪原圖（assets/characters/*.png）比轉檔結果新，就先重新轉檔（tools/art/build-art.mjs，要 ffmpeg）
{
  const src = path.join(root, 'assets/characters');
  const manifest = path.join(src, 'game/art.json');
  const sources = readdirSync(src).filter((f) => /^(chifuyu|teto)-[\w-]+\.(png|webp|jpe?g)$/i.test(f));
  const built = existsSync(manifest) ? statSync(manifest).mtimeMs : 0;
  if (sources.some((f) => statSync(path.join(src, f)).mtimeMs > built)) {
    console.log('Character art changed, converting…');
    const r = spawnSync(process.execPath, [path.join(root, 'tools/art/build-art.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) console.warn('Art conversion failed; packing the previous assets/characters/game/');
  }
}
const result = await build({
  root,
  configFile: false,
  logLevel: 'error',
  base: './',
  build: {
    write: false,
    copyPublicDir: false,
    cssCodeSplit: false,
    lib: { entry: path.join(root, 'src/main.js'), name: 'OthelloMix', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const output = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
const js = output.find((o) => o.type === 'chunk' && o.isEntry).code;
const cssAsset = output.find((o) => o.type === 'asset' && o.fileName.endsWith('.css'));
const css = cssAsset ? cssAsset.source : '';

let html = await readFile(path.join(root, 'index.html'), 'utf8');
const inline = (code) => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';

// 音訊引擎（classic script，掛在 window.StudioAudio／GameAudio）：有就內嵌，沒有就略過
html = await replaceAsync(html, /<script src="((?:js|studio)\/[\w-]+\.js)"><\/script>/g, async (m, file) => {
  const p = path.join(root, file);
  try { await access(p); } catch { console.warn('skip missing', file); return ''; }
  return inline(await readFile(p, 'utf8'));
});

html = html.replace('</head>', () => '<style>' + css + '</style>\n</head>');
// 用函式取代，避免編譯後程式碼裡的 $ 符號被當成特殊字元
html = html.replace(/<script type="module" src="\/src\/main\.js"><\/script>/, () => inline(js));

// 第三方授權全文放在檔案開頭：
// three.js（MIT）要附版權聲明和授權全文，Vite 壓縮時會拿掉原本的 @license 註解；
// 兩套字型（SIL OFL 1.1）和軟體一起散布時，也要附上版權聲明和授權（assets/fonts/）。
{
  const text = async (p) => (await readFile(path.join(root, p), 'utf8')).trim().replace(/--/g, '- -'); // HTML 註解裡不能有 --
  const notice = [
    '<!--',
    'Third-party notices for software and fonts bundled in this file.',
    '',
    '== three.js == https://github.com/mrdoob/three.js',
    await text('node_modules/three/LICENSE'),
    '',
    '== DSEG7 Classic (font, unmodified) == https://github.com/keshikan/DSEG',
    await text('assets/fonts/DSEG-LICENSE.txt'),
    '',
    '== Cubic 11 / 俐方體11號 (font, unmodified) == https://github.com/ACh-K/Cubic-11',
    await text('assets/fonts/Cubic_11-OFL.txt'),
    '-->',
    '',
  ].join('\n');
  html = html.replace(/^(<!DOCTYPE html>\s*)/i, (m) => m + notice);
}

const target = path.join(root, '1142934-HW07.html');
await writeFile(target, html, 'utf8');
console.log('Offline game:', target, '(' + Buffer.byteLength(html) + ' bytes)');

async function replaceAsync(str, re, fn) {
  const parts = [];
  let last = 0;
  for (const m of str.matchAll(re)) {
    parts.push(str.slice(last, m.index), await fn(...m));
    last = m.index + m[0].length;
  }
  parts.push(str.slice(last));
  return parts.join('');
}
