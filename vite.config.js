import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'inline-studio-audio',
    apply: 'build',
    // 這三個傳統腳本需要依序執行。把音訊放在預覽頁內，不另輸出含人聲的資料包。
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/<script src="(studio\/(?:samples-data|song|engine)\.js)"><\/script>/g, (_, file) => {
          const code = readFileSync(new URL(file, import.meta.url), 'utf8');
          return '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
        });
      },
    },
  }],
  build: {
    chunkSizeWarningLimit: 800,
  },
});
