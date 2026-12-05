// AI 棋力與思考時間測試。
// 執行：node tests/test-strength.mjs [每步毫秒=150] [每種對手局數=20] [只跑某個對手]

import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';

const TIME = Number(process.argv[2] || 150);
const GAMES = Number(process.argv[3] || 20);

let seed = 987654321;
function rand() {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
}

// ---------- 對手們（陣列版，和引擎完全獨立的實作）
const WEIGHTS = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, -1, -1, -1, -1, -2, 10,
  5, -2, -1, -1, -1, -1, -2, 5,
  5, -2, -1, -1, -1, -1, -2, 5,
  10, -2, -1, -1, -1, -1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];

function staticEval(board, p) {
  const o = R.opponent(p);
  let s = 0;
  for (let i = 0; i < 64; i++) {
    if (board[i] === p) s += WEIGHTS[i];
    else if (board[i] === o) s -= WEIGHTS[i];
  }
  s += 5 * (R.legalMoves(board, p).length - R.legalMoves(board, o).length);
  return s;
}

function alphabeta(board, p, depth, alpha, beta) {
  const moves = R.legalMoves(board, p);
  const o = R.opponent(p);
  if (!moves.length) {
    if (!R.legalMoves(board, o).length) {
      const c = R.countDiscs(board);
      const d = p === R.BLACK ? c.black - c.white : c.white - c.black;
      return d * 10000;
    }
    return -alphabeta(board, o, depth, -beta, -alpha);
  }
  if (depth === 0) return staticEval(board, p);
  let best = -Infinity;
  for (const m of moves) {
    const v = -alphabeta(R.applyMove(board, m, p).board, o, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

const opponents = {
  random: (board, p) => {
    const m = R.legalMoves(board, p);
    return m[Math.floor(rand() * m.length)];
  },
  greedy: (board, p) => {
    const m = R.legalMoves(board, p);
    let best = m[0], bf = -1;
    for (const x of m) {
      const f = R.flipsFor(board, x, p).length + rand() * 0.5;
      if (f > bf) { bf = f; best = x; }
    }
    return best;
  },
  positional4: (board, p) => {
    const m = R.legalMoves(board, p);
    let best = m[0], bv = -Infinity;
    for (const x of m) {
      const v = -alphabeta(R.applyMove(board, x, p).board, R.opponent(p), 3, -Infinity, Infinity) + rand();
      if (v > bv) { bv = v; best = x; }
    }
    return best;
  },
};

// 弱化版的自己（固定深度、不做終盤解）
const weakEngine = createOthelloEngine();
opponents.engineD3 = (board, p) => weakEngine.think(board, p, 10000, { maxDepth: 3, noSolve: true }).move;
opponents.engineD6 = (board, p) => weakEngine.think(board, p, 10000, { maxDepth: 6, noSolve: true }).move;

// ---------- 對局
const ai = createOthelloEngine();
const stats = { maxMs: 0, moves: 0, totalMs: 0, depthSum: 0, midMoves: 0, modes: {} };

function playGame(oppFn, aiColor, randomOpening) {
  let board = R.initialBoard();
  let player = R.BLACK;
  let passes = 0, ply = 0;
  while (passes < 2) {
    const moves = R.legalMoves(board, player);
    if (!moves.length) { passes++; player = R.opponent(player); continue; }
    passes = 0;
    let move;
    if (ply < randomOpening) {
      move = moves[Math.floor(rand() * moves.length)];
    } else if (player === aiColor) {
      const t0 = process.hrtime.bigint();
      const r = ai.think(board, player, TIME);
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      stats.maxMs = Math.max(stats.maxMs, ms);
      stats.moves++;
      stats.totalMs += ms;
      stats.modes[r.mode] = (stats.modes[r.mode] || 0) + 1;
      if (r.mode === 'mid') { stats.depthSum += r.depth; stats.midMoves++; }
      move = r.move;
      if (!moves.includes(move)) throw new Error('AI returned illegal move ' + move);
    } else {
      move = oppFn(board, player);
    }
    board = R.applyMove(board, move, player).board;
    player = R.opponent(player);
    ply++;
  }
  const c = R.countDiscs(board);
  const aiDiscs = aiColor === R.BLACK ? c.black : c.white;
  const opDiscs = aiColor === R.BLACK ? c.white : c.black;
  return aiDiscs - opDiscs;
}

console.log(`AI time limit ${TIME} ms, ${GAMES} games per opponent (colors alternate, 2 random opening plies)`);
let totalLoss = 0;
const ONLY = process.argv[4]; // 可選：只跑某個對手
for (const [name, fn] of Object.entries(opponents)) {
  if (ONLY && name !== ONLY) continue;
  let w = 0, d = 0, l = 0, diff = 0;
  for (let g = 0; g < GAMES; g++) {
    const color = g % 2 === 0 ? R.BLACK : R.WHITE;
    const res = playGame(fn, color, 2);
    diff += res;
    if (res > 0) w++; else if (res === 0) d++; else l++;
  }
  totalLoss += l;
  console.log(`${name.padEnd(12)} W ${w}  D ${d}  L ${l}  avg disc diff ${(diff / GAMES).toFixed(1)}`);
}
console.log(`AI moves ${stats.moves}, avg ${(stats.totalMs / stats.moves).toFixed(1)} ms, max ${stats.maxMs.toFixed(1)} ms`);
console.log(`avg midgame depth ${(stats.depthSum / Math.max(1, stats.midMoves)).toFixed(1)}, modes ${JSON.stringify(stats.modes)}`);
console.log(totalLoss ? `LOSSES: ${totalLoss}` : 'NO LOSSES');
