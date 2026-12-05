// 量測終盤完全解在不同空格數需要的時間（用 AI 自我對弈產生實戰局面）。
// 執行：node tests/bench-solve.mjs

import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';
const E = createOthelloEngine();

let seed = 77;
function rand() {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
}

// 自我對弈到指定空格數
function selfPlayTo(empties) {
  for (;;) {
    let board = R.initialBoard(), player = R.BLACK, ply = 0;
    for (;;) {
      if (R.countDiscs(board).empty === empties) {
        if (R.legalMoves(board, player).length) return { board, player };
        break;
      }
      let moves = R.legalMoves(board, player);
      if (!moves.length) {
        player = R.opponent(player);
        moves = R.legalMoves(board, player);
        if (!moves.length) break;
      }
      const m = ply < 4 ? moves[Math.floor(rand() * moves.length)]
        : E.think(board, player, 20, { noSolve: true }).move;
      board = R.applyMove(board, m, player).board;
      player = R.opponent(player);
      ply++;
    }
  }
}

for (const empties of [14, 16, 18, 20, 22]) {
  const times = [];
  for (let i = 0; i < 4; i++) {
    const { board, player } = selfPlayTo(empties);
    const t0 = Date.now();
    E.debugSolve(board, player);
    times.push(Date.now() - t0);
  }
  console.log(`empties ${empties}: exact solve ms ${times.join(', ')}`);
}
