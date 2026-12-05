/*
 * 舞台上的兩個角色立繪（2D 圖片放在 3D 舞台上，永遠正對鏡頭）。
 * 千冬站左邊、テト站右邊。跟著拍子點頭，落子時換表演姿勢跳一下，
 * 結束時勝方擺勝利姿勢、敗方擺失敗姿勢。還沒有立繪時用全息剪影佔位。
 *
 * 待機圖上的小動畫（做法參考 Keshin2D／PuruPuru，程式自己寫）：
 * - 眨眼：閉眼小塊疊在臉上，隨機間隔，偶爾連眨兩下。
 * - 對嘴：自己那邊的人聲軌每出一個音，張嘴小塊就打開一下。
 * - テト的雙鑽頭：把頭兩側那塊網格往外彎，像彈簧一樣跟著拍子和跳躍晃。
 */
import * as THREE from 'three';
import { ART, FLIP, LAYOUT, POSES } from './character-art.js';

const FLOOR_Y = -0.75;
const BASE_HEIGHT = 5.4; // 原圖整張畫布的高度（世界單位，放大倍率 1 時）；角色本身約佔 98%

/**
 * テト雙鑽頭的範圍（teto-idle.png 原圖座標 [x0, 頂端（支點）y, x1, 底端 y]）。
 * 換了待機圖要重新量；量不準的話臉頰邊緣會跟著彎。
 */
const DRILLS = {
  teto: [[285, 150, 392, 352], [604, 150, 705, 352]],
};
const DRILL_FEATHER = 12; // 範圍邊緣漸變（原圖 px）

/** 全息剪影：戴耳機的 DJ 輪廓，掃描線 + 角色色描邊。 */
function placeholderTexture(color, side) {
  const W = 512, H = 1100;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const hex = '#' + color.getHexString();

  const path = new Path2D();
  // 頭
  path.arc(256, 190, 92, 0, Math.PI * 2);
  // 身體（肩膀到裙擺）
  const body = new Path2D();
  body.moveTo(150, 330);
  body.quadraticCurveTo(256, 290, 362, 330);
  body.lineTo(390, 560);
  body.lineTo(420, 760);
  body.lineTo(92, 760);
  body.lineTo(122, 560);
  body.closePath();
  // 腿
  const legs = new Path2D();
  legs.rect(176, 750, 58, 320);
  legs.rect(278, 750, 58, 320);
  // 頭髮：千冬短髮、テト雙鑽頭
  const hair = new Path2D();
  if (side === 'teto') {
    for (const dir of [-1, 1]) {
      const x = 256 + dir * 120;
      hair.ellipse(x, 300, 46, 130, dir * 0.15, 0, Math.PI * 2);
    }
  } else {
    hair.ellipse(256, 230, 120, 120, 0, Math.PI, Math.PI * 2);
    hair.rect(140, 220, 232, 70);
  }
  // 耳機
  const phones = new Path2D();
  phones.arc(256, 190, 112, Math.PI * 1.05, Math.PI * 1.95);

  const fill = g.createLinearGradient(0, 80, 0, H);
  fill.addColorStop(0, hex + 'aa');
  fill.addColorStop(1, hex + '22');
  g.fillStyle = fill;
  for (const p of [hair, path, body, legs]) g.fill(p);

  // 掃描線
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < H; y += 7) g.fillRect(0, y, W, 2);
  g.globalCompositeOperation = 'source-over';

  // 描邊
  g.lineWidth = 7;
  g.strokeStyle = hex;
  g.shadowColor = hex;
  g.shadowBlur = 18;
  for (const p of [hair, path, body, legs]) g.stroke(p);
  // 耳機
  g.lineWidth = 16;
  g.strokeStyle = '#e8ecff';
  g.stroke(phones);
  g.fillStyle = '#e8ecff';
  for (const dir of [-1, 1]) {
    g.beginPath();
    g.ellipse(256 + dir * 104, 205, 22, 38, 0, 0, Math.PI * 2);
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 把 テト鑽頭的彎曲加進立繪材質的頂點著色器 */
function addDrillDeform(mat, uniforms) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uDrillRect[2];   // uv：u0, 支點 v, u1, 底端 v
        uniform vec2 uDrillShear;     // 每往下 1 個 v，x 移多少（plane 本地單位）
        uniform vec2 uDrillFeather;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        for (int i = 0; i < 2; i++) {
          vec4 r = uDrillRect[i];
          float wx = smoothstep(r.x - uDrillFeather.x, r.x + uDrillFeather.x, uv.x)
                   * (1.0 - smoothstep(r.z - uDrillFeather.x, r.z + uDrillFeather.x, uv.x));
          float dv = clamp(r.y - uv.y, 0.0, r.y - r.w);
          float wy = smoothstep(0.0, 1.0, clamp((uv.y - (r.w - uDrillFeather.y)) / uDrillFeather.y, 0.0, 1.0));
          transformed.x += uDrillShear[i] * dv * wx * wy;
        }`);
  };
}

/**
 * @param {THREE.Scene} scene
 * @param {object} o
 * @param {{x:number}} o.center
 * @param {{chifuyu: THREE.Color, teto: THREE.Color}} o.colors
 * @param {THREE.Texture} o.glowMap
 * @param {boolean} o.reducedMotion
 * @param {() => void} o.onResize  立繪換圖、比例改變時呼叫（鏡頭要重算）
 * @param {object} o.theme  舞台配色（stage-theme.js）：glow 是背後光暈的倍率和顏色
 * @param {object} o.staging 站位（stage-theme.js 的 STAGINGS）：scale 放大倍率、offsetX 離控制器中心多遠、standZ 前後
 */
export function createCharacters(scene, { center, colors, glowMap, reducedMotion, onResize, reflectionParent, theme, staging }) {
  const glowK = theme?.glow ?? 1;
  const HEIGHT = BASE_HEIGHT * (staging?.scale ?? 1);
  const OFFSET_X = staging?.offsetX ?? 7.7;
  const STAND_Z = staging?.standZ ?? -2.4;
  const loader = new THREE.TextureLoader();
  // 立繪用細分過的平面，鑽頭那塊才彎得動；倒影很淡，用一格的就好
  const spriteGeo = new THREE.PlaneGeometry(1, 1, 40, 100);
  spriteGeo.translate(0, 0.5, 0); // 原點在腳底
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  planeGeo.translate(0, 0.5, 0);
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.translate(0, 0.5, 0);
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const patchGeo = new THREE.PlaneGeometry(1, 1);
  const disposables = [spriteGeo, planeGeo, glowGeo, shadowGeo, patchGeo];
  const right = new THREE.Vector3();

  const chars = {};
  for (const side of ['chifuyu', 'teto']) {
    const pos = new THREE.Vector3(center.x + (side === 'chifuyu' ? -OFFSET_X : OFFSET_X), FLOOR_Y, STAND_Z);
    const group = new THREE.Group();
    group.position.copy(pos);
    scene.add(group);

    const placeholder = placeholderTexture(colors[side], side);
    disposables.push(placeholder);
    const mat = new THREE.MeshBasicMaterial({
      map: placeholder, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false,
    });
    const drill = {
      uDrillRect: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uDrillShear: { value: new THREE.Vector2() },
      uDrillFeather: { value: new THREE.Vector2(0.01, 0.01) },
    };
    addDrillDeform(mat, drill);
    disposables.push(mat);
    const sprite = new THREE.Mesh(spriteGeo, mat);
    sprite.renderOrder = 2;

    // 背後的光暈（輪到他時比較亮）
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowMap, color: theme?.glowColor ? new THREE.Color(theme.glowColor) : colors[side].clone(), transparent: true, opacity: 0.2 * glowK,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    disposables.push(glowMat);
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.renderOrder = 1;

    // 腳下的影子
    const shadowMat = new THREE.MeshBasicMaterial({
      map: glowMap, color: '#000000', transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false,
    });
    disposables.push(shadowMat);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(2.6, 1.1, 1);

    group.add(shadow, glow, sprite);

    // 地板上的倒影：放進倒影群組，位置、朝向和本體一樣
    const reflMat = new THREE.MeshBasicMaterial({
      map: placeholder, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    });
    disposables.push(reflMat);
    const refl = new THREE.Mesh(planeGeo, reflMat);
    reflectionParent?.add(refl);

    const layout = LAYOUT.sides?.[side];
    const k = layout ? HEIGHT / layout.canvas[1] : 0;            // 原圖 1 px = 幾個世界單位
    const idleRect = layout?.poses?.idle;
    const anchorX = idleRect ? (idleRect[0] + idleRect[2]) / 2 : 0; // 待機圖的中線對準站位

    const c = {
      side, pos, group, sprite, refl, reflMat, mat, glow, glowMat, shadow, drill,
      // 每個姿勢：貼圖和在舞台上的大小、位移（世界單位，腳底為原點）
      poses: { idle: { tex: placeholder, w: HEIGHT * placeholder.image.width / placeholder.image.height, h: HEIGHT, ox: 0, oy: 0, real: false } },
      patches: {},
      beat: 0, hopY: 0, hopV: 0, actTimer: 0, mood: null, dim: 1,
      phase: side === 'chifuyu' ? 0 : 1.7,
      blinkT: 1 + Math.random() * 2, blinkSeq: [], eyesClosed: false,
      mouthOpen: false, mouthT: 0, mouthPending: false,
      flare: 0, flareV: 0,
    };
    chars[side] = c;

    /** 原圖座標的裁切框 → 舞台上的大小和位移 */
    const frameOf = (rect) => ({
      w: (rect[2] - rect[0]) * k,
      h: (rect[3] - rect[1]) * k,
      ox: ((rect[0] + rect[2]) / 2 - anchorX) * k,
      oy: (layout.floor - rect[3]) * k,
    });

    // 有真的立繪就載入
    for (const pose of POSES) {
      const url = ART[side][pose];
      if (!url) continue;
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        disposables.push(tex);
        const rect = layout?.poses?.[pose];
        const frame = rect ? frameOf(rect)
          : { w: HEIGHT * tex.image.width / tex.image.height, h: HEIGHT, ox: 0, oy: 0 };
        c.poses[pose] = { tex, ...frame, real: true };
        if (pose === 'idle') {
          setupDrills(c, side, layout);
          onResize?.();
        }
      });
    }

    // 閉眼、張嘴：疊在待機圖臉上的小塊（sprite 的子物件，跟著縮放和點頭）
    for (const kind of ['blink', 'mouth']) {
      const url = ART[side][kind];
      const rect = layout?.patches?.[kind];
      if (!url || !rect || !idleRect) continue;
      const pm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      disposables.push(pm);
      const mesh = new THREE.Mesh(patchGeo, pm);
      const [x0, y0, x1, y1] = idleRect;
      mesh.position.set(((rect[0] + rect[2]) / 2 - x0) / (x1 - x0) - 0.5, (y1 - (rect[1] + rect[3]) / 2) / (y1 - y0), 0.01);
      mesh.scale.set((rect[2] - rect[0]) / (x1 - x0), (rect[3] - rect[1]) / (y1 - y0), 1);
      mesh.renderOrder = 3;
      mesh.visible = false;
      sprite.add(mesh);
      c.patches[kind] = mesh;
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        disposables.push(tex);
        pm.map = tex;
        pm.needsUpdate = true;
      });
    }
  }

  /** 鑽頭範圍換算成待機圖的 uv */
  function setupDrills(c, side, layout) {
    const rects = DRILLS[side];
    const idle = layout?.poses?.idle;
    if (!rects || !idle) return;
    const [x0, y0, x1, y1] = idle;
    const W = x1 - x0, H = y1 - y0;
    rects.forEach(([a, top, b, bottom], i) => {
      c.drill.uDrillRect.value[i].set((a - x0) / W, (y1 - top) / H, (b - x0) / W, (y1 - bottom) / H);
    });
    c.drill.uDrillFeather.value.set(DRILL_FEATHER / W, (DRILL_FEATHER * 2) / H);
    c.drillRatio = H / W; // 旋轉角 → plane 本地單位的剪切量
  }

  function poseFor(c) {
    if (c.actTimer > 0 && c.poses.act) return c.poses.act;
    if (c.mood === 'win' && c.poses.win) return c.poses.win;
    if (c.mood === 'lose' && c.poses.lose) return c.poses.lose;
    return c.poses.idle;
  }

  /** 眨眼：等一段隨機時間，然後照 blinkSeq 一步一步開關眼睛 */
  function updateBlink(c, dt) {
    c.blinkT -= dt;
    if (c.blinkT > 0) return;
    if (c.blinkSeq.length) {
      const [closed, dur] = c.blinkSeq.shift();
      c.eyesClosed = closed;
      c.blinkT = dur;
    } else {
      c.eyesClosed = false;
      c.blinkT = 1.8 + Math.random() * 3.6;
      c.blinkSeq = Math.random() < 0.2 ? [[true, 0.1], [false, 0.08], [true, 0.11]] : [[true, 0.12]];
    }
  }

  /** 對嘴：一個音張開 0.16 秒，至少閉 0.05 秒才會再張開（快的句子才看得出一個一個字） */
  function updateMouth(c, dt) {
    c.mouthT -= dt;
    if (c.mouthT > 0) return;
    if (c.mouthOpen) {
      c.mouthOpen = false;
      c.mouthT = 0.05;
    } else if (c.mouthPending) {
      c.mouthPending = false;
      c.mouthOpen = true;
      c.mouthT = 0.16;
    }
  }

  function update(dt, clock, camera, { activeSide }) {
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    for (const c of Object.values(chars)) {
      // 跳躍（落子、勝利時）
      const wasUp = c.hopY > 0;
      c.hopV -= 30 * dt;
      c.hopY = Math.max(0, c.hopY + c.hopV * dt);
      if (c.hopY === 0 && c.hopV < 0) {
        if (wasUp) c.flareV -= 1.4 * Math.min(1, -c.hopV / 6); // 落地時鑽頭往內甩
        c.hopV = 0;
      }
      c.actTimer = Math.max(0, c.actTimer - dt);

      // 跟拍子點頭：壓扁一下再彈回
      const b = reducedMotion ? 0 : c.beat;
      const sway = reducedMotion ? 0 : Math.sin(clock * 2.1 + c.phase) * 0.025;
      const sy = 1 - 0.055 * b + sway;
      const sx = 1 + 0.035 * b;
      const flip = FLIP[c.side] ? -1 : 1;
      const f = poseFor(c);
      c.sprite.scale.set(f.w * sx * flip, f.h * sy, 1);
      c.sprite.position.copy(right).multiplyScalar(f.ox * sx * flip);
      c.sprite.position.y += c.hopY + f.oy;
      c.beat *= Math.exp(-dt * 7);

      if (c.mat.map !== f.tex) {
        c.mat.map = f.tex;
        c.mat.needsUpdate = true;
        c.reflMat.map = f.tex;
        c.reflMat.needsUpdate = true;
      }

      // 臉上的小塊只在待機圖上
      const onIdle = f === c.poses.idle && f.real;
      updateBlink(c, dt);
      updateMouth(c, dt);
      if (c.patches.blink) c.patches.blink.visible = onIdle && c.eyesClosed && !!c.patches.blink.material.map;
      // 兩塊只在羽化的外圈有一點重疊（那圈和待機圖一樣），可以同時出現
      if (c.patches.mouth) c.patches.mouth.visible = onIdle && c.mouthOpen && !!c.patches.mouth.material.map;

      // 鑽頭：彈簧（往外甩 flare）＋慢慢左右晃（sway）
      if (c.drillRatio && !reducedMotion) {
        const acc = -150 * c.flare - 7 * c.flareV;
        c.flareV += acc * dt;
        c.flare = THREE.MathUtils.clamp(c.flare + c.flareV * dt, -0.14, 0.14);
        const swing = Math.sin(clock * 1.4 + c.phase) * 0.035 + Math.sin(clock * 2.3) * 0.012;
        const amt = onIdle ? 1 : 0;
        c.drill.uDrillShear.value.set((swing - c.flare) * c.drillRatio * amt, (swing + c.flare) * c.drillRatio * amt);
      } else {
        c.drill.uDrillShear.value.set(0, 0);
      }

      // 正對鏡頭
      c.sprite.quaternion.copy(camera.quaternion);
      c.glow.quaternion.copy(camera.quaternion);
      c.refl.position.copy(c.pos).add(c.sprite.position);
      c.refl.quaternion.copy(camera.quaternion);
      c.refl.scale.copy(c.sprite.scale);

      // 敗方變暗、輪到誰誰的光暈比較亮
      // 敗方很暗；下棋時沒輪到的那一方稍微暗一點（當作輪到誰的提示）
      const goalDim = c.mood === 'lose' ? 0.45 : !c.mood && activeSide && c.side !== activeSide ? 0.75 : 1;
      c.dim += (goalDim - c.dim) * (1 - Math.exp(-dt * 3));
      c.mat.color.setScalar(c.dim);
      c.reflMat.color.setScalar(c.dim);
      for (const p of Object.values(c.patches)) p.material.color.setScalar(c.dim);
      const lit = c.mood === 'win' ? 0.45 : c.side === activeSide ? 0.32 : 0.14;
      c.glowMat.opacity += ((lit + b * 0.08) * glowK - c.glowMat.opacity) * (1 - Math.exp(-dt * 5));
      const idle = c.poses.idle;
      c.glow.scale.set(idle.w * 1.9, idle.h * 1.15, 1);
      c.glow.position.y = c.hopY - idle.h * 0.05;
      c.shadow.material.opacity = 0.7 * (1 - Math.min(0.6, c.hopY / 1.5));
    }
  }

  return {
    update,
    beat() {
      for (const c of Object.values(chars)) {
        c.beat = 1;
        c.flareV += 0.5;
        if (c.mood === 'win' && !reducedMotion) c.hopV = 6;
      }
    },
    /** 落子的那一方表演一下 */
    act(side) {
      const c = chars[side];
      if (!c) return;
      c.actTimer = 0.5;
      if (!reducedMotion) { c.hopV = 5.5; c.flareV += 1.2; }
    },
    /** 這一方的人聲軌出了一個音：張嘴一下 */
    sing(side) {
      const c = chars[side];
      if (!c) return;
      if (!c.mouthOpen && c.mouthT <= 0) { c.mouthOpen = true; c.mouthT = 0.16; } else c.mouthPending = true;
    },
    /** winner：'chifuyu' | 'teto' | null（平手）；undefined 回到遊戲中 */
    setEnding(winner) {
      for (const c of Object.values(chars)) {
        c.mood = winner === undefined || winner === null ? null : c.side === winner ? 'win' : 'lose';
      }
    },
    position(side) { return chars[side].pos; },
    /** 結局鏡頭推近用：角色胸口一帶的位置和立繪高度 */
    focus(side) {
      const c = chars[side];
      const h = c.poses.idle.h;
      return { x: c.pos.x, y: c.pos.y + h * 0.62, z: c.pos.z, h };
    },
    /**
     * 鏡頭要框住的點：立繪正對鏡頭，所以頭頂在鏡頭「上方」方向（仰角 elev 時往後倒）。
     * feetOnly：只要腳和左右寬度（頭可以頂到畫面上緣）
     */
    fitPoints(elev, { feetOnly = false } = {}) {
      const pts = [];
      for (const c of Object.values(chars)) {
        const idle = c.poses.idle;
        const up = new THREE.Vector3(0, Math.cos(elev), -Math.sin(elev)).multiplyScalar((idle.h + idle.oy) * 1.1);
        const hw = idle.w / 2;
        for (const dx of [idle.ox - hw, idle.ox + hw]) {
          const foot = new THREE.Vector3(c.pos.x + dx, c.pos.y, c.pos.z);
          pts.push(foot);
          if (!feetOnly) pts.push(foot.clone().add(up));
        }
      }
      return pts;
    },
    /** 除錯用：兩個角色的內部狀態 */
    get debug() { return chars; },
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}
