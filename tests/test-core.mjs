// 測試遊戲流程（game-core.js）：用假的 view 接事件，玩家隨機下，AI 用真引擎。
// 驗證：輪替與 PASS 正確、提示的合法步正確、音軌強度和棋盤一致、終局判定正確、
// 重開一局時舊的 AI 結果不會混進來、AI 思考時間 < 1 秒。
// 執行：node tests/test-core.mjs
import * as R from '../src/rules.js';
import { createOthelloEngine } from '../src/ai.js';
import { createGame, computeLevels } from '../src/game-core.js';

function makeAI(timeLimit) {
  const engine = createOthelloEngine();
  let pending = null;
  return {
    think(board, player, cb) {
      const job = { cancelled: false };
      pending = job;
      setTimeout(() => {
        if (job.cancelled) return;
        cb(engine.think(board, player, timeLimit));
      }, 5);
    },
    cancel() { if (pending) pending.cancelled = true; pending = null; },
  };
}

// 獨立重算音軌：直行千冬多 → 千冬軌亮；橫列テト多 → テト軌亮
function expectedLevels(board, sideOf) {
  const lv = { chifuyu: [], teto: [] };
  for (let k = 0; k < 8; k++) {
    let cc = 0, ct = 0, rc = 0, rt = 0;
    for (let j = 0; j < 8; j++) {
      const a = board[j * 8 + k], b = board[k * 8 + j];
      if (a) { if (sideOf[a] === 'chifuyu') cc++; else ct++; }
      if (b) { if (sideOf[b] === 'chifuyu') rc++; else rt++; }
    }
    lv.chifuyu.push(cc > ct ? 1 : 0);
    lv.teto.push(rt > rc ? 1 : 0);
  }
  return lv;
}

function playGame(humanSide, humanFirst, timeLimit) {
  return new Promise((resolve, reject) => {
    let board = null, sideOf = null, maxMs = 0, humanMoves = 0, aiMoves = 0, passes = 0;
    const fail = (msg) => reject(new Error(msg));
    const view = {
      reset(e) { board = e.board; sideOf = e.sideOf; },
      move(e) {
        const expect = R.applyMove(board, e.idx, e.color);
        if (expect.board.join() !== e.board.join()) fail('move board mismatch');
        board = e.board;
        if (e.color === (humanFirst ? 1 : 2)) humanMoves++; else aiMoves++;
      },
      levels(lv) {
        if (JSON.stringify(lv) !== JSON.stringify(expectedLevels(board, sideOf))) fail('levels mismatch');
      },
      legal({ moves }) {
        if (!moves.length) return;
        const humanColor = humanFirst ? 1 : 2;
        if (moves.join() !== R.legalMoves(board, humanColor).join()) fail('legal mismatch');
        const pick = moves[Math.floor(Math.random() * moves.length)];
        setTimeout(() => {
          // 預覽要和真的下下去一樣
          const pv = game.previewLevels(pick);
          const after = R.applyMove(board, pick, humanColor).board;
          if (JSON.stringify(pv) !== JSON.stringify(computeLevels(after, sideOf))) fail('preview mismatch');
          // 預提子提示要和真正翻掉的棋子一致
          const pf = game.previewFlips(pick);
          if (pf.join() !== R.flipsFor(board, pick, humanColor).join()) fail('flip preview mismatch');
          if (game.previewFlips(-1) !== null) fail('flip preview for no square');
          if (!game.humanMove(pick)) fail('humanMove rejected a legal move');
        }, 0);
      },
      pass() { passes++; },
      aiStats(s) { if (s) maxMs = Math.max(maxMs, s.lastMs); },
      gameOver(e) {
        if (!R.isGameOver(board)) fail('gameOver before the game ended');
        const c = R.countDiscs(board);
        const counts = { [sideOf[1]]: c.black, [sideOf[2]]: c.white };
        if (counts.chifuyu !== e.counts.chifuyu || counts.teto !== e.counts.teto) fail('counts mismatch');
        resolve({ title: e.title, humanWon: e.humanWon, maxMs, humanMoves, aiMoves, passes });
      },
    };
    const game = createGame({ ai: makeAI(timeLimit), view });
    game.start(humanSide, humanFirst);
  });
}

// 重開一局時，上一局的 AI 結果不能落到新局
async function restartTest() {
  let moves = 0;
  const view = { move() { moves++; } };
  const game = createGame({ ai: makeAI(200), view });
  game.start('teto', false); // AI 先手，馬上開始想
  game.start('teto', true);  // 立刻重開，玩家先手
  await new Promise((r) => setTimeout(r, 1200));
  if (moves !== 0) throw new Error('stale AI move leaked into the new game');
}

const combos = [['chifuyu', true], ['teto', false], ['teto', true], ['chifuyu', false]];
let aiLosses = 0;
for (let g = 0; g < 4; g++) {
  const [side, first] = combos[g];
  const r = await playGame(side, first, g === 0 ? 800 : 150);
  if (r.humanWon) aiLosses++;
  console.log(`${side.padEnd(8)} ${first ? 'first ' : 'second'} | ${r.title} | moves ${r.humanMoves}/${r.aiMoves} | passes ${r.passes} | AI max ${Math.round(r.maxMs)} ms`);
  if (r.maxMs >= 1000) throw new Error('AI think time >= 1000 ms');
}
await restartTest();
console.log('restart: OK');
console.log(aiLosses ? `AI LOST ${aiLosses}` : 'CORE OK');
process.exit(aiLosses ? 1 : 0);
