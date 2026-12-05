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
