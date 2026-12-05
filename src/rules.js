/*
 * 黑白棋規則（陣列版）。遊戲流程使用這份；測試時也拿它當參考答案，驗證 AI 的 bitboard 引擎。
 * 棋盤：長度 64 的陣列，index = row * 8 + col；0 = 空，1 = 黑（先手），2 = 白。
 */

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export const CORNERS = [0, 7, 56, 63];

const DR = [-1, -1, -1, 0, 0, 1, 1, 1];
const DC = [-1, 0, 1, -1, 1, -1, 0, 1];

export function opponent(player) {
  return 3 - player;
}

export function initialBoard() {
  const b = new Array(64).fill(EMPTY);
  b[27] = WHITE; // d4
  b[28] = BLACK; // e4
  b[35] = BLACK; // d5
  b[36] = WHITE; // e5
  return b;
}

/** 在 idx 落子會翻掉的棋子（不合法則回傳空陣列）。 */
export function flipsFor(board, idx, player) {
  if (board[idx] !== EMPTY) return [];
  const opp = opponent(player);
  const r0 = idx >> 3, c0 = idx & 7;
  const out = [];
  for (let d = 0; d < 8; d++) {
    let r = r0 + DR[d], c = c0 + DC[d];
    const line = [];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opp) {
      line.push(r * 8 + c);
      r += DR[d];
      c += DC[d];
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === player) {
      for (const s of line) out.push(s);
    }
  }
  return out;
}

export function legalMoves(board, player) {
  const moves = [];
  for (let i = 0; i < 64; i++) {
    if (board[i] === EMPTY && flipsFor(board, i, player).length) moves.push(i);
  }
  return moves;
}

/** 回傳新棋盤與被翻的棋子；不合法時丟出錯誤。 */
export function applyMove(board, idx, player) {
  const flips = flipsFor(board, idx, player);
  if (!flips.length) throw new Error('Illegal move ' + idx);
  const next = board.slice();
  next[idx] = player;
  for (const f of flips) next[f] = player;
  return { board: next, flips };
}

export function countDiscs(board) {
  let black = 0, white = 0;
  for (const v of board) {
    if (v === BLACK) black++;
    else if (v === WHITE) white++;
  }
  return { black, white, empty: 64 - black - white };
}

export function isGameOver(board) {
  return legalMoves(board, BLACK).length === 0 && legalMoves(board, WHITE).length === 0;
}

export function squareName(idx) {
  return 'abcdefgh'[idx & 7] + ((idx >> 3) + 1);
}
