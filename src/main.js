/*
 * 進入點：把遊戲流程（game-core）、棋盤（3D 或平面備援）、HUD、AI、音樂接在一起。
 */
import './style.css';
import { createGame, SIDES } from './game-core.js';
import { createAIClient } from './ai-client.js';
import { createBoard3D, supportsWebGL } from './board3d.js';
import { createBoard2D } from './board2d.js';
import { ART } from './character-art.js';

const AI_TIME_LIMIT = 800; // AI 搜尋時間上限（毫秒）

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ 棋盤

const deck = $('deck');
// 控制器上每一顆軌道燈印的樂器名稱（對應 studio/song.js 兩邊各 8 軌的順序）
const TRACK_LABELS = {
  chifuyu: ['主唱', '吉他', '鋼琴', '808', '弦樂', '和弦', '撥弦', '和聲'],
  teto: ['人聲', '大鼓', '貝斯', '電鋼', '電琴', '軍鼓', '吉他', '切片'],
};
const forceFlat = new URLSearchParams(location.search).has('flat'); // 網址加 ?flat 可強制用平面棋盤
let board;
try {
  board = supportsWebGL() && !forceFlat ? createBoard3D(deck, { reducedMotion, trackLabels: TRACK_LABELS }) : createBoard2D(deck);
} catch (err) {
  console.warn('3D board unavailable, using flat board', err);
  deck.innerHTML = '';
  board = createBoard2D(deck);
}
document.body.classList.add('board-' + board.kind);

// ------------------------------------------------------------------ 音樂（可選）

const audio = {
  ready: false,
  get api() { return window.StudioAudio || window.GameAudio || null; }, // studio/engine.js
  async init() {
    const A = this.api;
    if (!A || this.ready) return;
    try {
      await A.init();
      this.ready = true;
      A.onBeat(onBeat);
      // 燈光跟著每一軌實際的音符：pulse 是大鼓、軍鼓（studio/song.js 的テト第 2、6 軌），出聲時搖頭燈閃
      if (typeof A.activity === 'function') {
        board.attachAudio?.({
          activity: () => A.activity(),
          analyser: () => (A.getAnalyser ? A.getAnalyser() : null),
          pulse: [['teto', 1], ['teto', 5]],
          vocal: vocalTracks(A),
          // 主題曲：唱的時候 LED 牆換成歌詞
          theme: typeof A.themeState === 'function' ? () => A.themeState() : null,
          lyrics: A.song && A.song.theme ? A.song.theme.lyrics : null,
        });
      }
    } catch (err) {
      console.warn('GameAudio init failed', err);
    }
  },
  call(fn, ...args) {
    const A = this.api;
    if (!A || !this.ready || typeof A[fn] !== 'function') return undefined;
    try { return A[fn](...args); } catch (err) { console.warn('GameAudio.' + fn + ' failed', err); return undefined; }
  },
};

/** 哪幾軌是人聲（studio/song.js 標了 vocal: true），出聲時那一方的立繪對嘴 */
function vocalTracks(A) {
  try {
    const tracks = A.getState().tracks || {};
    return Object.entries(tracks).flatMap(([side, list]) => list.flatMap((t, k) => (t.vocal ? [[side, k]] : [])));
  } catch { return []; }
}

// 音量（開始畫面的兩個滑桿，0–100）：記在 localStorage，下次打開沿用。
// 滑桿值平方後才是音量倍率，聽感比較平均。落子音效 75 ≈ 原本的 −5 dB。
const VOLUME_KEY = 'othello-mix-volume';
const volume = { master: 92, sfx: 75 };
try { Object.assign(volume, JSON.parse(localStorage.getItem(VOLUME_KEY) || '{}')); } catch { /* 沒有 localStorage 就用預設 */ }
function applyVolume() {
  const A = audio.api; // init 之前設也可以，引擎會記住
  if (!A) return;
  A.setMasterVolume?.((volume.master / 100) ** 2);
  A.setSfxVolume?.((volume.sfx / 100) ** 2);
}
for (const key of ['master', 'sfx']) {
  const input = $('vol-' + key), out = $('vol-' + key + '-out');
  volume[key] = Math.max(0, Math.min(100, Math.round(Number(volume[key]) || 0)));
  input.value = out.textContent = volume[key];
  input.addEventListener('input', () => {
    volume[key] = Number(input.value);
    out.textContent = volume[key];
    applyVolume();
  });
  input.addEventListener('change', () => {
    try { localStorage.setItem(VOLUME_KEY, JSON.stringify(volume)); } catch { /* 忽略 */ }
    // 音樂正在播（對局中按了「新遊戲」）時，放一下落子聲讓玩家聽到調整的結果
    if (key === 'sfx') audio.call('onMove', { side: pickedSide, row: 3, col: 4, flips: 2 });
  });
}
applyVolume();

// 沒有音訊引擎時，軌道燈用 120 BPM 自己打拍子
function onBeat() {
  board.beat();
  themeButton.beat();
}
setInterval(() => { if (!audio.ready) onBeat(); }, 500);

// ------------------------------------------------------------------ HUD

const hud = {
  /** 比數條：64 格 LED，一格一顆棋子；藍從左邊亮、紅從右邊亮，中間暗的是還沒下的格子 */
  score({ counts, turnSide }) {
    $('count-chifuyu').textContent = counts.chifuyu;
    $('count-teto').textContent = counts.teto;
    $('sb-fill-chifuyu').style.width = `${(counts.chifuyu / 64) * 100}%`;
    $('sb-fill-teto').style.width = `${(counts.teto / 64) * 100}%`;
    document.body.dataset.turn = turnSide || '';
  },
  // AI 思考時間不放在遊戲畫面上，結束時在結果視窗顯示本局最長
  lastAI: null,
  aiStats(s) { hud.lastAI = s; },
  baseStatus: '',
  status(text) {
    hud.baseStatus = text;
    hud.renderStatus();
  },
  renderStatus() {
    $('status-text').textContent = hud.baseStatus;
  },
};

// ------------------------------------------------------------------ 彩蛋：主題曲按鈕

/*
 * 比數條正中央的按鈕。外圈 5 顆 LED 跟著「兩邊加起來現在開了幾軌」；第一次同時開滿 5 軌就解鎖，
 * 解鎖後到這局結束都可以按（唱完可以再按）。按下去由音樂引擎等下一個 4 小節句頭、鋪陳 2 小節後接主題曲。
 */
const themeButton = (() => {
  const NEED = 5;
  const btn = $('theme-btn');
  const ring = $('theme-ring');
  const countEl = $('theme-count');
  const tip = $('theme-tip');
  const SEG_COLORS = ['#5fb6ff', '#7d97ff', '#9a5cff', '#d0459f', '#ff2b48']; // 藍 → 紫 → 紅
  const NS = 'http://www.w3.org/2000/svg';
  const R = 26.5;
  const svg = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  // 五段圓弧：pathLength 360 讓虛線的單位等於角度，每段 64°、間隔 8°，從正上方順時針排
  const defs = svg('defs', {});
  const grad = svg('linearGradient', { id: 'tb-grad', x1: '0', y1: '0', x2: '1', y2: '0' });
  grad.append(svg('stop', { offset: '0', 'stop-color': '#5fb6ff' }), svg('stop', { offset: '0.5', 'stop-color': '#9a5cff' }), svg('stop', { offset: '1', 'stop-color': '#ff2b48' }));
  defs.append(grad);
  ring.append(defs);
  const segs = SEG_COLORS.map((c, k) => {
    const el = svg('circle', { class: 'tb-seg', cx: 30, cy: 30, r: R, pathLength: 360, 'stroke-dasharray': '64 296', transform: `rotate(${-90 + 4 + k * 72} 30 30)` });
    el.style.setProperty('--seg', c);
    el.style.setProperty('--k', k);
    ring.append(el);
    return el;
  });
  ring.append(svg('circle', { class: 'tb-track', cx: 30, cy: 30, r: R }));
  const prog = svg('circle', { class: 'tb-prog', cx: 30, cy: 30, r: R, pathLength: 100, 'stroke-dasharray': '100 100', 'stroke-dashoffset': 100, transform: 'rotate(-90 30 30)' });
  ring.append(prog);

  const st = { active: false, unlocked: false, count: 0, shown: '' };
  let tipTimer = 0;

  function render() {
    const ts = audio.ready ? audio.call('themeState') : null;
    let state;
    if (!ts) state = 'hidden'; // 沒有音樂引擎（或引擎沒有主題曲）
    else if (ts.phase === 'queued' || ts.phase === 'build') state = 'queued';
    else if (ts.phase === 'playing') state = 'playing';
    else if (!st.active) state = 'off';
    else state = st.unlocked ? 'ready' : 'locked';

    const lit = state === 'locked' ? Math.min(NEED, st.count) : state === 'off' ? 0 : NEED;
    segs.forEach((el, k) => el.classList.toggle('on', k < lit));
    let label;
    if (state === 'queued') {
      const bars = Math.max(1, Math.ceil(ts.startsIn / ts.barSec - 0.05));
      countEl.textContent = String(bars);
      label = `主題曲 ${bars} 小節後開始`;
    } else if (state === 'playing') {
      prog.setAttribute('stroke-dashoffset', String(100 - ts.progress * 100));
      label = '主題曲播放中';
    } else if (state === 'ready') label = '播放主題曲';
    else if (state === 'locked') label = `主題曲：同時開 ${NEED} 軌就能解鎖（現在 ${st.count} 軌）`;
    else label = '主題曲（對局中才能播）';
    if (state !== st.shown) {
      btn.dataset.state = state;
      btn.disabled = state !== 'ready';
      st.shown = state;
    }
    if (btn.getAttribute('aria-label') !== label) {
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  function unlock() {
    st.unlocked = true;
    render();
    btn.classList.remove('pop');
    void btn.offsetWidth; // 重新觸發動畫
    btn.classList.add('pop');
    tip.classList.add('show');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => tip.classList.remove('show'), 3200);
  }

  btn.addEventListener('click', () => {
    if (st.shown !== 'ready') return;
    tip.classList.remove('show');
    audio.call('playTheme');
    render();
  });
  btn.addEventListener('animationend', (e) => { if (e.animationName === 'tb-pop') btn.classList.remove('pop'); });
  setInterval(render, 100);

  return {
    /** 新的一局：重新集 */
    reset(active) {
      st.active = active;
      st.unlocked = false;
      st.count = 0;
      tip.classList.remove('show');
      render();
    },
    /** 這局結束或離開對局：沒在唱的話按鈕變暗（正在唱的會唱完） */
    deactivate() {
      st.active = false;
      tip.classList.remove('show');
      render();
    },
    levels(levels) {
      st.count = [...levels.chifuyu, ...levels.teto].filter((l) => l > 0).length;
      if (st.active && !st.unlocked && st.count >= NEED) unlock();
      else render();
    },
    beat() {
      if (st.shown !== 'ready' && st.shown !== 'playing') return;
      btn.classList.remove('beat');
      void btn.offsetWidth;
      btn.classList.add('beat');
    },
  };
})();

// ------------------------------------------------------------------ 遊戲

let hover = -1;
let focusIdx = -1;

function refreshPreview() {
  board.previewLevels(hover >= 0 ? game.previewLevels(hover) : null);
  board.previewFlips(game.previewFlips(hover));
}

const view = {
  reset({ board: b, sideOf }) {
    board.setBoard(b, sideOf);
    if (overlayOpen === 'result') closeOverlays();
    themeButton.reset(!game.state.over);
  },
  move(e) {
    board.playMove({ ...e, sideOf: game.state.sideOf });
    board.previewLevels(null);
    board.previewFlips(null);
  },
  levels(levels) {
    board.setLevels(levels);
    themeButton.levels(levels);
  },
  legal({ moves, side }) {
    board.setLegal(moves, side);
    if (focusIdx >= 0 && !moves.length) { focusIdx = -1; board.setFocus(-1); }
    refreshPreview();
  },
  score: hud.score,
  status: hud.status,
  thinking(side) { board.setThinking(side); },
  aiStats: hud.aiStats,
  gameOver({ winner, counts, humanWon, ending, token }) {
    board.setEnding?.(winner === 'draw' ? null : winner);
    themeButton.deactivate();
    $('result').dataset.winner = winner;
    $('result-kicker').textContent = winner === 'draw' ? 'DRAW' : humanWon ? 'YOU WIN' : 'YOU LOSE';
    $('result-title').textContent = winner === 'draw' ? '平手' : `${SIDES[winner].name} 勝利`;
    $('result-score').innerHTML =
      `<span class="t-chifuyu">千冬 ${counts.chifuyu}</span> : <span class="t-teto">${counts.teto} テト</span>`;
    $('result-ai').textContent = hud.lastAI ? `AI 本局最長思考 ${Math.round(hud.lastAI.maxMs)} ms（上限 1000 ms）` : '';
    const show = () => { if (token === game.token) openOverlay('result'); };
    // 先讓鏡頭拉遠、燈光秀跑一下再跳出結果（3D 版約 3 秒，平面版 1.2 秒）
    const wait = board.kind === '3d' ? 3200 : 1200;
    const timer = new Promise((r) => setTimeout(r, wait));
    if (ending && typeof ending.then === 'function') {
      Promise.all([timer, Promise.race([ending, new Promise((r) => setTimeout(r, 4000))])]).then(show);
    } else {
      timer.then(show);
    }
  },
};

const ai = createAIClient(AI_TIME_LIMIT);
const game = createGame({ ai, view, audio });

board.onHover((idx) => { hover = idx; refreshPreview(); });
board.onPick((idx) => { game.humanMove(idx); });

// 鍵盤：方向鍵在可下的位置之間移動，Enter / 空白鍵落子
document.addEventListener('keydown', (e) => {
  if (!$('setup').classList.contains('hidden') || !$('result').classList.contains('hidden')) return;
  const moves = legalNow(); // 不是玩家回合時會是空的
  if (!moves.length) return;
  const dirs = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
  if (e.key in dirs) {
    e.preventDefault();
    if (focusIdx < 0) focusIdx = moves[0];
    else {
      let i = focusIdx;
      for (let step = 0; step < 64; step++) {
        const col = i & 7;
        if (dirs[e.key] === -1 && col === 0) break;
        if (dirs[e.key] === 1 && col === 7) break;
        i += dirs[e.key];
        if (i < 0 || i > 63) break;
        if (moves.includes(i)) { focusIdx = i; break; }
      }
    }
    board.setFocus(focusIdx);
    hover = focusIdx;
    refreshPreview();
  } else if ((e.key === 'Enter' || e.key === ' ') && focusIdx >= 0 && !e.target.closest?.('button, input')) {
    e.preventDefault();
    const idx = focusIdx;
    focusIdx = -1;
    board.setFocus(-1);
    game.humanMove(idx);
  }
});

function legalNow() {
  const out = [];
  for (let i = 0; i < 64; i++) if (game.previewLevels(i)) out.push(i);
  return out;
}

// ------------------------------------------------------------------ 開始 / 結束畫面

// 一次只開一個對話框：打開時把焦點放在主要按鈕，Tab 只在對話框裡循環
let overlayOpen = null;
function openOverlay(id) {
  for (const o of ['setup', 'result']) $(o).classList.toggle('hidden', o !== id);
  overlayOpen = id;
  const primary = $(id).querySelector('.btn.primary');
  requestAnimationFrame(() => primary && primary.focus());
}
function closeOverlays() {
  $('setup').classList.add('hidden');
  $('result').classList.add('hidden');
  overlayOpen = null;
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !overlayOpen) return;
  const items = [...$(overlayOpen).querySelectorAll('button, input')].filter((el) => !el.disabled && el.offsetParent);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!$(overlayOpen).contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

let pickedSide = 'chifuyu';
document.querySelectorAll('.pick-card').forEach((card) => {
  card.addEventListener('click', () => {
    pickedSide = card.dataset.side;
    document.querySelectorAll('.pick-card').forEach((c) => {
      c.classList.toggle('selected', c === card);
      c.setAttribute('aria-pressed', String(c === card));
    });
  });
});

$('btn-start').addEventListener('click', async () => {
  const first = document.querySelector('input[name="order"]:checked').value === 'first';
  await audio.init(); // 瀏覽器規定：要在使用者點擊後才能開聲音
  audio.call('stop'); // 新的一局音樂從頭開始（也避免上一局的結局音樂播完時把新一局的音樂停掉）
  closeOverlays();
  board.setCameraMode?.('play');
  game.start(pickedSide, first);
});
$('btn-again').addEventListener('click', () => {
  audio.call('stop');
  closeOverlays();
  board.setCameraMode?.('play');
  game.start(game.state.humanSide, game.state.humanFirst);
});

function openSetup() {
  game.stop();
  themeButton.deactivate();
  board.setCameraMode?.('wide');
  openOverlay('setup');
}
$('btn-change').addEventListener('click', openSetup);
$('btn-new').addEventListener('click', openSetup);

// 開始前先擺出初始棋盤
view.reset({ board: game.state.board, sideOf: game.state.sideOf });
view.levels({ chifuyu: [0, 0, 0, 0, 0, 0, 0, 0], teto: [0, 0, 0, 0, 0, 0, 0, 0] });
hud.score({ counts: { chifuyu: 2, teto: 2 }, turnSide: null });
// 比數條頭像：有角色頭像圖就換上
for (const side of ['chifuyu', 'teto']) {
  if (ART[side].icon) {
    const el = $('icon-' + side);
    el.textContent = '';
    el.style.backgroundImage = `url(${ART[side].icon})`;
  }
}
openOverlay('setup');

// 除錯用（瀏覽器 console 可以看狀態）
window.__othello = { game, board, ai, SIDES };
