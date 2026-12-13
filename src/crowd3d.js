/*
 * 前景的觀眾：畫面左下、右下角各一群剪影，拿著角色色的螢光棒跟著拍子左右揮（左邊千冬藍、右邊テト紅）。
 * 掛在鏡頭底下，所以不管鏡頭怎麼移，永遠在畫面下緣兩角，不會擋到控制器；
 * 鏡頭微微移動時和舞台之間有視差，畫面才有前景、中景、背景三層。
 */
import * as THREE from 'three';

const DIST = 2.2;          // 離鏡頭多遠（鏡頭座標）
// 依畫面外緣往內排。讓最外側的手往內舉、靠計分板的手往外舉。
const ROW = [3, 0, 1, 4, 2, 6];

/**
 * 一個人的剪影（頭、肩膀、有的人舉手），實心黑色，只有上緣有一圈角色色的背光；整體稍微模糊，像鏡頭前失焦的前景。
 */
function personTexture(color, variant) {
  const W = 256, H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const cx = W / 2 + (variant % 2 ? 8 : -8);
  const headR = 40 + (variant % 3) * 4;
  const headY = 178 + (variant % 4) * 12;
  const shoulderY = headY + headR + 14;
  const raise = variant % 3 !== 1; // 有舉手的人（手上有螢光棒）
  const side = variant % 2 ? 1 : -1;
  const wrist = { x: cx + side * 92, y: 58 };
  const path = new Path2D();
  // 肩膀到底部
  path.moveTo(cx - 116, H + 10);
  path.bezierCurveTo(cx - 118, shoulderY + 34, cx - 92, shoulderY - 2, cx - 34, shoulderY - 10);
  path.lineTo(cx + 34, shoulderY - 10);
  path.bezierCurveTo(cx + 92, shoulderY - 2, cx + 118, shoulderY + 34, cx + 116, H + 10);
  path.closePath();
  // 脖子和頭（有的人綁馬尾、有的人戴帽子，輪廓才不會全部一樣）
  path.rect(cx - 16, headY + headR - 8, 32, 30);
  path.moveTo(cx + headR, headY);
  path.ellipse(cx, headY, headR, headR * 1.08, 0, 0, Math.PI * 2);
  if (variant % 4 === 2) { path.moveTo(cx - side * headR, headY); path.ellipse(cx - side * (headR + 10), headY + 10, 16, 30, side * 0.4, 0, Math.PI * 2); }
  if (variant % 5 === 3) { path.moveTo(cx + headR + 14, headY - headR * 0.5); path.ellipse(cx, headY - headR * 0.5, headR + 14, 13, 0, 0, Math.PI * 2); }
  // 舉起的手臂：上臂、前臂、拳頭（螢光棒另外畫成會動的光條）
  if (raise) {
    const sx = cx + side * 64, sy = shoulderY + 6;
    const ex = cx + side * 104, ey = (sy + wrist.y) / 2 + 20;
    const limb = (x0, y0, x1, y1, w0, w1) => {
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      path.moveTo(x0 + nx * w0, y0 + ny * w0);
      path.lineTo(x1 + nx * w1, y1 + ny * w1);
      path.lineTo(x1 - nx * w1, y1 - ny * w1);
      path.lineTo(x0 - nx * w0, y0 - ny * w0);
      path.closePath();
    };
    limb(sx, sy, ex, ey, 22, 16);
    limb(ex, ey, wrist.x, wrist.y, 16, 12);
    path.moveTo(ex + 16, ey);
    path.arc(ex, ey, 16, 0, Math.PI * 2);
    path.moveTo(wrist.x + 17, wrist.y);
    path.arc(wrist.x, wrist.y, 17, 0, Math.PI * 2);
  }
  // 背光：彩色的模糊剪影，往上偏一點，再蓋上黑色本體，只剩上緣一圈光
  g.filter = 'blur(7px)';
  g.globalAlpha = 0.85;
  g.fillStyle = color;
  g.save();
  g.translate(0, -5);
  g.fill(path);
  g.restore();
  g.globalAlpha = 1;
  g.filter = 'blur(1.6px)';
  g.fillStyle = '#030408';
  g.save();
  g.translate(0, 3);
  g.fill(path);
  g.restore();
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, raise, hand: { x: wrist.x / W - 0.5, y: 1 - (wrist.y - 10) / H } };
}

export function createCrowd(camera, { colors, reducedMotion }) {
  const group = new THREE.Group();
  group.renderOrder = 10;
  camera.add(group);
  const disposables = [];
  const planeGeo = new THREE.PlaneGeometry(1, 1.5);
  const stickGeo = new THREE.PlaneGeometry(1, 1);
  stickGeo.translate(0, 0.5, 0); // 以下端（手）為軸心
  disposables.push(planeGeo, stickGeo);

  const people = [];
  for (const side of ['chifuyu', 'teto']) {
    const hex = '#' + colors[side].getHexString();
    for (let n = 0; n < ROW.length; n++) {
      const variant = ROW[n] + (side === 'teto' ? 3 : 0);
      const back = n % 2 === 1;
      const { tex, raise, hand } = personTexture(hex, variant);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      if (back) mat.color.multiplyScalar(0.48);
      disposables.push(tex, mat);
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.renderOrder = back ? 10 : 12;
      group.add(mesh);
      let stick = null;
      if (raise) {
        // 螢光棒：亮的光條（超過 bloom 門檻會發光暈）
        const sm = new THREE.MeshBasicMaterial({ color: colors[side].clone().lerp(new THREE.Color('#ffffff'), back ? 0.16 : 0.3).multiplyScalar(back ? 1 : 1.8), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, fog: false });
        disposables.push(sm);
        stick = new THREE.Mesh(stickGeo, sm);
        stick.renderOrder = mesh.renderOrder + 1;
        mesh.add(stick);
        stick.position.set(hand.x, hand.y * 1.5 - 0.75, 0.001);
        stick.scale.set(0.032, 0.24 + 0.04 * (variant % 4), 1);
      }
      // 有人每拍揮，有人兩拍揮一次。兩側節奏錯開，避免整排同步擺動。
      const slow = (n % 3 === 1) !== (side === 'teto');
      people.push({ side, n, mesh, stick, back, slow, phase: variant * 0.64, bob: 0 });
    }
  }

  // 拍子：每拍左右換邊揮一次
  const beatState = { count: 0, at: 0, interval: 0.5, last: -1 };
  let clockNow = 0;

  function layout(aspect, fov) {
    const halfH = DIST * Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const halfW = halfH * aspect;
    // 每一邊佔畫面寬度約 18%（最寬不超過高度的 0.7 倍），頭頂大約在畫面下緣往上 12–16%
    const span = Math.min(halfW * 0.36, halfH * 0.7);
    const h = halfH * 0.6;
    for (const p of people) {
      const dir = p.side === 'chifuyu' ? -1 : 1;
      const k = p.n / (ROW.length - 1);
      const w = h / 1.5;
      const x = dir * (halfW - span * k * 0.92 - w * 0.25);
      const y = -halfH + h * ((p.back ? 0.13 : 0.035) - k * 0.065 + 0.025 * Math.sin(p.phase));
      p.base = { x, y, z: -DIST - (p.back ? 0.1 : 0) };
      const size = w * (p.back ? 0.8 : 1);
      p.mesh.scale.set(size, size, 1);
      p.mesh.position.set(x, y, p.base.z);
    }
  }

  function update(dt, clock, { energy = 0, idle = false, chorus = 0 } = {}) {
    clockNow = clock;
    // 拍子的相位：上一拍到現在過了多少（0–1）
    const sinceBeat = clock - beatState.at;
    const live = beatState.last >= 0 && sinceBeat < beatState.interval * 2.5;
    const phase = live ? beatState.count + Math.min(1, sinceBeat / beatState.interval) : clock * 0.8;
    for (const p of people) {
      if (!p.base) continue;
      if (p.stick) {
        const sway = reducedMotion ? 0 : Math.cos(Math.PI * phase * (p.slow ? 0.5 : 1) + p.phase);
        const angle = (p.back ? -0.12 : 0.12) + sway * (idle ? 0.18 : 0.32 + 0.14 * chorus);
        p.stick.rotation.z += (angle - p.stick.rotation.z) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 12));
        p.stick.material.opacity = (p.back ? 0.62 : 0.84) + 0.1 * chorus;
      }
      p.bob *= Math.exp(-dt * 6);
      const lift = reducedMotion ? 0 : p.bob * (0.016 + 0.009 * chorus) + energy * 0.012 * (0.6 + 0.4 * Math.sin(clock * 2 + p.phase));
      p.mesh.position.y = p.base.y + lift;
    }
  }

  function beat() {
    const t = clockNow;
    if (beatState.last >= 0) {
      const iv = t - beatState.last;
      if (iv > 0.25 && iv < 1.2) beatState.interval += (iv - beatState.interval) * 0.5;
    }
    beatState.last = t;
    beatState.at = t;
    beatState.count++;
    for (const p of people) if (!p.slow || beatState.count % 2 === 0) p.bob = p.back ? 0.7 : 1;
  }

  return {
    layout,
    update,
    beat,
    setVisible(v) { group.visible = v; },
    dispose() {
      camera.remove(group);
      disposables.forEach((d) => d.dispose());
    },
  };
}
