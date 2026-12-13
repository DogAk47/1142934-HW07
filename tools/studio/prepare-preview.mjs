// 新下載的原始碼使用開放授權取樣。保留製作機上已存在的完整音訊包。
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const studio = new URL('../../studio/', import.meta.url);
const output = new URL('samples-data.js', studio);

if (!existsSync(output)) {
  const meta = JSON.parse(await readFile(new URL('samples-meta.json', studio), 'utf8'));
  const data = {};
  for (const key of Object.keys(meta)) {
    if (!/^[a-z0-9-]+$/i.test(key)) throw new Error(`不支援的取樣名稱：${key}`);
    data[key] = await readFile(new URL(`samples/${key}.ogg`, studio), 'base64');
  }
  const source = '/* 開發試聽用，來源與授權見 studio/CREDITS.md */\n'
    + `window.STUDIO_SAMPLES=${JSON.stringify({ meta, data })};\n`;
  await writeFile(output, source, { flag: 'wx' });
  console.log(`已準備 ${Object.keys(data).length} 個取樣，人聲使用母音佔位。完整遊戲請開啟 1142934-HW07.html。`);
}
