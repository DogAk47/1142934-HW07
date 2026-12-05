// 思考時間壓力測試：在各階段的實戰局面上呼叫 think(800ms)，確認每一步都不超過 1 秒。
// 執行：node tests/test-timing.mjs

import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';
const E = createOthelloEngine();
const helper = createOthelloEngine();

let seed = 4242;
function rand() {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
}

function positionWith(empties) {
  for (;;) {
    let board = R.initialBoard(), player = R.BLACK, ply = 0;
    for (;;) {
      if (R.countDiscs(board).empty === empties) {
        if (R.legalMoves(board, player).length > 1) return { board, player };
        break;
      }
      let moves = R.legalMoves(board, player);
      if (!moves.length) {
        player = R.opponent(player);
        moves = R.legalMoves(board, player);
        if (!moves.length) break;
      }
      const m = ply < 6 ? moves[Math.floor(rand() * moves.length)] : helper.think(board, player, 15, { noSolve: true }).move;
      board = R.applyMove(board, m, player).board;
      player = R.opponent(player);
      ply++;
    }
  }
}

let worst = 0;
for (const empties of [50, 40, 30, 24, 22, 21, 20, 19, 18, 16, 14, 10]) {
  const rows = [];
  for (let i = 0; i < 3; i++) {
    const { board, player } = positionWith(empties);
    const t0 = process.hrtime.bigint();
    const r = E.think(board, player, 800);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    worst = Math.max(worst, ms);
    rows.push(`${ms.toFixed(0)}ms ${r.mode}${r.mode === 'mid' ? ' d' + r.depth : ''}`);
  }
  console.log(`empties ${String(empties).padStart(2)}: ${rows.join(' | ')}`);
}
console.log(`worst ${worst.toFixed(1)} ms ${worst < 1000 ? 'OK' : 'TOO SLOW'}`);
