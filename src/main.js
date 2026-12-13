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
  board = !forceFlat && supportsWebGL() ? createBoard3D(deck, { reducedMotion, trackLabels: TRACK_LABELS }) : createBoard2D(deck, TRACK_LABELS, reducedMotion);
} catch (err) {
  console.warn('3D board unavailable, using flat board', err);
  deck.innerHTML = '';
  board = createBoard2D(deck, TRACK_LABELS, reducedMotion);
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
      if (this.ready) return; // 快速換角、開始對戰可能等到同一個初始化結果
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
          // 佔角：五線譜上的音符照過門實際演奏的音
          corner: typeof A.cornerPlan === 'function' ? (side) => A.cornerPlan(side) : null,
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
let cue = null; // 選角試聽，包含還在等音色載入的請求
try { Object.assign(volume, JSON.parse(localStorage.getItem(VOLUME_KEY) || '{}')); } catch { /* 沒有 localStorage 就用預設 */ }
function applyVolume() {
  const A = audio.api; // init 之前設也可以，引擎會記住
  if (!A) return;
  A.setMasterVolume?.((volume.master / 100) ** 2);
  A.setSfxVolume?.((volume.sfx / 100) ** 2);
  if (cue?.volume) cue.volume.setTargetAtTime((volume.master / 100) ** 2, A.context.currentTime, 0.015);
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
    // 音訊引擎啟用後，放一下落子聲讓玩家聽到調整的結果
    if (key === 'sfx') audio.call('onMove', { side: pickedSide, row: 3, col: 4, flips: 2 });
  });
}
applyVolume();

// 沒有音訊引擎時，軌道燈用 120 BPM 自己打拍子
function onBeat() {
  board.beat();
  themeButton.beat();
}
setInterval(() => { if (!audio.ready || overlayOpen === 'setup') onBeat(); }, 500);

// ------------------------------------------------------------------ HUD

const hud = {
  /** 比數條：64 格 LED，一格一顆棋子；藍從左邊亮、紅從右邊亮，中間暗的是還沒下的格子 */
  score({ counts, turnSide }) {
    // 七段顯示器：補零成兩位（後面墊著沒亮的「88」）
    $('count-chifuyu').textContent = String(counts.chifuyu).padStart(2, '0');
    $('count-teto').textContent = String(counts.teto).padStart(2, '0');
    $('sb-fill-chifuyu').style.width = `${(counts.chifuyu / 64) * 100}%`;
    $('sb-fill-teto').style.width = `${(counts.teto / 64) * 100}%`;
    document.body.dataset.turn = turnSide || '';
  },
  // AI 思考時間不放在遊戲畫面上，結束時在結算畫面顯示本局最長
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
 *
 * 引導（玩家還沒按過主題曲時）：
 *   - 這局開的軌數創新高 → 上方跳「再開 N 軌解鎖主題曲」2 秒
 *   - 解鎖 → 按鈕周圍一圈圈往外擴的光波（每次解鎖都有），上方「主題曲解鎖！」→ 換成常駐的「點我播主題曲 ♪」
 *   - 按過一次就記在 localStorage，之後只留燈和光波，不再跳文字
 */
const themeButton = (() => {
  const NEED = 5;
  const btn = $('theme-btn');
  const ring = $('theme-ring');
  const countEl = $('theme-count');
  const tip = $('theme-tip');
  const waves = [...btn.querySelectorAll('.tb-wave i')];
  const SEEN_KEY = 'othello-theme-played';
  let seen = false;
  try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch { /* 沒有 localStorage 就每局都提示 */ }
  const NS = 'http://www.w3.org/2000/svg';
  const R = 26.5;
  const svg = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  // 五段圓弧（琥珀色 LED，顏色在 CSS）：pathLength 360 讓虛線的單位等於角度，每段 64°、間隔 8°，從正上方順時針排
  const segs = Array.from({ length: NEED }, (_, k) => {
    const el = svg('circle', { class: 'tb-seg', cx: 30, cy: 30, r: R, pathLength: 360, 'stroke-dasharray': '64 296', transform: `rotate(${-90 + 4 + k * 72} 30 30)` });
    el.style.setProperty('--k', k);
    ring.append(el);
    return el;
  });
  ring.append(svg('circle', { class: 'tb-track', cx: 30, cy: 30, r: R }));
  const prog = svg('circle', { class: 'tb-prog', cx: 30, cy: 30, r: R, pathLength: 100, 'stroke-dasharray': '100 100', 'stroke-dashoffset': 100, transform: 'rotate(-90 30 30)' });
  ring.append(prog);

  const st = { active: false, unlocked: false, count: 0, best: 0, shown: '' };
  let tipTimer = 0;

  /** kind：progress 進度｜unlock 解鎖（液晶反白）｜cta 常駐邀請（上下飄、可以點） */
  function showTip(html, kind, ms = 0) {
    clearTimeout(tipTimer);
    tip.innerHTML = html;
    tip.dataset.kind = kind;
    tip.classList.remove('swap');
    void tip.offsetWidth;
    tip.classList.add('show', 'swap');
    if (ms) tipTimer = setTimeout(hideTip, ms);
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tip.classList.remove('show');
  }
  function replay(cls) {
    btn.classList.remove(cls);
    void btn.offsetWidth; // 重新觸發動畫
    btn.classList.add(cls);
  }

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
    // 不管主題曲是怎麼開始的，按鈕不能按的時候「解鎖／點我」泡泡就收掉
    if (state !== 'ready' && (tip.dataset.kind === 'cta' || tip.dataset.kind === 'unlock') && tip.classList.contains('show')) hideTip();
    if (btn.getAttribute('aria-label') !== label) {
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  function unlock() {
    st.unlocked = true;
    render();
    replay('pop');
    replay('wave');
    if (seen) { hideTip(); return; }
    showTip('主題曲解鎖！', 'unlock');
    tipTimer = setTimeout(() => showTip('點我播主題曲 ♪', 'cta'), 2400);
  }

  btn.addEventListener('click', () => {
    if (st.shown !== 'ready') return;
    hideTip();
    if (!seen) {
      seen = true;
      try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* 忽略 */ }
    }
    audio.call('playTheme');
    render();
  });
  btn.addEventListener('animationend', (e) => {
    if (e.animationName === 'tb-pop') btn.classList.remove('pop');
    if (e.animationName === 'tb-wave' && e.target === waves.at(-1)) btn.classList.remove('wave');
  });
  setInterval(render, 100);

  return {
    /** 新的一局：重新集 */
    reset(active) {
      st.active = active;
      st.unlocked = false;
      st.count = 0;
      st.best = 0;
      hideTip();
      btn.classList.remove('wave');
      render();
    },
    /** 這局結束或離開對局：沒在唱的話按鈕變暗（正在唱的會唱完） */
    deactivate() {
      st.active = false;
      hideTip();
      render();
    },
    levels(levels) {
      st.count = [...levels.chifuyu, ...levels.teto].filter((l) => l > 0).length;
      if (st.active && !st.unlocked && st.count >= NEED) return unlock();
      // 這局開的軌數創新高：提示還差幾軌（掉下去再爬回來不重複跳）
      if (st.active && !st.unlocked && st.count > st.best) {
        st.best = st.count;
        if (!seen) showTip(`再開 <b>${NEED - st.count}</b> 軌解鎖主題曲`, 'progress', 2200);
      }
      render();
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

let focusIdx = -1;

function refreshPreview() {
  const hover = focusIdx >= 0 ? focusIdx : board.hover;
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
    // 字放在勝方的對面（CSS 依 data-winner 排），平手放中間、不顯示小標
    $('result-kicker').textContent = winner === 'draw' ? '' : humanWon ? '你贏了' : '你輸了';
    $('result-title').innerHTML = winner === 'draw' ? '平手' : `${SIDES[winner].name}<span class="win">勝利</span>`;
    const pad = (n) => String(n).padStart(2, '0');
    $('result-score').innerHTML =
      `<span class="rs-name chifuyu">千冬</span><span class="rs-num chifuyu">${pad(counts.chifuyu)}</span>` +
      `<span class="rs-colon" aria-label="比">:</span>` +
      `<span class="rs-num teto">${pad(counts.teto)}</span><span class="rs-name teto">テト</span>`;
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

board.onHover(() => { focusIdx = -1; refreshPreview(); });
board.onPick((idx) => { game.humanMove(idx); });

// 鍵盤：方向鍵在可下的位置之間移動，Enter / 空白鍵落子
document.addEventListener('keydown', (e) => {
  if (overlayOpen) return;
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

// 一次只開一個對話框：打開時把焦點放在主要按鈕（或指定的按鈕），Tab 只在對話框裡循環
const OVERLAYS = ['setup', 'credits', 'result'];
let overlayOpen = null;
function openOverlay(id, focusEl) {
  stopCue();
  for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id);
  overlayOpen = id;
  document.body.classList.toggle('picking', id !== 'result');
  if (id === 'setup') {
    board.selectSide?.(pickedSide);
    frameSelection();
  }
  const target = focusEl || $(id).querySelector('.btn.primary');
  requestAnimationFrame(() => target?.focus({ preventScroll: true }));
}
function closeOverlays() {
  stopCue();
  document.body.classList.remove('picking');
  for (const o of OVERLAYS) $(o).classList.add('hidden');
  overlayOpen = null;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && overlayOpen === 'credits') { e.preventDefault(); openOverlay('setup', $('btn-credits')); return; }
  if (e.key !== 'Tab' || !overlayOpen) return;
  const items = [...$(overlayOpen).querySelectorAll('button, input, a[href]')].filter((el) => !el.disabled && el.offsetParent);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!$(overlayOpen).contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

let pickedSide = 'chifuyu';
const cards = [...document.querySelectorAll('.pick-card')];
const panel = document.querySelector('.setup-body');
function frameSelection() {
  if (overlayOpen !== 'setup' || !board.setPickFrame) return;
  const room = panel.getBoundingClientRect().top - deck.getBoundingClientRect().top;
  const offset = (cards[1].getBoundingClientRect().left - cards[0].getBoundingClientRect().left) / 2;
  const compact = getComputedStyle(cards[0].querySelector('.pick-face')).display !== 'none';
  panel.style.setProperty('--performer-height', Math.max(0, room + 16) + 'px');
  board.setPickFrame(compact || room < 100 ? null : { room, offset });
}
const pickResize = new ResizeObserver(frameSelection);
pickResize.observe(panel);
pickResize.observe(deck);

// 每人只算一次一小節獨奏，和對局的混音、節拍與開軌狀態分開。
const clips = new Map();
const CUE_RELEASE = 0.01;
let cueSilentAt = 0;
function stopCue() {
  if (!cue) return;
  cue.card.classList.remove('previewing');
  if (cue.source) {
    const now = cue.source.context.currentTime;
    if (now <= cue.start) {
      cue.source.stop(now); // 快速連切，還沒開始的片段直接取消
    } else {
      const gain = cue.fade.gain;
      cueSilentAt = now + CUE_RELEASE;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, cueSilentAt);
      cue.source.stop(cueSilentAt);
    }
  }
  cue = null;
}
async function previewCard(card) {
  const A = audio.api;
  if (overlayOpen !== 'setup' || !A?.renderOffline || cue?.card === card) return;
  stopCue();
  if (!volume.master || document.hidden) return;
  const request = { card };
  cue = request;
  const side = card.dataset.side;
  try {
    await audio.init();
    if (cue !== request) return;
    if (!audio.ready) { cue = null; return; }
    const ctx = A.context;
    const seconds = 60 * A.song.beatsPerBar / A.song.bpm;
    if (!clips.has(side)) {
      const levels = new Array(8).fill(0);
      // 千冬：吉他、鋼琴、弦樂。テト：大鼓、貝斯、電鋼。
      for (const k of side === 'chifuyu' ? [1, 2, 4] : [1, 2, 3]) levels[k] = 1;
      clips.set(side, A.renderOffline({ seconds, levels: { [side]: levels }, bed: false, sampleRate: ctx.sampleRate }));
    }
    const buffer = await clips.get(side);
    if (cue !== request) return;
    const source = ctx.createBufferSource(), fade = ctx.createGain(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = (volume.master / 100) ** 2;
    source.connect(fade).connect(gain).connect(ctx.destination);
    // 用同一個音訊時鐘等前一段歸零，連續點選或用方向鍵也不交疊。
    const start = Math.max(ctx.currentTime, cueSilentAt);
    fade.gain.setValueAtTime(0.76, start);
    fade.gain.setTargetAtTime(0, start + seconds - 0.12, 0.055);
    source.onended = () => {
      source.disconnect();
      fade.disconnect();
      gain.disconnect();
      if (cue === request) { card.classList.remove('previewing'); cue = null; }
    };
    Object.assign(request, { source, volume: gain.gain, fade, start });
    source.start(start, 0, seconds + 0.15);
    card.classList.add('previewing');
  } catch (err) {
    clips.delete(side);
    if (cue === request) cue = null;
    console.warn('選角試聽無法播放', err);
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCue(); });
// 只有實際選角才試聽。游標經過另一張卡，不會中斷或接播。
cards.forEach((card) => {
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = cards[e.key === 'ArrowLeft' ? 0 : 1];
    if (next !== card) { next.focus(); next.click(); }
  });
  card.addEventListener('click', () => {
    pickedSide = card.dataset.side;
    board.selectSide?.(pickedSide, true);
    previewCard(card);
    cards.forEach((c) => {
      c.classList.toggle('selected', c === card);
      c.setAttribute('aria-pressed', String(c === card));
    });
  });
});

$('btn-start').addEventListener('click', async () => {
  stopCue();
  const first = document.querySelector('input[name="order"]:checked').value === 'first';
  await audio.init(); // 瀏覽器規定：要在使用者點擊後才能開聲音
  if (overlayOpen !== 'setup') return;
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

// 新局一律換一份盤面。保留啟動時的四子與全關燈號，讓選角舞台不殘留上局狀態。
const opening = { board: game.state.board, sideOf: game.state.sideOf, levels: game.state.levels };
function openSetup() {
  game.stop();
  audio.call('stop');
  themeButton.deactivate();
  board.setBoard(opening.board, opening.sideOf);
  board.setLevels(opening.levels);
  board.setThinking(null);
  board.setCameraMode?.('wide');
  openOverlay('setup');
}
$('btn-change').addEventListener('click', openSetup);
$('btn-new').addEventListener('click', openSetup);
// 製作名單：從開始畫面進去，返回時焦點回到「製作名單」鍵
$('btn-credits').addEventListener('click', () => openOverlay('credits'));
$('btn-credits-back').addEventListener('click', () => openOverlay('setup', $('btn-credits')));

// 開始前先擺出初始棋盤
view.reset(opening);
view.levels(opening.levels);
hud.score({ counts: { chifuyu: 2, teto: 2 }, turnSide: null });
// 比數條和角色鍵的頭像：有角色頭像圖就換上（沒有就留著「千」「テ」字）
for (const side of ['chifuyu', 'teto']) {
  if (ART[side].icon) {
    const el = $('icon-' + side);
    el.textContent = '';
    el.style.backgroundImage = `url(${ART[side].icon})`;
    const face = document.querySelector(`.pick-card[data-side="${side}"] .pick-face`);
    face.textContent = '';
    face.style.setProperty('--face', `url(${ART[side].icon})`);
  }
}
openOverlay('setup');

// 除錯用（瀏覽器 console 可以看狀態）
window.__othello = { game, board, ai, SIDES, themeButton, view };
