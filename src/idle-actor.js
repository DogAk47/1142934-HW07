// 直接使用兩個展示頁的骨架、表情遮罩和分層順序。
// 整個遊戲只需要一個 WebGL context。舞台和 2D 棋盤共用同一份角色畫布。
import { assemble as chifuyu } from '../chifuyu-demo/rig.js';
import { assemble as teto } from '../teto-demo/rig.js';
import { canvasStage } from '../teto-demo/renderer.js';
import idle from '../assets/characters/chifuyu-idle.png?inline';
import blink from '../assets/characters/game/chifuyu-rig-blink.png?inline';
import talk from '../assets/characters/game/chifuyu-rig-mouth.png?inline';
import { LAYOUT } from './character-art.js';

const files = import.meta.glob('../teto-demo/layers/{body,ribbon,headBase,bangL,bangC,bangR,open,oh,curlL0,curlL1,curlL2,curlR0,curlR1,curlR2,portrait,blink,talk}.png', {
  eager: true, query: '?inline', import: 'default',
});
const sources = {
  chifuyu: { idle, blink, talk },
  teto: Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().slice(0, -4), url])),
};
const rigs = { chifuyu, teto };
const TAU = 2 * Math.PI;
const manual = { eyeL: 1, eyeR: 1, mouth: 0, fringe: 0, left: 0, right: 0 };
const approach = (a, b, dt, speed) => b + (a - b) * Math.exp(-dt * speed);

// 以待機畫布中線及原版鞋底對齊舞台，額外給頭頂和甩髮留空間。
export async function createIdleActor(side, reducedMotion, density = .5) {
  const images = {};
  await Promise.all(Object.entries(sources[side]).map(async ([name, url]) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    images[name] = img;
  }));
  const { animate, parts } = rigs[side](images);
  const canvas = document.createElement('canvas');
  canvas.className = 'idle-actor';
  canvas.setAttribute('aria-hidden', 'true');
  const stage = canvasStage(canvas);
  const [x0, , x1] = LAYOUT.sides[side].poses.idle;
  const mid = (x0 + x1) / 2;
  const rect = [mid - 352, -48, mid + 352, 1552];
  stage.resize(704 * density, 1600 * density);
  const chi = side === 'chifuyu';
  const amp = reducedMotion ? 0 : 1;
  let t = reducedMotion || chi ? 0 : 1.7;
  let nextBlink = t + (chi ? 2.1 : 3.3);
  let blinkStart = -1, gx = 0, gy = 0, beat = 0, rhythm = 0;
  let beatAge = Infinity, noteAge = Infinity, pending = false;
  let elapsed = 0, drawn = false;

  // 兩邊沿用展示頁的預設幅度。遊戲的拍點提供律動相位，人聲事件決定開口。
  function update(delta, pointer, selecting) {
    elapsed += delta;
    if (drawn && (elapsed < 1 / 32 || reducedMotion)) return false;
    const dt = Math.min(.08, elapsed);
    elapsed = 0;
    drawn = true;
    t += dt;
    noteAge += dt;
    beatAge += dt;
    if (pending && noteAge >= .21) { noteAge = 0; pending = false; }
    if (t >= nextBlink) {
      blinkStart = t;
      nextBlink = t + (chi ? 3.1 : 2.7) + Math.random() * (chi ? 2.2 : 2.4);
    }
    const age = t - blinkStart;
    const closed = age < .21 ? Math.sin(Math.PI * Math.pow(age / .21, .77)) ** 2 : 0;
    const opening = noteAge < .16 ? Math.sin(Math.PI * noteAge / .16) ** .68 : 0;
    gx = approach(gx, pointer.x * amp, dt, 9);
    gy = approach(gy, pointer.y * amp, dt, 9);
    beat = approach(beat, !selecting && beatAge < .75 ? 1 : 0, dt, 8);
    rhythm += dt * TAU * 124 / 60;
    const pulse = beat * Math.cos(rhythm);
    const breath = Math.sin(1.83 * t - .25);
    const lift = amp * (-(chi ? 4.4 : 5.7) * breath + (chi ? 6.5 : 9) * pulse);
    const shift = amp * ((chi ? 6.4 : 8.8) * Math.sin(1.55 * t)
      + (chi ? 9 : 11) * beat * Math.sin(.5 * rhythm)) + gx * (chi ? 4 : 5);
    const roll = amp * ((chi ? .021 : .034) * Math.sin(1.43 * t + .5)
      + (chi ? .032 : .043) * beat * Math.sin(rhythm * .5 - .48))
      + gx * (chi ? .043 : .065) + gy * (chi ? .012 : .016);
    animate({
      dt, scale: density, center: -rect[0] * density, top: -rect[1] * density,
      shift, lift, roll, nod: 0, twist: gy * .012, amp, breath, pulse, gx, gy,
      energy: amp * (.044 * Math.cos(t * 1.83) + .084 * beat * Math.sin(rhythm + .22)),
      blink: closed, opening, round: opening ? Math.max(0, Math.sin(.5 * rhythm)) : 0,
      manual, bounce: 1, look: amp * 2.4 * Math.sin(1.81 * t),
    });
    stage.draw(parts);
    return true;
  }
  update(0, { x: 0, y: 0 }, true);
  return {
    canvas, rect, update,
    beat() { beatAge = 0; rhythm = Math.round(rhythm / TAU) * TAU; },
    sing() { if (noteAge >= .21) noteAge = 0; else pending = true; },
    dispose() { canvas.remove(); stage.dispose(); },
  };
}

export function portraitSlot(side) {
  return document.querySelector('.pick-card[data-side="' + side + '"] .pick-face');
}
