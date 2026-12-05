// 驗證 bitboard 引擎的合法步與翻子：和陣列版規則交叉比對，並檢查 perft 標準值。
// 執行：node tests/test-movegen.mjs

import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';
const E = createOthelloEngine();

let failures = 0;
function fail(msg) {
  failures++;
  if (failures <= 10) console.error('FAIL:', msg);
}

// ---- perft（Othello 起始局面的標準值）
const PERFT = [1, 4, 12, 56, 244, 1396, 8200, 55092, 390216];
for (let d = 1; d < PERFT.length; d++) {
  const got = E.perft(R.initialBoard(), R.BLACK, d);
  console.log(`perft(${d}) = ${got}  ${got === PERFT[d] ? 'OK' : 'expected ' + PERFT[d]}`);
  if (got !== PERFT[d]) fail(`perft ${d}`);
}

// ---- 隨機對局交叉比對
let seed = 12345;
function rand() {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
}

let positions = 0;
for (let g = 0; g < 3000; g++) {
  let board = R.initialBoard();
  let player = R.BLACK;
  let passes = 0;
  while (passes < 2) {
    for (const p of [R.BLACK, R.WHITE]) {
      const ref = R.legalMoves(board, p);
      const got = E.legalMoves(board, p);
      positions++;
      if (ref.join() !== got.join()) fail(`moves game ${g}: ref ${ref} got ${got}`);
      for (const m of ref) {
        const rf = R.flipsFor(board, m, p).sort((a, b) => a - b).join();
        const ef = E.flips(board, p, m).join();
        if (rf !== ef) fail(`flips game ${g} sq ${m}: ref ${rf} got ${ef}`);
      }
    }
    const moves = R.legalMoves(board, player);
    if (!moves.length) {
      passes++;
      player = R.opponent(player);
      continue;
    }
    passes = 0;
    board = R.applyMove(board, moves[Math.floor(rand() * moves.length)], player).board;
    player = R.opponent(player);
  }
}
console.log(`cross-checked ${positions} positions`);
console.log(failures ? `${failures} FAILURES` : 'ALL OK');
process.exit(failures ? 1 : 0);
