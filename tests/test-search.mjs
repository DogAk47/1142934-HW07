// 驗證搜尋的正確性：
// 1. 中盤 PVS（關掉置換表）要和最單純的 minimax 算出完全一樣的值
// 2. 終盤完全解要和暴力窮舉的精確分差一致
// 執行：node tests/test-search.mjs

import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';
const E = createOthelloEngine();

let seed = 2024;
function rand() {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
}

function randomPosition(plies) {
  for (;;) {
    let board = R.initialBoard(), player = R.BLACK, ok = true;
    for (let i = 0; i < plies; i++) {
      let moves = R.legalMoves(board, player);
      if (!moves.length) {
        player = R.opponent(player);
        moves = R.legalMoves(board, player);
        if (!moves.length) { ok = false; break; }
      }
      board = R.applyMove(board, moves[Math.floor(rand() * moves.length)], player).board;
      player = R.opponent(player);
    }
    if (ok && R.legalMoves(board, player).length) return { board, player };
  }
}

const WIN = 1000000;
function finalScore(board, p) {
  const c = R.countDiscs(board);
  let d = p === R.BLACK ? c.black - c.white : c.white - c.black;
  if (d > 0) d += c.empty; else if (d < 0) d -= c.empty;
  return d;
}

function plainMinimax(board, p, depth, passed) {
  if (depth === 0) return E.debugEval(board, p); // 和引擎一致：depth 0 直接評估（評估函數本身會處理終局）
  const moves = R.legalMoves(board, p);
  if (!moves.length) {
    if (passed) { const d = finalScore(board, p); return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0; }
    return -plainMinimax(board, R.opponent(p), depth, true);
  }
  let best = -Infinity;
  for (const m of moves) best = Math.max(best, -plainMinimax(R.applyMove(board, m, p).board, R.opponent(p), depth - 1, false));
  return best;
}

function bruteSolve(board, p, passed) {
  const moves = R.legalMoves(board, p);
  if (!moves.length) {
    if (passed) return finalScore(board, p);
    return -bruteSolve(board, R.opponent(p), true);
  }
  let best = -Infinity;
  for (const m of moves) best = Math.max(best, -bruteSolve(R.applyMove(board, m, p).board, R.opponent(p), false));
  return best;
}

let failures = 0;

// depth 0 時 minimax 直接回傳評估值，搜尋版本在 depth 0 也一樣；用 1~4 層比對
for (let t = 0; t < 150; t++) {
  const { board, player } = randomPosition(4 + Math.floor(rand() * 50));
  const depth = 1 + (t % 4);
  const a = plainMinimax(board, player, depth, false);
  const b = E.debugSearch(board, player, depth, true);
  if (a !== b) { failures++; if (failures < 10) console.error(`mid mismatch depth ${depth}: plain ${a} pvs ${b}`); }
}
console.log('midgame PVS vs plain minimax: done');

for (let t = 0; t < 150; t++) {
  const { board, player } = randomPosition(50 + Math.floor(rand() * 5)); // 剩 5~10 格
  const a = bruteSolve(board, player, false);
  const b = E.debugSolve(board, player);
  if (a !== b) { failures++; if (failures < 10) console.error(`solve mismatch: brute ${a} solver ${b}`); }
}
console.log('endgame solver vs brute force: done');

console.log(failures ? `${failures} FAILURES` : 'ALL OK');
process.exit(failures ? 1 : 0);
