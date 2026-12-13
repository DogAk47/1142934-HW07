/*
 * 舞台上的兩個角色立繪（2D 圖片放在 3D 舞台上，永遠正對鏡頭）。
 * 千冬站左邊、テト站右邊。跟著拍子點頭，落子時換表演姿勢跳一下，
 * 結束時勝方擺勝利姿勢、敗方擺失敗姿勢。還沒有立繪時用全息剪影佔位。
 *
 * 待機時使用兩份展示頁的分層角色，落子、選角和勝敗沿用專用姿勢。
 */
import * as THREE from 'three';
import { createIdleActor, portraitSlot } from './idle-actor.js';
import { ART, FLIP, LAYOUT, POSES } from './character-art.js';

const FLOOR_Y = -0.75;
const BASE_HEIGHT = 5.4; // 原圖整張畫布的高度（世界單位，放大倍率 1 時）；角色本身約佔 98%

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

// 白衣和皮膚的亮部柔和地收在舞台泛光門檻（0.72）以下。
function softenHighlights(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    float y = luminance(outgoingLight);
    if (y > 0.56) {
      float excess = y - 0.56;
      outgoingLight *= (0.56 + 0.16 * excess / (0.16 + excess)) / y;
    }
    #include <opaque_fragment>`);
}

/** 光只沿著朝向舞台燈的外輪廓和下半身打進來。 */
function configureSprite(mat, uniforms) {
  mat.onBeforeCompile = (shader) => {
    softenHighlights(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uRimStep;
        uniform vec3 uRimLight;`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        // 往斜上方取兩次透明度，分出窄的亮邊與內側柔光。
        float nearA = texture2D(map, vMapUv + uRimStep).a;
        float farA = texture2D(map, vMapUv + uRimStep * 2.8).a;
        float rim = max(0.0, diffuseColor.a - (0.72 * nearA + 0.28 * farA));
        float bounce = 1.0 - smoothstep(0.0, 0.50, vMapUv.y);
        vec3 room = 1.0 - min(diffuseColor.rgb, vec3(1.0));
        diffuseColor.rgb += room * uRimLight * (rim + bounce * 0.055);`);
  };
}

// 共用同一張姿勢貼圖。uSole 是鞋底在裁切貼圖中的 v，uLift 是跳起高度佔全身的比例。
function floorMaterial(uniforms, fragmentShader) {
  return new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPose;
      uniform float uSole;
      uniform float uLift;
      varying vec2 vLocal;
    ` + fragmentShader,
  });
}

// 沿著兩隻鞋底取樣 alpha，換姿勢、站距或左右翻轉時，接觸陰影都跟著鞋走。
const contactShader = /* glsl */ `
  uniform vec2 uFrame; // 水平中心、寬度，單位為角色身高
  void main() {
    vec2 p = vLocal;
    float u = (p.x - uFrame.x) / uFrame.y + 0.5;
    float lod = log2(float(textureSize(uPose, 0).y) * 0.022);
    float sole = textureLod(uPose, vec2(u, uSole + 0.016), lod).a;
    sole *= 1.0 - smoothstep(0.48, 0.55, abs(u - 0.5));
    float lift = smoothstep(0.0, 0.07, uLift);
    vec2 d = (p + vec2(0.0, 0.014)) / (vec2(0.175, 0.069) * (1.0 + 0.16 * lift));
    float ambient = 0.58 * exp(-dot(d,d)) * (1.0 - 0.48 * lift);
    float z = (p.y - 0.003) / (0.015 + 0.046 * lift);
    float contact = 0.96 * sole * exp(-z*z - 54.0 * uLift);
    float shade = 1.0 - (1.0 - contact) * (1.0 - ambient);
    gl_FragColor = vec4(0.001, 0.001, 0.003, shade);
  }`;

// 霧面地板只映出腳邊的一段。離地越高，取越模糊的 mip，倒影也越淡。
const reflectionShader = /* glsl */ `
  uniform vec3 uTint;
  void main() {
    float h = vLocal.y - uSole + uLift;
    if (h <= 0.0 || h >= 0.32) discard;
    vec2 uv = vLocal + vec2(0.5, 0.0);
    float lod = log2(float(textureSize(uPose, 0).y) * (0.005 + h * 0.15));
    vec4 reflected = textureLod(uPose, uv, lod);
    float fade = (1.0 - smoothstep(0.0, 0.32, h)) * exp(-5.0 * h);
    gl_FragColor = vec4(reflected.rgb * uTint, reflected.a * fade * 0.22);
  }`;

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
  let disposed = false;
  const spriteGeo = new THREE.PlaneGeometry(1, 1);
  spriteGeo.translate(0, 0.5, 0); // 原點在腳底
  const planeGeo = new THREE.PlaneGeometry(1, 0.36);
  planeGeo.translate(0, 0.18, 0);
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.translate(0, 0.5, 0);
  const shadowGeo = new THREE.PlaneGeometry(0.8, 0.4);
  const disposables = [spriteGeo, planeGeo, glowGeo, shadowGeo];
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const spill = new THREE.Color();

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
    const rim = { uRimLight: { value: new THREE.Color() }, uRimStep: { value: new THREE.Vector2() } };
    configureSprite(mat, rim);
    disposables.push(mat);
    const sprite = new THREE.Mesh(spriteGeo, mat);
    // 先畫地板光斑、薄霧和光柱，再畫陰影、倒影與立繪，避免白色光柱洗掉臉和鞋底。
    sprite.renderOrder = 4;

    // 背後的光暈（輪到他時比較亮）
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowMap, color: theme?.glowColor ? new THREE.Color(theme.glowColor) : colors[side].clone(), transparent: true, opacity: 0.2 * glowK,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    disposables.push(glowMat);
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.renderOrder = 1;

    const ground = {
      uPose: { value: placeholder }, uSole: { value: 0 }, uLift: { value: 0 },
      uFrame: { value: new THREE.Vector2(0, placeholder.image.width / placeholder.image.height) },
      uTint: { value: new THREE.Color() },
    };
    const shadowMat = floorMaterial(ground, contactShader);
    disposables.push(shadowMat);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.02;
    shadow.renderOrder = 3.1;

    group.add(shadow, glow, sprite);

    const reflMat = floorMaterial(ground, reflectionShader);
    disposables.push(reflMat);
    const refl = new THREE.Mesh(planeGeo, reflMat);
    refl.renderOrder = 3.2;
    reflectionParent?.add(refl);

    const layout = LAYOUT.sides?.[side];
    const k = layout ? HEIGHT / layout.canvas[1] : 0;            // 原圖 1 px = 幾個世界單位
    const idleRect = layout?.poses?.idle;
    const anchorX = idleRect ? (idleRect[0] + idleRect[2]) / 2 : 0; // 待機圖的中線對準站位

    const c = {
      side, pos, group, sprite, refl, mat, glow, glowMat, shadow, rim, ground,
      // 每個姿勢：貼圖和在舞台上的大小、位移（世界單位，腳底為原點）
      poses: { idle: { tex: placeholder, w: HEIGHT * placeholder.image.width / placeholder.image.height, h: HEIGHT, ox: 0, oy: 0, real: false } },
      actor: null, animated: null,
      beat: 0, hopY: 0, hopV: 0, actTimer: 0, pickTimer: 0, mood: null, dim: 1,
      phase: side === 'chifuyu' ? 0 : 1.7,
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
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        disposables.push(tex);
        const rect = layout?.poses?.[pose];
        const frame = rect ? frameOf(rect)
          : { w: HEIGHT * tex.image.width / tex.image.height, h: HEIGHT, ox: 0, oy: 0 };
        c.poses[pose] = { tex, ...frame, real: true };
        if (pose === 'idle') {
          onResize?.();
        }
      });
    }

    // 載入過程仍顯示現有 WebP，完成後只切換待機貼圖，不改相機框景和站位。
    const density = window.innerHeight * (window.devicePixelRatio || 1) >= 900 ? .75 : .5;
    createIdleActor(side, reducedMotion, density).then((actor) => {
      if (disposed) { actor.dispose(); return; }
      const tex = new THREE.CanvasTexture(actor.canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      disposables.push(tex, actor);
      c.actor = actor;
      c.animated = { tex, ...frameOf(actor.rect) };
      portraitSlot(side)?.append(actor.canvas);
    }).catch((error) => console.warn('待機動畫載入失敗，沿用靜態立繪', side, error));
  }

  function poseFor(c) {
    if (c.pickTimer > 0) return c.poses[c.side === 'teto' ? 'win' : 'act'] || c.poses.idle;
    if (c.actTimer > 0 && c.poses.act) return c.poses.act;
    if (c.mood === 'win' && c.poses.win) return c.poses.win;
    if (c.mood === 'lose' && c.poses.lose) return c.poses.lose;
    return c.animated || c.poses.idle;
  }

  // 和舞台薄霧共用光斑的位置、顏色與強度。限制多盞燈集中在勝方時的總亮度。
  function lightCharacter(c, spots, themeLevel) {
    spill.setScalar(0);
    let total = 0;
    for (const spot of spots) {
      const k = spot.k * Math.exp(-c.pos.distanceToSquared(spot.pos) / 8);
      spill.r += spot.color.r * k;
      spill.g += spot.color.g * k;
      spill.b += spot.color.b * k;
      total += k;
    }
    spill.multiplyScalar(1 / (0.4 + total));
    const color = colors[c.side];
    const light = c.rim.uRimLight.value;
    light.copy(color).multiplyScalar(0.30 + 0.12 * themeLevel).addScalar(0.045);
    light.add(spill.multiplyScalar(0.46)).multiplyScalar(c.dim);
    // 白色主光保留原本的膚色，僅帶少量環境色。
    c.mat.color.copy(light).multiplyScalar(0.19).addScalar(0.94 * c.dim);
    c.ground.uTint.value.copy(color).multiplyScalar(0.28).addScalar(0.56).multiply(c.mat.color);
  }

  function update(dt, clock, camera, { activeSide, spots, themeLevel, selecting, pointer }) {
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const yaw = Math.atan2(-right.z, right.x);
    for (const c of Object.values(chars)) {
      // 跳躍（落子、勝利時）
      c.hopV -= 30 * dt;
      c.hopY = Math.max(0, c.hopY + c.hopV * dt);
      if (c.hopY === 0 && c.hopV < 0) c.hopV = 0;
      c.actTimer = Math.max(0, c.actTimer - dt);
      c.pickTimer = Math.max(0, c.pickTimer - dt);

      // 骨架已經包含呼吸和點頭，僅對其他姿勢沿用原有彈跳縮放。
      const b = reducedMotion ? 0 : c.beat;
      const sway = reducedMotion ? 0 : Math.sin(clock * 2.1 + c.phase) * 0.025;
      const f = poseFor(c);
      if (c.actor?.update(dt, pointer, selecting)) c.animated.tex.needsUpdate = true;
      const sy = f === c.animated ? 1 : 1 - 0.055 * b + sway;
      const sx = f === c.animated ? 1 : 1 + 0.035 * b;
      const flip = FLIP[c.side] ? -1 : 1;
      c.sprite.scale.set(f.w * sx * flip, f.h * sy, 1);
      c.sprite.position.copy(right).multiplyScalar(f.ox * sx * flip).addScaledVector(up, f.oy * sy);
      c.sprite.position.y += c.hopY;
      c.beat *= Math.exp(-dt * 7);

      if (c.mat.map !== f.tex) {
        c.mat.map = f.tex;
        c.ground.uPose.value = f.tex;
        c.ground.uSole.value = -f.oy / f.h;
        c.ground.uFrame.value.set(f.ox / HEIGHT, f.w / HEIGHT);
        const out = c.side === 'chifuyu' ? -1 : 1;
        c.rim.uRimStep.value.set(out * flip * 0.0045 * f.h / f.w, 0.0035);
      }

      // 正對鏡頭
      c.sprite.quaternion.copy(camera.quaternion);
      c.glow.quaternion.copy(camera.quaternion);
      // 鞋底是三者共用的支點。倒影只跟鏡頭左右轉，若連俯角一起鏡射，45° 時會壓成一條線。
      c.ground.uLift.value = c.hopY / HEIGHT;
      c.shadow.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
      c.shadow.scale.set(HEIGHT * sx * flip, HEIGHT, 1);
      c.refl.position.copy(c.pos).addScaledVector(right, f.ox * sx * flip);
      c.refl.position.y += c.hopY + f.oy * sy;
      c.refl.rotation.y = yaw;
      c.refl.scale.copy(c.sprite.scale);

      // 敗方變暗、輪到誰誰的光暈比較亮
      // 敗方很暗；下棋時沒輪到的那一方稍微暗一點（當作輪到誰的提示）
      const waiting = !c.mood && activeSide && c.side !== activeSide;
      const goalDim = c.mood === 'lose' ? 0.45 : waiting ? (selecting ? 0.46 : 0.75) : 1;
      c.dim += (goalDim - c.dim) * (1 - Math.exp(-dt * (selecting ? 7 : 3)));
      lightCharacter(c, spots, themeLevel);
      const lit = c.mood === 'win' ? 0.45 : c.side === activeSide ? 0.32 : 0.14;
      c.glowMat.opacity += ((lit + b * 0.08) * glowK - c.glowMat.opacity) * (1 - Math.exp(-dt * 5));
      const idle = c.poses.idle;
      c.glow.scale.set(idle.w * 1.9, idle.h * 1.15, 1);
      c.glow.position.y = c.hopY - idle.h * 0.05;
    }
  }

  return {
    update,
    // 選角時千冬指向機台，テト比 V。沿用現有姿勢，站在原地，不觸發落子或勝利特效。
    select(side) {
      for (const c of Object.values(chars)) {
        c.pickTimer = !reducedMotion && c.side === side ? 1.15 : 0;
      }
    },
    beat() {
      for (const c of Object.values(chars)) {
        c.beat = 1;
        c.actor?.beat();
        if (c.mood === 'win' && !reducedMotion) c.hopV = 6;
      }
    },
    /** 落子的那一方表演一下 */
    act(side) {
      const c = chars[side];
      if (!c) return;
      c.actTimer = 0.5;
      if (!reducedMotion) c.hopV = 5.5;
    },
    /** 這一方的人聲軌出了一個音：張嘴一下 */
    sing(side) { chars[side]?.actor?.sing(); },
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
    dispose() { disposed = true; disposables.forEach((d) => d.dispose()); },
  };
}
