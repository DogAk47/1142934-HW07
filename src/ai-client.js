/*
 * AI 的 Web Worker 包裝。
 * 用 `?raw` 讀入 ai.js 的原始碼字串，拿掉 export 後加上 Worker 進入點，組成 Blob URL。
 * 好處：開發時、打包後、單檔離線版（file://）都跑同一份程式碼，也不怕被壓縮器改名。
 * Worker 開不起來時，改在主執行緒計算（畫面會頓一下，但照樣能下）。
 */
import aiSource from './ai.js?raw';
import { createOthelloEngine } from './ai.js';

const WORKER_MAIN = `
const engine = createOthelloEngine();
self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'think') {
    const r = engine.think(msg.board, msg.player, msg.timeLimit);
    r.id = msg.id;
    self.postMessage(r);
  }
};
self.postMessage({ type: 'ready' });
`;

export function createAIClient(timeLimit) {
  let worker = null;
  let pending = null;
  let fallback = null;
  let seq = 0;
  let url = null;

  function thinkSync(board, player, id, cb) {
    setTimeout(() => {
      fallback = fallback || createOthelloEngine();
      const r = fallback.think(board, player, timeLimit);
      r.id = id;
      cb(r);
    }, 20);
  }

  function start() {
    try {
      if (!url) {
        const src = aiSource.replace(/^export\s+/gm, '') + WORKER_MAIN;
        url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      }
      const w = new Worker(url);
      w.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === 'ready') return;
        if (pending && msg.id === pending.id) {
          const { cb } = pending;
          pending = null;
          cb(msg);
        }
      };
      w.onerror = (err) => {
        console.warn('AI worker error, switching to main thread', err);
        worker = null;
        const p = pending;
        pending = null;
        if (p) thinkSync(p.board, p.player, p.id, p.cb);
      };
      worker = w;
    } catch (err) {
      console.warn('Web Worker unavailable, AI runs on main thread', err);
      worker = null;
    }
  }

  start();

  return {
    get usesWorker() { return !!worker; },

    /** 請 AI 想一步；cb 收到 { move, score, depth, mode, nodes, timeMs }。 */
    think(board, player, cb) {
      const id = ++seq;
      if (worker) {
        pending = { id, cb, board, player };
        worker.postMessage({ type: 'think', id, board, player, timeLimit });
      } else {
        thinkSync(board, player, id, cb);
      }
    },

    /** 作廢進行中的計算：直接重開 worker，新一局不用等舊的搜尋跑完。 */
    cancel() {
      if (pending && worker) {
        worker.terminate();
        worker = null;
        start();
      }
      pending = null;
    },
  };
}
