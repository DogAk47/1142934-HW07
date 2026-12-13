import { ART } from './character-art.js';
import { createIdleActor, portraitSlot } from './idle-actor.js';

const sides = ['chifuyu', 'teto'];

// 平面模式把同一張動畫畫布移到選角卡或棋盤兩側，不建立 WebGL context。
export function createCharacters2D(container, reducedMotion) {
  const pointer = { x: 0, y: 0 };
  const cast = {};
  let selecting = true, disposed = false, last = 0, raf;
  let audio, levels;
  const fired = { chifuyu: [], teto: [] };

  function mount(c) {
    if (!c.actor) return;
    const target = selecting ? portraitSlot(c.side) : c.slot;
    target?.append(c.actor.canvas);
    c.slot.classList.toggle('animated', !selecting);
  }

  for (const side of sides) {
    const slot = document.createElement('div');
    slot.className = 'flat-performer ' + side;
    slot.setAttribute('aria-hidden', 'true');
    const still = new Image();
    still.src = ART[side].idle;
    slot.append(still);
    container.append(slot);
    const c = cast[side] = { side, slot, still };
    createIdleActor(side, reducedMotion).then((actor) => {
      if (disposed) { actor.dispose(); return; }
      c.actor = actor;
      mount(c);
    }).catch((error) => console.warn('待機動畫載入失敗，沿用靜態立繪', side, error));
  }

  function pose(c, name) {
    clearTimeout(c.timer);
    c.still.src = ART[c.side][name] || ART[c.side].idle;
    c.slot.classList.toggle('posed', name !== 'idle');
    c.slot.classList.toggle('dim', name === 'lose');
  }

  function track(event) {
    if (event.pointerType !== 'mouse') return;
    pointer.x = 2 * event.clientX / window.innerWidth - 1;
    pointer.y = 2 * event.clientY / window.innerHeight - 1;
  }
  function resetPointer() { pointer.x = pointer.y = 0; }
  window.addEventListener('pointermove', track);
  document.documentElement.addEventListener('pointerleave', resetPointer);
  window.addEventListener('blur', resetPointer);

  function updateVoice() {
    const act = audio?.activity?.();
    if (!act) return;
    const theme = audio.theme?.()?.phase === 'playing';
    for (const [side, k] of audio.vocal) {
      const note = act[side][k];
      if (note < 0 || act.now < note || fired[side][k] === note) continue;
      fired[side][k] = note;
      if (act.now - note <= .15 && (theme || levels?.[side][k] > 0)) cast[side].actor?.sing();
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden || now - last < 32) return;
    const dt = Math.min(.08, (now - last) / 1000);
    last = now;
    if (!selecting) updateVoice();
    for (const side of sides) cast[side].actor?.update(dt, pointer, selecting);
  }
  if (!reducedMotion) raf = requestAnimationFrame(frame);

  return {
    setCameraMode(mode) {
      selecting = mode === 'wide';
      for (const c of Object.values(cast)) { pose(c, 'idle'); mount(c); }
    },
    setEnding(winner) {
      for (const c of Object.values(cast)) pose(c, !winner ? 'idle' : winner === c.side ? 'win' : 'lose');
    },
    act(side) {
      const c = cast[side];
      pose(c, 'act');
      c.timer = setTimeout(() => pose(c, 'idle'), 500);
    },
    beat() { for (const side of sides) cast[side].actor?.beat(); },
    attachAudio(input) { audio = input; },
    setLevels(next) { levels = next; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', track);
      document.documentElement.removeEventListener('pointerleave', resetPointer);
      window.removeEventListener('blur', resetPointer);
      for (const c of Object.values(cast)) {
        clearTimeout(c.timer);
        c.actor?.dispose();
        c.slot.remove();
      }
    },
  };
}
