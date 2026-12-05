/*
 * 遊戲流程（不碰畫面）：輪替、PASS、AI 排程、音軌強度、終局。
 * 畫面透過 view 物件接收事件，所以 3D 棋盤、平面備援棋盤、Node 測試都能共用這一份。
 */
import * as R from './rules.js';

export const SIDES = {
  chifuyu: { name: '花隈千冬', short: '千冬', glyph: '千' },
  teto: { name: '重音テト', short: 'テト', glyph: 'テ' },
};

export const TIMING = {
  MIN_AI_DELAY: 350,  // AI 算太快時，至少等一下再落子，看起來比較自然
  MOVE_DEADLINE: 950, // 從輪到 AI 到真正落子的總時間上限
  PASS_DELAY: 1100,
};

/** 直行由千冬佔多數 → 千冬該軌響；橫列由テト佔多數 → テト該軌響。 */
export function computeLevels(board, sideOf) {
  const chifuyuColor = sideOf[1] === 'chifuyu' ? 1 : 2;
  const tetoColor = 3 - chifuyuColor;
  const levels = { chifuyu: new Array(8).fill(0), teto: new Array(8).fill(0) };
  for (let k = 0; k < 8; k++) {
    let colC = 0, colT = 0, rowC = 0, rowT = 0;
    for (let j = 0; j < 8; j++) {
      const vc = board[j * 8 + k]; // 第 k 直行
      if (vc === chifuyuColor) colC++; else if (vc === tetoColor) colT++;
      const vr = board[k * 8 + j]; // 第 k 橫列
      if (vr === chifuyuColor) rowC++; else if (vr === tetoColor) rowT++;
    }
    levels.chifuyu[k] = colC > colT ? 1 : 0;
    levels.teto[k] = rowT > rowC ? 1 : 0;
  }
  return levels;
}

export function countBySide(board, sideOf) {
  const c = R.countDiscs(board);
  return { [sideOf[1]]: c.black, [sideOf[2]]: c.white };
}

/**
 * @param {object} deps
 * @param {object} deps.ai     { think(board, player, cb), cancel() }
 * @param {object} deps.view   畫面事件接收者（見下方 emit 的事件）
 * @param {object} [deps.audio] { call(name, ...args) }：可選
 * @param {function} [deps.now]
 */
export function createGame({ ai, view, audio, now = () => performance.now() }) {
  const sound = audio || { call() {} };

  const state = {
    board: R.initialBoard(),
    turn: R.BLACK,
    humanColor: R.BLACK,
    aiColor: R.WHITE,
    sideOf: { 1: 'chifuyu', 2: 'teto' },
    humanSide: 'chifuyu',
    humanFirst: true,
    busy: true,
    over: true,
    lastMove: -1,
    token: 0,
    aiMax: 0,
    levels: { chifuyu: new Array(8).fill(0), teto: new Array(8).fill(0) },
  };

  const emit = (name, payload) => { if (typeof view[name] === 'function') view[name](payload); };

  function pushLevels() {
    state.levels = computeLevels(state.board, state.sideOf);
    emit('levels', state.levels);
    sound.call('setAllLevels', state.levels);
  }

  function pushScore() {
    emit('score', {
      counts: countBySide(state.board, state.sideOf),
      turnSide: state.over ? null : state.sideOf[state.turn],
      humanSide: state.humanSide,
    });
  }

  function humanLegal() {
    const humanTurn = !state.over && !state.busy && state.turn === state.humanColor;
    return humanTurn ? R.legalMoves(state.board, state.humanColor) : [];
  }

  function pushTurn() {
    emit('legal', { moves: humanLegal(), side: state.humanSide });
  }

  function start(humanSide, humanFirst) {
    state.token++;
    ai.cancel();
    state.humanSide = humanSide;
    state.humanFirst = humanFirst;
    state.humanColor = humanFirst ? R.BLACK : R.WHITE;
    state.aiColor = R.opponent(state.humanColor);
    const aiSide = humanSide === 'chifuyu' ? 'teto' : 'chifuyu';
    state.sideOf = { [state.humanColor]: humanSide, [state.aiColor]: aiSide };
    state.board = R.initialBoard();
    state.turn = R.BLACK;
    state.lastMove = -1;
    state.over = false;
    state.busy = true;
    state.aiMax = 0;
    emit('reset', { board: state.board.slice(), sideOf: { ...state.sideOf } });
    emit('aiStats', null);
    pushLevels();
    pushScore();
    sound.call('start');
    nextTurn();
  }

  function stop() {
    state.token++;
    ai.cancel();
    state.busy = true;
    pushTurn();
  }

  function nextTurn() {
    const token = state.token;
    if (R.isGameOver(state.board)) {
      endGame();
      return;
    }
    const moves = R.legalMoves(state.board, state.turn);
    const side = SIDES[state.sideOf[state.turn]];
    pushScore();
    if (!moves.length) {
      state.busy = true;
      pushTurn();
      const who = state.turn === state.humanColor ? '你' : 'AI';
      emit('status', `${side.short}（${who}）沒有可以下的位置，PASS`);
      emit('pass', { side: state.sideOf[state.turn] });
      setTimeout(() => {
        if (token !== state.token) return;
        state.turn = R.opponent(state.turn);
        nextTurn();
      }, TIMING.PASS_DELAY);
      return;
    }
    if (state.turn === state.humanColor) {
      state.busy = false;
      emit('status', `輪到你（${side.short}）`);
      emit('thinking', null);
      pushTurn();
    } else {
      aiTurn();
    }
  }

  function aiTurn() {
    const token = state.token;
    state.busy = true;
    pushTurn();
    const aiSide = state.sideOf[state.aiColor];
    emit('status', `${SIDES[aiSide].short}（AI）思考中…`);
    emit('thinking', aiSide);
    const t0 = now();
    ai.think(state.board.slice(), state.aiColor, (res) => {
      if (token !== state.token) return;
      const elapsed = now() - t0;
      state.aiMax = Math.max(state.aiMax, elapsed);
      emit('aiStats', { lastMs: elapsed, maxMs: state.aiMax, info: describeSearch(res), result: res });

      // 落子時間：至少 MIN_AI_DELAY；有音樂時盡量對齊下一拍，但總時間不超過 MOVE_DEADLINE
      let wait = Math.max(0, TIMING.MIN_AI_DELAY - elapsed);
      const beat = sound.call('nextBeatTime');
      if (beat && beat.msFromNow >= wait && elapsed + beat.msFromNow <= TIMING.MOVE_DEADLINE) wait = beat.msFromNow;
      setTimeout(() => {
        if (token !== state.token) return;
        let move = res.move;
        if (move < 0 || !R.flipsFor(state.board, move, state.aiColor).length) {
          // 理論上不會發生；保險起見改下第一個合法步
          console.error('AI returned invalid move', res);
          move = R.legalMoves(state.board, state.aiColor)[0];
        }
        emit('thinking', null);
        play(move, state.aiColor);
      }, wait);
    });
  }

  function humanMove(idx) {
    if (state.over || state.busy || state.turn !== state.humanColor) return false;
    if (!R.flipsFor(state.board, idx, state.humanColor).length) return false;
    play(idx, state.humanColor);
    return true;
  }

  function play(idx, color) {
    const { board, flips } = R.applyMove(state.board, idx, color);
    state.board = board;
    state.lastMove = idx;
    state.busy = true;
    pushTurn();
    const side = state.sideOf[color];
    emit('move', { idx, color, side, flips, board: board.slice() });
    pushLevels();
    sound.call('onMove', { side, row: idx >> 3, col: idx & 7, flips: flips.length });
    if (R.CORNERS.includes(idx)) sound.call('onCorner', side);
    state.turn = R.opponent(color);
    nextTurn();
  }

  /** 如果玩家下在 idx，音軌會變成怎樣（給滑鼠預覽用）；不合法回傳 null。 */
  function previewLevels(idx) {
    if (state.over || state.busy || state.turn !== state.humanColor) return null;
    if (!R.flipsFor(state.board, idx, state.humanColor).length) return null;
    return computeLevels(R.applyMove(state.board, idx, state.humanColor).board, state.sideOf);
  }

  /** 如果玩家下在 idx，會翻掉哪些棋子（預提子提示用）；不是玩家回合或不合法回傳 null。 */
  function previewFlips(idx) {
    if (idx < 0 || state.over || state.busy || state.turn !== state.humanColor) return null;
    const flips = R.flipsFor(state.board, idx, state.humanColor);
    return flips.length ? flips : null;
  }

  function endGame() {
    state.over = true;
    state.busy = true;
    pushTurn();
    pushScore();
    emit('thinking', null);
    const counts = countBySide(state.board, state.sideOf);
    let winner = 'draw';
    if (counts.chifuyu > counts.teto) winner = 'chifuyu';
    else if (counts.teto > counts.chifuyu) winner = 'teto';
    const humanWon = winner === state.humanSide;
    const title = winner === 'draw'
      ? '平手！'
      : `${SIDES[winner].name} 勝利！` + (humanWon ? '（你贏了）' : '（AI 獲勝）');
    emit('status', winner === 'draw' ? '遊戲結束：平手' : `遊戲結束：${SIDES[winner].short} 勝`);
    const ending = sound.call('playEnding', winner);
    emit('gameOver', { winner, counts, title, humanWon, ending, token: state.token });
  }

  function describeSearch(res) {
    switch (res.mode) {
      case 'exact': return `終盤完全解（${res.score >= 0 ? '+' : ''}${res.score}）`;
      case 'wld-win': return '終盤完全解：必勝';
      case 'wld-draw': return '終盤完全解：和局';
      case 'only': return '唯一合法步';
      default: return `深度 ${res.depth}`;
    }
  }

  return {
    state,
    start,
    stop,
    humanMove,
    previewLevels,
    previewFlips,
    get token() { return state.token; },
  };
}
