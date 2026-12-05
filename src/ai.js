/*
 * 黑白棋 AI 引擎。
 *
 * - 棋盤用 bitboard：64 格拆成兩個 32-bit 整數 (hi, lo)。
 *   格子 index = row * 8 + col；lo 存 row 0–3，hi 存 row 4–7。
 * - 中盤：迭代加深 + PVS (alpha-beta) + 置換表 + 走步排序。
 * - 終盤：剩餘空格夠少時先做勝負（WLD）完全解，有時間再算精確分差。
 * - 時間到就中止搜尋，回傳已完成的最佳結果，保證不超過時間上限。
 *
 * 這個檔案不 import 任何東西：ai-client.js 會用 `?raw` 讀進原始碼字串，
 * 組成 Blob URL 的 Web Worker（這樣打包成單一 HTML、用 file:// 開也能跑）。
 */

export function createOthelloEngine() {
  'use strict';

  const NOT_A = 0xFEFEFEFE | 0; // 清掉第 0 行（往右平移後繞回來的位元）
  const NOT_H = 0x7F7F7F7F;     // 清掉第 7 行（往左平移後繞回來的位元）
  const ALL = -1;
  const now = (typeof performance !== 'undefined' && performance.now)
    ? () => performance.now()
    : () => Date.now();

  const WIN = 1000000;   // 中盤搜尋碰到終局時的分數基準
  const INF = 2000000000;
  const ABORT = { abort: true };

  // ---------------------------------------------------------------- 位元工具

  function popcnt(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    x = (x + (x >>> 4)) & 0x0F0F0F0F;
    return Math.imul(x, 0x01010101) >>> 24;
  }

  function maskOf(squares) {
    let h = 0, l = 0;
    for (const s of squares) {
      if (s < 32) l |= 1 << s;
      else h |= 1 << (s - 32);
    }
    return [h, l];
  }

  function bitSet(h, l, sq) {
    return sq < 32 ? (l >>> sq) & 1 : (h >>> (sq - 32)) & 1;
  }

  // ---------------------------------------------------------------- 合法步產生

  let gPh = 0, gPl = 0, gOh = 0, gOl = 0, gEh = 0, gEl = 0, gMh = 0, gMl = 0;
  let RH = 0, RL = 0; // 回傳暫存器

  // 往 index 增加的方向平移 n 格（n = 1, 7, 8, 9）
  function dirL(n, m) {
    const k = 32 - n;
    const oh = gOh & m, ol = gOl & m;
    let th = ((gPh << n) | (gPl >>> k)) & oh;
    let tl = (gPl << n) & ol;
    for (let i = 0; i < 5; i++) {
      th |= ((th << n) | (tl >>> k)) & oh;
      tl |= (tl << n) & ol;
    }
    gMh |= ((th << n) | (tl >>> k)) & gEh & m;
    gMl |= (tl << n) & gEl & m;
  }

  // 往 index 減少的方向平移 n 格
  function dirR(n, m) {
    const k = 32 - n;
    const oh = gOh & m, ol = gOl & m;
    let th = (gPh >>> n) & oh;
    let tl = ((gPl >>> n) | (gPh << k)) & ol;
    for (let i = 0; i < 5; i++) {
      const nh = th >>> n;
      const nl = (tl >>> n) | (th << k);
      th |= nh & oh;
      tl |= nl & ol;
    }
    gMh |= (th >>> n) & gEh & m;
    gMl |= ((tl >>> n) | (th << k)) & gEl & m;
  }

  /** P 方的合法步，結果放在 RH / RL。 */
  function genMoves(ph, pl, oh, ol) {
    gPh = ph; gPl = pl; gOh = oh; gOl = ol;
    gEh = ~(ph | oh); gEl = ~(pl | ol);
    gMh = 0; gMl = 0;
    dirL(1, NOT_A); dirL(8, ALL); dirL(9, NOT_A); dirL(7, NOT_H);
    dirR(1, NOT_H); dirR(8, ALL); dirR(9, NOT_H); dirR(7, NOT_A);
    RH = gMh; RL = gMl;
  }

  function mobility(ph, pl, oh, ol) {
    genMoves(ph, pl, oh, ol);
    return popcnt(RH) + popcnt(RL);
  }

  /** 和 (h, l) 相鄰的所有格子，結果放在 RH / RL。 */
  function expand(h, l) {
    let rh = 0, rl = 0;
    // 往右 (+1)
    rh |= ((h << 1) | (l >>> 31)) & NOT_A; rl |= (l << 1) & NOT_A;
    // 往左 (-1)
    rh |= (h >>> 1) & NOT_H; rl |= ((l >>> 1) | (h << 31)) & NOT_H;
    // 往下 (+8) / 往上 (-8)
    rh |= (h << 8) | (l >>> 24); rl |= l << 8;
    rh |= h >>> 8; rl |= (l >>> 8) | (h << 24);
    // 右下 (+9) / 左下 (+7)
    rh |= ((h << 9) | (l >>> 23)) & NOT_A; rl |= (l << 9) & NOT_A;
    rh |= ((h << 7) | (l >>> 25)) & NOT_H; rl |= (l << 7) & NOT_H;
    // 右上 (-7) / 左上 (-9)
    rh |= (h >>> 7) & NOT_A; rl |= ((l >>> 7) | (h << 25)) & NOT_A;
    rh |= (h >>> 9) & NOT_H; rl |= ((l >>> 9) | (h << 23)) & NOT_H;
    RH = rh; RL = rl;
  }

  // ---------------------------------------------------------------- 翻子

  const DR = [-1, -1, -1, 0, 0, 1, 1, 1];
  const DC = [-1, 0, 1, -1, 1, -1, 0, 1];
  const RAYS = [];
  for (let sq = 0; sq < 64; sq++) {
    for (let d = 0; d < 8; d++) {
      const ray = [];
      let r = (sq >> 3) + DR[d], c = (sq & 7) + DC[d];
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        ray.push(r * 8 + c);
        r += DR[d];
        c += DC[d];
      }
      RAYS.push(Int8Array.from(ray));
    }
  }

  let FH = 0, FL = 0;

  /** P 在 sq 落子會翻掉的棋子，結果放在 FH / FL。 */
  function computeFlips(ph, pl, oh, ol, sq) {
    let fh = 0, fl = 0;
    const base = sq * 8;
    for (let d = 0; d < 8; d++) {
      const ray = RAYS[base + d];
      let th = 0, tl = 0;
      for (let k = 0; k < ray.length; k++) {
        const s = ray[k];
        if (s < 32) {
          const b = 1 << s;
          if (ol & b) { tl |= b; continue; }
          if (pl & b) { fh |= th; fl |= tl; }
          break;
        } else {
          const b = 1 << (s - 32);
          if (oh & b) { th |= b; continue; }
          if (ph & b) { fh |= th; fl |= tl; }
          break;
        }
      }
    }
    FH = fh; FL = fl;
  }

  // 落子後的新局面（仍以 P 的角度），放在 NPh/NPl/NOh/NOl
  let NPh = 0, NPl = 0, NOh = 0, NOl = 0;
  function play(ph, pl, oh, ol, sq) {
    computeFlips(ph, pl, oh, ol, sq);
    if (sq < 32) { NPl = pl | FL | (1 << sq); NPh = ph | FH; }
    else { NPh = ph | FH | (1 << (sq - 32)); NPl = pl | FL; }
    NOh = oh & ~FH;
    NOl = ol & ~FL;
  }

  // ---------------------------------------------------------------- 評估函數

  const CORNERS = [0, 7, 56, 63];
  const X_OF = { 0: 9, 7: 14, 56: 49, 63: 54 };
  const C_OF = { 0: [1, 8], 7: [6, 15], 56: [48, 57], 63: [55, 62] };
  const [CORNER_H, CORNER_L] = maskOf(CORNERS);
  const CORNER_INFO = CORNERS.map((c) => {
    const [xh, xl] = maskOf([X_OF[c]]);
    const [ch, cl] = maskOf(C_OF[c]);
    return { c, xh, xl, ch, cl };
  });
  const [A_H, A_L] = maskOf([2, 5, 16, 23, 40, 47, 58, 61]);
  const [B_H, B_L] = maskOf([3, 4, 24, 31, 32, 39, 59, 60]);
  const [IN_H, IN_L] = maskOf([10, 11, 12, 13, 17, 22, 25, 30, 33, 38, 41, 46, 50, 51, 52, 53]);

  // 從每個角沿兩條邊走的格子（算邊上的穩定子）
  const EDGE_WALKS = [];
  for (const c of CORNERS) {
    const r = c >> 3, col = c & 7;
    const dc = col === 0 ? 1 : -1;
    const dr = r === 0 ? 1 : -1;
    const horiz = [], vert = [];
    for (let i = 1; i < 8; i++) {
      horiz.push(r * 8 + col + dc * i);
      vert.push((r + dr * i) * 8 + col);
    }
    EDGE_WALKS.push({ c, walks: [horiz, vert] });
  }

  function edgeStable(ph, pl, oh, ol) {
    let sp = 0, so = 0;
    for (const { c, walks } of EDGE_WALKS) {
      const ownerP = bitSet(ph, pl, c), ownerO = bitSet(oh, ol, c);
      if (!ownerP && !ownerO) continue;
      const h = ownerP ? ph : oh, l = ownerP ? pl : ol;
      let n = 0;
      for (const w of walks) {
        for (let i = 0; i < 7; i++) {
          if (!bitSet(h, l, w[i])) break;
          n++;
        }
      }
      if (ownerP) sp += n; else so += n;
    }
    return sp - so;
  }

  function finalDiff(ph, pl, oh, ol) {
    const p = popcnt(ph) + popcnt(pl), o = popcnt(oh) + popcnt(ol);
    const e = 64 - p - o;
    if (p > o) return p - o + e;
    if (p < o) return p - o - e;
    return 0;
  }

  function terminalScore(ph, pl, oh, ol) {
    const d = finalDiff(ph, pl, oh, ol);
    return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0;
  }

  /** 以 P（輪到的一方）角度評分，整數。 */
  function evaluate(ph, pl, oh, ol) {
    const mP = mobility(ph, pl, oh, ol);
    const mO = mobility(oh, ol, ph, pl);
    if (mP === 0 && mO === 0) return terminalScore(ph, pl, oh, ol);

    const discsP = popcnt(ph) + popcnt(pl);
    const discsO = popcnt(oh) + popcnt(ol);
    const discs = discsP + discsO;

    let mobW, frontW, stabW;
    if (discs <= 20) { mobW = 14; frontW = 8; stabW = 20; }
    else if (discs <= 44) { mobW = 12; frontW = 6; stabW = 30; }
    else { mobW = 8; frontW = 3; stabW = 40; }

    let s = 0;

    // 角
    s += 300 * (popcnt(ph & CORNER_H) + popcnt(pl & CORNER_L) - popcnt(oh & CORNER_H) - popcnt(ol & CORNER_L));

    // 角還空著時，X 格、C 格是危險位置
    for (let i = 0; i < 4; i++) {
      const ci = CORNER_INFO[i];
      if (bitSet(ph | oh, pl | ol, ci.c)) continue;
      s -= 100 * (popcnt(ph & ci.xh) + popcnt(pl & ci.xl) - popcnt(oh & ci.xh) - popcnt(ol & ci.xl));
      s -= 35 * (popcnt(ph & ci.ch) + popcnt(pl & ci.cl) - popcnt(oh & ci.ch) - popcnt(ol & ci.cl));
    }

    // 邊與內圈
    s += 10 * (popcnt(ph & A_H) + popcnt(pl & A_L) - popcnt(oh & A_H) - popcnt(ol & A_L));
    s += 6 * (popcnt(ph & B_H) + popcnt(pl & B_L) - popcnt(oh & B_H) - popcnt(ol & B_L));
    s -= 4 * (popcnt(ph & IN_H) + popcnt(pl & IN_L) - popcnt(oh & IN_H) - popcnt(ol & IN_L));

    // 行動力
    s += mobW * (mP - mO);
    if (mO === 0) s += 60;      // 逼對手 pass
    else if (mP === 0) s -= 60;

    // 前緣（和空格相鄰的棋子越少越好）
    expand(~(ph | oh), ~(pl | ol));
    const eh = RH, el = RL;
    const fP = popcnt(ph & eh) + popcnt(pl & el);
    const fO = popcnt(oh & eh) + popcnt(ol & el);
    s += frontW * (fO - fP);

    // 邊上穩定子
    s += stabW * edgeStable(ph, pl, oh, ol);

    // 終盤前期開始計子
    if (discs > 48) s += (discs - 48) * (discsP - discsO);

    return s;
  }

  // ---------------------------------------------------------------- 置換表

  const TT_BITS = 19, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
  const EXACT = 0, LOWER = 1, UPPER = 2;

  function hashPos(ph, pl, oh, ol) {
    let h = Math.imul(ph ^ 0x5bd1e995, 0x9E3779B1);
    h ^= Math.imul(pl ^ 0x1b873593, 0x85EBCA77);
    h = (h << 13) | (h >>> 19);
    h ^= Math.imul(oh ^ 0xcc9e2d51, 0xC2B2AE3D);
    h = (h << 17) | (h >>> 15);
    h ^= Math.imul(ol ^ 0x27d4eb2f, 0x165667B1);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return h & TT_MASK;
  }

  // 中盤表
  const tKey = new Int32Array(TT_SIZE * 4);
  const tVal = new Int32Array(TT_SIZE);
  const tDepth = new Int8Array(TT_SIZE).fill(-1);
  const tFlag = new Int8Array(TT_SIZE);
  const tMove = new Int8Array(TT_SIZE).fill(-1);
  const tAge = new Uint8Array(TT_SIZE);
  let age = 0;

  // 終盤表（存精確分差的上下界）
  const sKey = new Int32Array(TT_SIZE * 4);
  const sLo = new Int8Array(TT_SIZE).fill(-127);
  const sHi = new Int8Array(TT_SIZE).fill(127);
  const sMove = new Int8Array(TT_SIZE).fill(-1);
  const sUsed = new Uint8Array(TT_SIZE);

  // ---------------------------------------------------------------- 走步排序

  const SQ_ORDER = [
    60, -10, 20, 15, 15, 20, -10, 60,
    -10, -30, 0, 2, 2, 0, -30, -10,
    20, 0, 10, 5, 5, 10, 0, 20,
    15, 2, 5, 0, 0, 5, 2, 15,
    15, 2, 5, 0, 0, 5, 2, 15,
    20, 0, 10, 5, 5, 10, 0, 20,
    -10, -30, 0, 2, 2, 0, -30, -10,
    60, -10, 20, 15, 15, 20, -10, 60,
  ];

  const MAXPLY = 96;
  const moveBuf = [], scoreBuf = [];
  for (let i = 0; i < MAXPLY; i++) {
    moveBuf.push(new Int8Array(40));
    scoreBuf.push(new Int32Array(40));
  }

  function collectMoves(mh, ml, mv) {
    let n = 0;
    while (ml) { const b = ml & -ml; ml ^= b; mv[n++] = 31 - Math.clz32(b); }
    while (mh) { const b = mh & -mh; mh ^= b; mv[n++] = 63 - Math.clz32(b); }
    return n;
  }

  function sortMoves(mv, sc, n) {
    for (let i = 1; i < n; i++) {
      const m = mv[i], s = sc[i];
      let j = i - 1;
      while (j >= 0 && sc[j] < s) { mv[j + 1] = mv[j]; sc[j + 1] = sc[j]; j--; }
      mv[j + 1] = m; sc[j + 1] = s;
    }
  }

  /** 排序：置換表的步最先，深度夠時用「讓對手可走步最少」優先。 */
  function orderMoves(ph, pl, oh, ol, mv, sc, n, ttm, useMobility) {
    for (let i = 0; i < n; i++) {
      const sq = mv[i];
      let s = SQ_ORDER[sq];
      if (sq === ttm) s = 1 << 24;
      else if (useMobility) {
        play(ph, pl, oh, ol, sq);
        const om = mobility(NOh, NOl, NPh, NPl);
        s += om === 0 ? 400 : -16 * om;
      }
      sc[i] = s;
    }
    sortMoves(mv, sc, n);
  }

  // ---------------------------------------------------------------- 中盤搜尋

  let nodes = 0;
  let deadline = Infinity;
  let ttEnabled = true; // 只有測試會關掉

  function nega(ph, pl, oh, ol, depth, alpha, beta, ply, passed) {
    if ((++nodes & 2047) === 0 && now() > deadline) throw ABORT;
    if (depth <= 0) return evaluate(ph, pl, oh, ol);

    const idx = hashPos(ph, pl, oh, ol);
    const k4 = idx * 4;
    let ttm = -1;
    if (ttEnabled && tKey[k4] === ph && tKey[k4 + 1] === pl && tKey[k4 + 2] === oh && tKey[k4 + 3] === ol && tDepth[idx] >= 0) {
      ttm = tMove[idx];
      if (tDepth[idx] >= depth) {
        const v = tVal[idx], f = tFlag[idx];
        if (f === EXACT) return v;
        if (f === LOWER && v >= beta) return v;
        if (f === UPPER && v <= alpha) return v;
      }
    }

    genMoves(ph, pl, oh, ol);
    const mh = RH, ml = RL;
    if ((mh | ml) === 0) {
      if (passed) return terminalScore(ph, pl, oh, ol);
      return -nega(oh, ol, ph, pl, depth, -beta, -alpha, ply + 1, true);
    }

    const mv = moveBuf[ply], sc = scoreBuf[ply];
    const n = collectMoves(mh, ml, mv);
    if (n > 1) orderMoves(ph, pl, oh, ol, mv, sc, n, ttm, depth >= 3);

    const alpha0 = alpha;
    let best = -INF, bestMove = mv[0];
    for (let i = 0; i < n; i++) {
      const sq = mv[i];
      play(ph, pl, oh, ol, sq);
      const cph = NPh, cpl = NPl, coh = NOh, col = NOl;
      let v;
      if (i === 0) {
        v = -nega(coh, col, cph, cpl, depth - 1, -beta, -alpha, ply + 1, false);
      } else {
        v = -nega(coh, col, cph, cpl, depth - 1, -alpha - 1, -alpha, ply + 1, false);
        if (v > alpha && v < beta) v = -nega(coh, col, cph, cpl, depth - 1, -beta, -alpha, ply + 1, false);
      }
      if (v > best) {
        best = v;
        bestMove = sq;
        if (v > alpha) {
          alpha = v;
          if (alpha >= beta) break;
        }
      }
    }

    if (ttEnabled && (tAge[idx] !== age || depth >= tDepth[idx])) {
      tKey[k4] = ph; tKey[k4 + 1] = pl; tKey[k4 + 2] = oh; tKey[k4 + 3] = ol;
      tVal[idx] = best;
      tDepth[idx] = depth;
      tFlag[idx] = best <= alpha0 ? UPPER : best >= beta ? LOWER : EXACT;
      tMove[idx] = bestMove;
      tAge[idx] = age;
    }
    return best;
  }

  // ---------------------------------------------------------------- 終盤完全解

  /** 回傳精確分差（P 的角度，空格歸勝方）；fail-soft alpha-beta。 */
  function solve(ph, pl, oh, ol, alpha, beta, empties, ply, passed) {
    if ((++nodes & 2047) === 0 && now() > deadline) throw ABORT;

    if (empties === 0) return popcnt(ph) + popcnt(pl) - popcnt(oh) - popcnt(ol);

    genMoves(ph, pl, oh, ol);
    const mh = RH, ml = RL;
    if ((mh | ml) === 0) {
      if (passed) return finalDiff(ph, pl, oh, ol);
      return -solve(oh, ol, ph, pl, -beta, -alpha, empties, ply + 1, true);
    }

    let idx = -1, k4 = 0, ttm = -1;
    const useTT = empties >= 9;
    if (useTT) {
      idx = hashPos(ph, pl, oh, ol);
      k4 = idx * 4;
      if (sUsed[idx] && sKey[k4] === ph && sKey[k4 + 1] === pl && sKey[k4 + 2] === oh && sKey[k4 + 3] === ol) {
        const lo = sLo[idx], hi = sHi[idx];
        if (lo >= beta) return lo;
        if (hi <= alpha) return hi;
        if (lo === hi) return lo;
        if (lo > alpha) alpha = lo;
        if (hi < beta) beta = hi;
        ttm = sMove[idx];
      }
    }

    const mv = moveBuf[ply], sc = scoreBuf[ply];
    const n = collectMoves(mh, ml, mv);
    if (n > 1) {
      if (empties >= 7) orderMoves(ph, pl, oh, ol, mv, sc, n, ttm, true);
      else {
        for (let i = 0; i < n; i++) sc[i] = SQ_ORDER[mv[i]];
        sortMoves(mv, sc, n);
      }
    }

    const alpha0 = alpha;
    let best = -127, bestMove = mv[0];
    for (let i = 0; i < n; i++) {
      const sq = mv[i];
      play(ph, pl, oh, ol, sq);
      const cph = NPh, cpl = NPl, coh = NOh, col = NOl;
      let v;
      if (i === 0 || empties < 8) {
        v = -solve(coh, col, cph, cpl, -beta, -alpha, empties - 1, ply + 1, false);
      } else {
        v = -solve(coh, col, cph, cpl, -alpha - 1, -alpha, empties - 1, ply + 1, false);
        if (v > alpha && v < beta) v = -solve(coh, col, cph, cpl, -beta, -alpha, empties - 1, ply + 1, false);
      }
      if (v > best) {
        best = v;
        bestMove = sq;
        if (v > alpha) {
          alpha = v;
          if (alpha >= beta) break;
        }
      }
    }

    if (useTT) {
      if (!(sUsed[idx] && sKey[k4] === ph && sKey[k4 + 1] === pl && sKey[k4 + 2] === oh && sKey[k4 + 3] === ol)) {
        sKey[k4] = ph; sKey[k4 + 1] = pl; sKey[k4 + 2] = oh; sKey[k4 + 3] = ol;
        sLo[idx] = -127; sHi[idx] = 127; sUsed[idx] = 1;
      }
      if (best <= alpha0) { if (best < sHi[idx]) sHi[idx] = best; }
      else if (best >= beta) { if (best > sLo[idx]) sLo[idx] = best; }
      else { sLo[idx] = best; sHi[idx] = best; }
      sMove[idx] = bestMove;
    }
    return best;
  }

  // ---------------------------------------------------------------- 根節點

  function fromArray(board, player) {
    let ph = 0, pl = 0, oh = 0, ol = 0;
    for (let i = 0; i < 64; i++) {
      const v = board[i];
      if (!v) continue;
      const mine = v === player;
      if (i < 32) { if (mine) pl |= 1 << i; else ol |= 1 << i; }
      else { if (mine) ph |= 1 << (i - 32); else oh |= 1 << (i - 32); }
    }
    return [ph, pl, oh, ol];
  }

  /**
   * 思考一步。
   * @param {number[]} board 64 格陣列（0 空 / 1 黑 / 2 白）
   * @param {number} player 輪到的一方（1 或 2）
   * @param {number} timeLimitMs 時間上限（毫秒）
   * @param {object} [opts] { maxDepth, noSolve }：給測試用的弱化設定
   */
  function think(board, player, timeLimitMs, opts) {
    opts = opts || {};
    const start = now();
    nodes = 0;
    age = (age + 1) & 255;

    const [ph, pl, oh, ol] = fromArray(board, player);
    genMoves(ph, pl, oh, ol);
    const rootMv = new Int8Array(40);
    const n = collectMoves(RH, RL, rootMv);
    const result = { move: -1, score: 0, depth: 0, mode: 'none', nodes: 0, timeMs: 0 };
    if (n === 0) { result.mode = 'pass'; return result; }

    const moves = Array.from(rootMv.subarray(0, n));
    moves.sort((a, b) => SQ_ORDER[b] - SQ_ORDER[a]);
    result.move = moves[0];
    if (n === 1) {
      result.mode = 'only';
      result.timeMs = now() - start;
      return result;
    }

    const empties = 64 - popcnt(ph) - popcnt(pl) - popcnt(oh) - popcnt(ol);
    const maxDepth = opts.maxDepth || 60;
    // 能在時間內解完的空格數（實測：800ms 時剩 19 格大多解得完，剩 20 格幾乎都解不完）
    const solveMax = timeLimitMs >= 600 ? 19 : timeLimitMs >= 250 ? 18 : 17;
    const trySolve = !opts.noSolve && empties <= solveMax;
    const hardDeadline = start + timeLimitMs;

    // 終盤時中盤搜尋只分一部分時間，剩下給完全解；越接近門檻越可能解不完，中盤留多一點當保底
    let midShare = 1;
    if (trySolve) midShare = empties <= solveMax - 5 ? 0.05 : empties <= solveMax - 2 ? 0.2 : 0.5;
    deadline = start + timeLimitMs * midShare;

    // ---- 中盤迭代加深
    const rootScores = new Map();
    let bestMove = moves[0], bestScore = 0, completed = 0;
    try {
      const lastDepth = Math.min(maxDepth, empties - 1);
      for (let depth = 1; depth <= lastDepth; depth++) {
        let alpha = -INF;
        const beta = INF;
        let iterBest = moves[0], iterScore = -INF;
        for (let i = 0; i < moves.length; i++) {
          const sq = moves[i];
          play(ph, pl, oh, ol, sq);
          const cph = NPh, cpl = NPl, coh = NOh, col = NOl;
          let v;
          if (i === 0) {
            v = -nega(coh, col, cph, cpl, depth - 1, -beta, -alpha, 1, false);
          } else {
            v = -nega(coh, col, cph, cpl, depth - 1, -alpha - 1, -alpha, 1, false);
            if (v > alpha) v = -nega(coh, col, cph, cpl, depth - 1, -beta, -alpha, 1, false);
          }
          rootScores.set(sq, v);
          if (v > iterScore) {
            iterScore = v;
            iterBest = sq;
            if (v > alpha) alpha = v;
          }
          // 第一步（上一輪的最佳步）算完之後，本輪結果就可以採用：
          // 之後被換掉的步，一定是在更深的搜尋中被證明比較好
          bestMove = iterBest;
          bestScore = iterScore;
        }
        completed = depth;
        moves.sort((a, b) => (rootScores.get(b) ?? -INF) - (rootScores.get(a) ?? -INF));
        if (Math.abs(bestScore) >= WIN) break; // 已經算到終局
      }
    } catch (e) {
      if (e !== ABORT) throw e;
    }
    result.move = bestMove;
    result.score = bestScore;
    result.depth = completed;
    result.mode = 'mid';

    // ---- 終盤完全解
    if (trySolve) {
      deadline = hardDeadline;
      try {
        // 先算勝負：視窗 (-1, 1)
        let alpha = -1;
        const beta = 1;
        let wldBest = -127, wldMove = moves[0];
        for (let i = 0; i < moves.length; i++) {
          const sq = moves[i];
          play(ph, pl, oh, ol, sq);
          const v = -solve(NOh, NOl, NPh, NPl, -beta, -alpha, empties - 1, 1, false);
          if (v > wldBest) { wldBest = v; wldMove = sq; }
          if (v > alpha) alpha = v;
          if (alpha >= beta) break;
        }
        if (wldBest >= 1) { result.move = wldMove; result.mode = 'wld-win'; result.score = 1; }
        else if (wldBest === 0) { result.move = wldMove; result.mode = 'wld-draw'; result.score = 0; }
        else { result.mode = 'wld-loss'; result.score = -1; } // 必輸局面：保留中盤選的步，讓對手比較容易犯錯

        // 再算精確分差（讓贏的時候贏多一點）
        if (wldBest >= 0) {
          let a = wldBest >= 1 ? 0 : -1;
          const b = 65;
          let exBest = -127, exMove = result.move;
          const order = [result.move].concat(moves.filter((m) => m !== result.move));
          for (let i = 0; i < order.length; i++) {
            const sq = order[i];
            play(ph, pl, oh, ol, sq);
            const cph = NPh, cpl = NPl, coh = NOh, col = NOl;
            let v;
            if (i === 0) v = -solve(coh, col, cph, cpl, -b, -a, empties - 1, 1, false);
            else {
              v = -solve(coh, col, cph, cpl, -a - 1, -a, empties - 1, 1, false);
              if (v > a) v = -solve(coh, col, cph, cpl, -b, -a, empties - 1, 1, false);
            }
            if (v > exBest) { exBest = v; exMove = sq; }
            if (v > a) a = v;
          }
          if (exBest >= (wldBest >= 1 ? 1 : 0)) {
            result.move = exMove;
            result.score = exBest;
            result.mode = 'exact';
          }
        }
      } catch (e) {
        if (e !== ABORT) throw e;
      }
    }

    deadline = Infinity;
    result.nodes = nodes;
    result.timeMs = now() - start;
    return result;
  }

  // ---------------------------------------------------------------- 測試用介面

  function legalMoves(board, player) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    genMoves(ph, pl, oh, ol);
    const mv = new Int8Array(40);
    const n = collectMoves(RH, RL, mv);
    return Array.from(mv.subarray(0, n)).sort((a, b) => a - b);
  }

  function flips(board, player, sq) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    computeFlips(ph, pl, oh, ol, sq);
    const out = [];
    for (let i = 0; i < 64; i++) if (bitSet(FH, FL, i)) out.push(i);
    return out;
  }

  function perft(board, player, depth) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    function rec(ph, pl, oh, ol, d, passed) {
      if (d === 0) return 1;
      genMoves(ph, pl, oh, ol);
      let mh = RH, ml = RL;
      if ((mh | ml) === 0) {
        if (passed) return 1;
        return rec(oh, ol, ph, pl, d - 1, true);
      }
      let total = 0;
      while (ml) {
        const b = ml & -ml; ml ^= b;
        play(ph, pl, oh, ol, 31 - Math.clz32(b));
        total += rec(NOh, NOl, NPh, NPl, d - 1, false);
      }
      while (mh) {
        const b = mh & -mh; mh ^= b;
        play(ph, pl, oh, ol, 63 - Math.clz32(b));
        total += rec(NOh, NOl, NPh, NPl, d - 1, false);
      }
      return total;
    }
    return rec(ph, pl, oh, ol, depth, false);
  }

  function debugEval(board, player) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    return evaluate(ph, pl, oh, ol);
  }

  function debugSearch(board, player, depth, noTT) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    deadline = Infinity;
    ttEnabled = !noTT;
    age = (age + 1) & 255;
    const v = nega(ph, pl, oh, ol, depth, -INF, INF, 0, false);
    ttEnabled = true;
    return v;
  }

  function debugSolve(board, player) {
    const [ph, pl, oh, ol] = fromArray(board, player);
    deadline = Infinity;
    const e = 64 - popcnt(ph) - popcnt(pl) - popcnt(oh) - popcnt(ol);
    return solve(ph, pl, oh, ol, -127, 127, e, 0, false);
  }

  return { think, legalMoves, flips, perft, debugEval, debugSearch, debugSolve };
}

