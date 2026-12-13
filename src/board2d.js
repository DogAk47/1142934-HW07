/*
 * 平面備援棋盤：電腦不支援 WebGL 時使用，API 和 board3d.js 相同。
 * 一樣是 DJ pad 的樣子（方形 pad 亮燈），只是沒有立體和光暈。
 */
import { LED_COLORS } from './board3d.js';
import { createCharacters2D } from './characters2d.js';

export function createBoard2D(container, trackLabels, reducedMotion = false) {
  const cast = createCharacters2D(container, reducedMotion);
  const root = document.createElement('div');
  root.className = 'flat-board';
  root.innerHTML = '<div class="flat-cap"></div><div class="flat-leds top"></div><div class="flat-leds left"></div><div class="flat-grid"></div>';
  container.appendChild(root);
  root.style.setProperty('--c-chifuyu', LED_COLORS.chifuyu);
  root.style.setProperty('--c-teto', LED_COLORS.teto);

  const grid = root.querySelector('.flat-grid');
  const pads = [];
  const handlers = { hover: () => {}, pick: () => {} };
  const ui = { legal: new Set(), hover: -1, last: -1 };

  for (let i = 0; i < 64; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'flat-pad';
    b.tabIndex = -1;
    b.setAttribute('aria-label', 'abcdefgh'[i & 7] + ((i >> 3) + 1));
    b.addEventListener('mouseenter', () => { ui.hover = i; handlers.hover(i); });
    b.addEventListener('mouseleave', () => { ui.hover = -1; handlers.hover(-1); });
    b.addEventListener('click', () => handlers.pick(i));
    grid.appendChild(b);
    pads.push(b);
  }

  const leds = { chifuyu: [], teto: [] };
  for (let k = 0; k < 8; k++) {
    const c = document.createElement('div');
    c.className = 'flat-led chifuyu';
    c.textContent = trackLabels?.chifuyu?.[k] ?? 'abcdefgh'[k];
    c.title = `${'abcdefgh'[k]} · ${c.textContent}`;
    root.querySelector('.flat-leds.top').appendChild(c);
    leds.chifuyu.push(c);
    const t = document.createElement('div');
    t.className = 'flat-led teto';
    t.textContent = trackLabels?.teto?.[k] ?? String(k + 1);
    t.title = `${k + 1} · ${t.textContent}`;
    root.querySelector('.flat-leds.left').appendChild(t);
    leds.teto.push(t);
  }

  function paint(i, owner) {
    pads[i].classList.toggle('chifuyu', owner === 'chifuyu');
    pads[i].classList.toggle('teto', owner === 'teto');
  }

  return {
    kind: '2d',
    setCameraMode: cast.setCameraMode,
    setEnding: cast.setEnding,
    attachAudio: cast.attachAudio,

    setBoard(board, sideOf) {
      for (let i = 0; i < 64; i++) paint(i, board[i] ? sideOf[board[i]] : null);
      pads.forEach((p) => p.classList.remove('last'));
    },

    playMove({ idx, side, flips }) {
      cast.act(side);
      paint(idx, side);
      pads[idx].classList.remove('hit');
      void pads[idx].offsetWidth;
      pads[idx].classList.add('hit');
      pads.forEach((p, i) => p.classList.toggle('last', i === idx));
      const row = idx >> 3, col = idx & 7;
      for (const f of flips) {
        const d = Math.max(Math.abs((f >> 3) - row), Math.abs((f & 7) - col));
        setTimeout(() => paint(f, side), 60 + d * 75);
      }
    },

    setLegal(moves, side) {
      ui.legal = new Set(moves);
      root.style.setProperty('--hint', LED_COLORS[side]);
      pads.forEach((p, i) => {
        const on = ui.legal.has(i);
        p.classList.toggle('legal', on);
        p.tabIndex = on ? 0 : -1;
      });
    },

    setLevels(levels) {
      cast.setLevels(levels);
      for (const side of ['chifuyu', 'teto']) leds[side].forEach((el, k) => el.classList.toggle('on', levels[side][k] > 0));
    },

    previewLevels(next) {
      for (const side of ['chifuyu', 'teto']) {
        leds[side].forEach((el, k) => {
          const before = el.classList.contains('on');
          const after = next ? next[side][k] > 0 : before;
          el.classList.toggle('will-on', !!next && !before && after);
          el.classList.toggle('will-off', !!next && before && !after);
        });
      }
    },

    previewFlips(flips) {
      const set = new Set(flips || []);
      pads.forEach((p, i) => p.classList.toggle('will-flip', set.has(i)));
    },

    beat() {
      cast.beat();
      root.querySelectorAll('.flat-led.on').forEach((el) => {
        el.classList.add('beat');
        setTimeout(() => el.classList.remove('beat'), 120);
      });
    },

    setThinking(side) { root.dataset.thinking = side || ''; },
    setFocus(idx) { if (idx >= 0) pads[idx].focus(); },
    get hover() { return ui.hover; },
    onHover(fn) { handlers.hover = fn; },
    onPick(fn) { handlers.pick = fn; },
    dispose() { cast.dispose(); root.remove(); },
  };
}
