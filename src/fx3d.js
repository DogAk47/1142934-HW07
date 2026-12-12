/*
 * 打碟台上的特效。
 *
 * - 落子：衝擊波光環沿著 pad 表面擴散（只畫在 pad 區裡），同時噴出該方顏色的火花，翻越多子火花越多。
 * - 佔角：大光環 + 一大把火花，再從角落沿著棋盤兩條邊立起兩段發光的五線譜，像緞帶一樣從角落往外波動。
 *   譜上的音符照「佔角過門」實際演奏的音（StudioAudio.cornerPlan）：音高決定在譜上的高低，
 *   響一個音就亮一顆；橫的那段放旋律（千冬的吉他琶音／テト的刷弦），直的那段放節奏（撥弦、鼓、貝斯）。
 *   過門播完，譜線和音符炸成火花散掉。
 *
 * 火花是一個 Points（CPU 更新位置，一次畫完），光環是幾片共用的平面 shader。
 * 五線譜每段是一條細分的長方形，波動在 vertex shader 裡算、五條線在 fragment shader 裡畫；
 * 音符是 Sprite，位置用同一個波動公式（staffPoint）在 JS 裡算，所以會跟著譜線一起起伏。
 * 減少動態效果（reducedMotion）時不噴火花、光環不擴散，五線譜照樣出現但不波動、不炸開。
 */
import * as THREE from 'three';

const PAD_TOP = 0.285;         // 特效畫在 pad 頂面上方一點點
const GRID = 3.93;             // pad 區外緣（中心到邊的距離）
const LINE_GAP = 0.11;         // 五線譜相鄰兩個位置（線 ↔ 間）的距離；五條線高 0.88
const STAFF_Y = PAD_TOP + 0.62; // 立起來的五線譜中線離地多高（譜底下留一點空隙）
const STAFF_H = 8 * LINE_GAP + 0.5; // 譜的那片長方形高度（上下各多留一點給暗底的柔邊）
const ARM_START = 1.05;        // 音符從離角落多遠開始排（讓開角落那顆 pad）
const ARM_LEN = 7.9;           // 一段五線譜的長度（角落外緣 → 對邊外緣）
const LEAN = { h: 0.3, v: 0.6 }; // 往棋盤外側傾斜（弧度）。直的那段幾乎是側面對著鏡頭，要斜多一點五條線才分得開
const WAVE_K = 1.9;            // 波動：每單位長度幾弧度（波長約 3.3）
const WAVE_W = 6.5;            // 波動速度（弧度／秒，約兩拍一個起伏）
const WAVE_AMP = 0.14;         // 離角落遠的那端最大起伏

// ---------------------------------------------------------------- 貼圖

function sparkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * 音符字形（白色，Sprite 再染色）。不用字型裡的 ♪，自己畫，哪台電腦看起來都一樣。
 * 每格 128×128，符頭中心固定在 (HEAD_X, HEAD_Y)，Sprite 的 center 對準符頭，符頭就會落在譜上的位置。
 */
const GLYPH = 128, HEAD_X = 44, HEAD_Y = 100;
function glyphTextures() {
  const make = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = GLYPH;
    const g = c.getContext('2d');
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineCap = 'round';
    draw(g);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const head = (g, x, y) => {
    g.save();
    g.translate(x, y);
    g.rotate(-0.38);
    g.beginPath();
    g.ellipse(0, 0, 15, 10.5, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  const stem = (g, top, x = HEAD_X + 13) => { g.fillRect(x, top, 4.5, HEAD_Y - top); };
  const flag = (g, top, x = HEAD_X + 15) => {
    g.beginPath();
    g.moveTo(x, top);
    g.bezierCurveTo(x + 6, top + 18, x + 30, top + 24, x + 22, top + 54);
    g.bezierCurveTo(x + 26, top + 30, x + 10, top + 26, x + 2, top + 22);
    g.closePath();
    g.fill();
  };
  return {
    eighth: make((g) => { head(g, HEAD_X, HEAD_Y); stem(g, 26); flag(g, 26); }),
    quarter: make((g) => { head(g, HEAD_X, HEAD_Y); stem(g, 26); }),
    x: make((g) => {
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(HEAD_X - 11, HEAD_Y - 10); g.lineTo(HEAD_X + 11, HEAD_Y + 10);
      g.moveTo(HEAD_X - 11, HEAD_Y + 10); g.lineTo(HEAD_X + 11, HEAD_Y - 10);
      g.stroke();
      stem(g, 26, HEAD_X + 10);
    }),
    chord: make((g) => {
      head(g, HEAD_X, HEAD_Y);
      head(g, HEAD_X, HEAD_Y - 22);
      head(g, HEAD_X, HEAD_Y - 44);
      stem(g, 8);
    }),
  };
}

// ---------------------------------------------------------------- 光環 shader

const ringShader = {
  vertexShader: /* glsl */ `
    varying vec2 vP;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vP = w.xz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec2 uC;
    uniform float uR;
    uniform float uW;
    uniform float uA;
    uniform vec3 uColor;
    uniform float uGrid;
    varying vec2 vP;
    void main() {
      float d = length(vP - uC);
      float x = (d - uR) / uW;
      float ring = exp(-x * x);
      float trail = smoothstep(uR, uR * 0.35, d) * step(d, uR) * 0.22;   // 波後面淡淡的一片
      vec2 a = abs(vP);
      float inside = smoothstep(uGrid + 0.14, uGrid - 0.06, max(a.x, a.y)); // 只在 pad 區裡
      vec3 c = mix(uColor, vec3(1.0), 0.45 * ring * ring) * (ring + trail);
      gl_FragColor = vec4(c * uA * inside, 1.0);
    }`,
};

// ---------------------------------------------------------------- 五線譜 shader

/**
 * 一段立起來的五線譜。geometry 的 x 是 0–1（乘上 uLenMax 變成離角落的距離 d），y 是譜面上的高度 v（世界單位）。
 * 波動：沿著譜面上下起伏（uUp）再加一點前後擺（uNormal），越遠離角落擺越大；和 JS 的 staffPoint() 是同一個公式。
 * 混色是預乘的：rgb 是發光的線（相加），alpha 是線底下的暗底（把後面的 pad 壓暗一點，線才看得清楚）。
 */
const staffShader = {
  vertexShader: /* glsl */ `
    uniform float uTime;
    uniform float uAmp;
    uniform float uLenMax;
    uniform vec3 uStart;
    uniform vec3 uDir;
    uniform vec3 uUp;
    uniform vec3 uNormal;
    varying float vD;
    varying float vV;
    void main() {
      float d = position.x * uLenMax;
      float v = position.y;
      float a = uAmp * (0.25 + 0.75 * clamp(d / 3.0, 0.0, 1.0));
      float ph = d * ${WAVE_K.toFixed(2)} - uTime;
      vec3 p = uStart + uDir * d + uUp * (v + a * sin(ph)) + uNormal * (a * 0.8 * cos(ph * 0.8 + 0.6));
      vD = d;
      vV = v;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uLen;
    uniform float uFlash;
    uniform float uGap;
    varying float vD;
    varying float vV;
    void main() {
      if (vD > uLen) discard;
      float edge = smoothstep(uLen, uLen - 0.4, vD) * smoothstep(0.0, 0.12, vD);
      float aa = fwidth(vV);
      float lines = 0.0, halo = 0.0;
      for (int k = 0; k < 5; k++) {
        float dist = abs(vV - float(k * 2 - 4) * uGap);
        lines = max(lines, 1.0 - smoothstep(0.016, 0.016 + aa * 1.5, dist));
        halo += exp(-dist * dist / 0.0022);
      }
      float hh = 4.0 * uGap + 0.09;
      float fill = (1.0 - smoothstep(hh, hh + 0.12, abs(vV))) * 0.45;
      vec3 glow = uColor * (lines + halo * 0.1) * (0.85 + 0.6 * uFlash);
      gl_FragColor = vec4(glow * uOpacity * edge, fill * uOpacity * edge);
    }`,
};

/** 譜面上一點的世界座標（和 staffShader 的 vertex shader 同一個公式）：d 離角落多遠、v 譜面上的高度 */
function staffPoint(arm, d, v, wt, amp, out) {
  const a = amp * (0.25 + 0.75 * Math.min(1, Math.max(0, d / 3)));
  const ph = d * WAVE_K - wt;
  return out.copy(arm.start)
    .addScaledVector(arm.dir, d)
    .addScaledVector(arm.up, v + a * Math.sin(ph))
    .addScaledVector(arm.normal, a * 0.8 * Math.cos(ph * 0.8 + 0.6));
}

// ---------------------------------------------------------------- 主體

/**
 * @param {THREE.Scene} scene
 * @param {object} o
 * @param {{chifuyu: THREE.Color, teto: THREE.Color}} o.colors
 * @param {{x0:number,x1:number,z0:number,z1:number}} o.body   機殼範圍（火花落在機殼上會彈）
 * @param {number} o.floorY      舞台地板高度
 * @param {boolean} o.reducedMotion
 */
export function createFx(scene, { colors, body, floorY = -0.75, reducedMotion = false }) {
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  let lowQuality = false;
  const now = () => performance.now() / 1000; // 音符時間用真實時間（畫面的 clock 遇到掉幀會被夾住、慢慢落後）

  // ---------------------------------------------------------------- 火花
  const MAX = 900;
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const age = new Float32Array(MAX);
  const life = new Float32Array(MAX);  // 0 = 沒在用
  const tint = new Float32Array(MAX * 3);
  const sparkGeo = keep(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.Points(sparkGeo, keep(new THREE.PointsMaterial({
    size: 0.7, map: keep(sparkTexture()), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
  })));
  sparks.frustumCulled = false;
  sparks.renderOrder = 7;
  scene.add(sparks);
  let cursor = 0, alive = 0;

  function spark(x, y, z, vx, vy, vz, color, l) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    if (!life[i]) alive++;
    const j = i * 3;
    pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
    vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    tint[j] = color.r; tint[j + 1] = color.g; tint[j + 2] = color.b;
    age[i] = 0;
    life[i] = l;
  }

  /** 從一點往上噴一把火花。spread 水平速度、up 往上的速度、n 顆數 */
  function burst(x, y, z, color, n, { spread = [0.8, 2.6], up = [2.2, 4.6], l = [0.5, 1.0], jitter = 0.18 } = {}) {
    if (reducedMotion) return;
    const count = Math.round(n * (lowQuality ? 0.5 : 1));
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const h = spread[0] + Math.random() * (spread[1] - spread[0]);
      spark(
        x + (Math.random() - 0.5) * jitter, y, z + (Math.random() - 0.5) * jitter,
        Math.cos(a) * h, up[0] + Math.random() * (up[1] - up[0]), Math.sin(a) * h,
        color, l[0] + Math.random() * (l[1] - l[0]),
      );
    }
  }

  /** 火花落下來碰到的表面高度：pad 區、機殼面板、舞台地板 */
  function surface(x, z) {
    if (Math.abs(x) < GRID && Math.abs(z) < GRID) return PAD_TOP - 0.01;
    if (x > body.x0 && x < body.x1 && z > body.z0 && z < body.z1) return 0.05;
    return floorY;
  }

  function updateSparks(dt) {
    if (!alive) return;
    const drag = Math.exp(-dt * 1.6);
    for (let i = 0; i < MAX; i++) {
      const j = i * 3;
      if (!life[i]) continue;
      age[i] += dt;
      const t = age[i] / life[i];
      if (t >= 1) {
        life[i] = 0;
        alive--;
        col[j] = col[j + 1] = col[j + 2] = 0;
        continue;
      }
      vel[j] *= drag; vel[j + 2] *= drag;
      vel[j + 1] = vel[j + 1] * drag - 9.8 * dt;
      pos[j] += vel[j] * dt;
      pos[j + 1] += vel[j + 1] * dt;
      pos[j + 2] += vel[j + 2] * dt;
      const floor = surface(pos[j], pos[j + 2]);
      if (pos[j + 1] < floor && vel[j + 1] < 0) {
        pos[j + 1] = floor;
        vel[j + 1] *= -0.32;
        vel[j] *= 0.55;
        vel[j + 2] *= 0.55;
      }
      // 剛噴出來是白熱的，很快冷成該方的顏色，最後淡掉
      const hot = Math.max(0, 1 - t * 5);
      const fade = Math.pow(1 - t, 1.3) * 2.4;
      col[j] = (tint[j] + (1 - tint[j]) * hot) * fade;
      col[j + 1] = (tint[j + 1] + (1 - tint[j + 1]) * hot) * fade;
      col[j + 2] = (tint[j + 2] + (1 - tint[j + 2]) * hot) * fade;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 光環
  const ringGeo = keep(new THREE.PlaneGeometry(1, 1));
  ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  function ring(x, z, color, { r = 2.2, dur = 0.55, strength = 1, delay = 0 } = {}) {
    let o = rings.find((q) => !q.mesh.visible && !q.queued);
    if (!o) {
      const mat = keep(new THREE.ShaderMaterial({
        uniforms: {
          uC: { value: new THREE.Vector2() }, uR: { value: 0 }, uW: { value: 0.1 }, uA: { value: 0 },
          uColor: { value: new THREE.Color() }, uGrid: { value: GRID },
        },
        vertexShader: ringShader.vertexShader,
        fragmentShader: ringShader.fragmentShader,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.renderOrder = 5;
      mesh.visible = false;
      scene.add(mesh);
      o = { mesh, mat };
      rings.push(o);
    }
    Object.assign(o, { t: -delay, dur, r, strength, queued: true });
    o.mat.uniforms.uC.value.set(x, z);
    o.mat.uniforms.uColor.value.copy(color).multiplyScalar(1.7);
    const size = 2 * (r + 1);
    o.mesh.scale.set(size, 1, size);
    o.mesh.position.set(x, PAD_TOP + 0.012, z);
  }

  function updateRings(dt) {
    for (const o of rings) {
      if (!o.queued) continue;
      o.t += dt;
      if (o.t < 0) continue;
      const k = o.t / o.dur;
      if (k >= 1) { o.mesh.visible = false; o.queued = false; continue; }
      o.mesh.visible = true;
      const ease = reducedMotion ? 0.35 : 1 - Math.pow(1 - k, 3);
      const u = o.mat.uniforms;
      u.uR.value = 0.15 + (o.r - 0.15) * ease;
      u.uW.value = 0.1 + 0.22 * k;
      u.uA.value = Math.pow(1 - k, 1.6) * o.strength;
    }
  }

  // ---------------------------------------------------------------- 佔角的五線譜
  const glyphs = glyphTextures();
  for (const t of Object.values(glyphs)) keep(t);
  const staffGeo = keep(new THREE.PlaneGeometry(1, STAFF_H, 96, 1));
  staffGeo.translate(0.5, 0, 0);
  const staffs = [];

  // 哪些音放在橫的那段（旋律），其餘放直的那段（節奏）
  const MELODY = { chifuyu: ['cgtr'], teto: ['gtr'] };
  const DRUM_POS = { crash: 9, 'tom-hi': 7, snare: 5, 'tom-lo': 3, kick: 1 };

  /** 沒接音樂或引擎沒在播時的備用譜：往上爬的琶音 + 四拍 */
  function fallbackPlan(side) {
    const step = 0.121;
    const mel = MELODY[side][0];
    const notes = [];
    for (let s = 0; s < 12; s++) notes.push({ s, n: 64 + [0, 3, 7, 10, 12, 15, 19, 22, 24, 27, 31, 34][s], inst: mel, in: 0.12 + s * step });
    for (const s of [0, 4, 8, 12]) notes.push({ s, n: side === 'teto' ? 'snare' : 76 + s, inst: side === 'teto' ? 'drums' : 'pizz', in: 0.12 + s * step });
    return { silent: true, step, notes };
  }

  /** 把過門的音符表排成兩段譜上的音符：{ arm, s, pos（譜上第幾個位置，0 = 最下面那條線）, glyph, at } */
  function layout(plan, side, t0) {
    const mel = MELODY[side] || [];
    const groups = new Map();
    for (const e of plan.notes) {
      const arm = mel.includes(e.inst) ? 'h' : 'v';
      const s = Math.round(e.s);
      const key = `${arm}:${s}`;
      if (!groups.has(key)) groups.set(key, { arm, s, at: t0 + Math.max(0, e.in), list: [] });
      groups.get(key).list.push(e);
    }
    // 音高範圍（各段、各類分開算），對應到譜上的高低
    const range = {};
    const kindOf = (arm, e) => (e.inst === 'bass' ? 'bass' : arm);
    for (const g of groups.values()) {
      for (const e of g.list) {
        if (typeof e.n !== 'number') continue;
        const k = kindOf(g.arm, e);
        const r = range[k] || (range[k] = [Infinity, -Infinity]);
        r[0] = Math.min(r[0], e.n);
        r[1] = Math.max(r[1], e.n);
      }
    }
    const place = (k, n) => {
      const [lo, hi] = range[k];
      const span = k === 'bass' ? [0, 2] : [1, 7];
      return Math.round(span[0] + (hi > lo ? (n - lo) / (hi - lo) : 0.5) * (span[1] - span[0]));
    };
    const out = [];
    for (const g of groups.values()) {
      const drums = g.list.filter((e) => e.inst === 'drums');
      for (const e of drums) out.push({ arm: g.arm, s: g.s, at: g.at, pos: DRUM_POS[e.n] ?? 5, glyph: 'x' });
      const bass = g.list.filter((e) => e.inst === 'bass' && typeof e.n === 'number');
      for (const e of bass) out.push({ arm: g.arm, s: g.s, at: g.at, pos: place('bass', e.n), glyph: 'quarter' });
      const pitched = g.list.filter((e) => e.inst !== 'drums' && e.inst !== 'bass' && typeof e.n === 'number');
      if (pitched.length > 1) {
        const avg = pitched.reduce((a, e) => a + e.n, 0) / pitched.length;
        out.push({ arm: g.arm, s: g.s, at: g.at, pos: Math.min(6, place(kindOf(g.arm, pitched[0]), avg)), glyph: 'chord' });
      } else if (pitched.length === 1) {
        out.push({ arm: g.arm, s: g.s, at: g.at, pos: place(kindOf(g.arm, pitched[0]), pitched[0].n), glyph: (pitched[0].l ?? 1) > 3 ? 'quarter' : 'eighth' });
      }
    }
    return out;
  }

  function createStaff(idx, side, getPlan) {
    const row = idx >> 3, colI = idx & 7;
    const cx = colI - 3.5, cz = row - 3.5;
    const color = colors[side];
    // 譜線用該方的顏色、亮度壓一點；音符偏白、比較亮，才從譜線上跳出來
    const lineCol = color.clone().lerp(new THREE.Color(1, 1, 1), 0.12).multiplyScalar(1.25);
    const noteCol = color.clone().lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(2.6);
    const dx = colI === 0 ? 1 : -1;     // 橫的那段往哪邊延伸
    const dz = row === 0 ? 1 : -1;      // 直的那段往哪邊延伸
    const outX = colI === 0 ? -1 : 1;   // 棋盤外側
    const outZ = row === 0 ? -1 : 1;
    // 兩段都從角落的外角出發，立在 pad 區外緣，往外側斜一點
    const Y = new THREE.Vector3(0, 1, 0);
    const arm = (start, dir, out, lean) => {
      const up = Y.clone().multiplyScalar(Math.cos(lean)).addScaledVector(out, Math.sin(lean)).normalize();
      return { start, dir, up, normal: new THREE.Vector3().crossVectors(dir, up).normalize() };
    };
    const corner = new THREE.Vector3(cx + outX * 0.47, STAFF_Y, cz + outZ * 0.47);
    const arms = {
      h: arm(corner.clone(), new THREE.Vector3(dx, 0, 0), new THREE.Vector3(0, 0, outZ), LEAN.h),
      v: arm(corner.clone(), new THREE.Vector3(0, 0, dz), new THREE.Vector3(outX, 0, 0), LEAN.v),
    };
    const group = new THREE.Group();
    scene.add(group);
    const mats = [];
    for (const a of Object.values(arms)) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uAmp: { value: 0 }, uLenMax: { value: ARM_LEN }, uLen: { value: 0 },
          uStart: { value: a.start }, uDir: { value: a.dir }, uUp: { value: a.up }, uNormal: { value: a.normal },
          uColor: { value: lineCol }, uOpacity: { value: 0 }, uFlash: { value: 0 }, uGap: { value: LINE_GAP },
        },
        vertexShader: staffShader.vertexShader,
        fragmentShader: staffShader.fragmentShader,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(staffGeo, mat);
      mesh.frustumCulled = false; // 位置在 shader 裡算，包圍盒不準
      mesh.renderOrder = 5;
      group.add(mesh);
      mats.push(mat);
    }
    const st = { side, color, group, mats, arms, t: 0, wt: 0, amp: 0, plan: null, notes: [], endAt: Infinity, phase: 'draw', flash: 0, burstAt: 0 };

    st.begin = () => {
      const plan = getPlan() || fallbackPlan(side);
      const t0 = now();
      const spots = layout(plan, side, t0);
      const lastAt = spots.reduce((a, n) => Math.max(a, n.at), t0);
      st.endAt = Math.max(lastAt, t0 + 0.8) + 0.45;
      for (const n of spots) {
        const d = ARM_START + (n.s / 15) * (ARM_LEN - ARM_START - 0.45);
        const mat = new THREE.SpriteMaterial({ map: glyphs[n.glyph], color: noteCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const sprite = new THREE.Sprite(mat);
        sprite.center.set(HEAD_X / GLYPH, 1 - HEAD_Y / GLYPH);
        sprite.scale.setScalar(0.001);
        sprite.renderOrder = 6;
        group.add(sprite);
        st.notes.push({ ...n, d, v: (n.pos - 4) * LINE_GAP, sprite, mat, shown: false, k: 0 });
      }
      st.plan = plan;
    };
    st.dispose = () => {
      scene.remove(group);
      for (const m of mats) m.dispose();
      for (const n of st.notes) n.mat.dispose();
    };
    return st;
  }

  const tmpP = new THREE.Vector3();
  function updateStaffs(dt) {
    const t = now();
    for (let i = staffs.length - 1; i >= 0; i--) {
      const st = staffs[i];
      if (!st.plan) st.begin();
      st.t += dt;
      // 譜從角落往外長出來
      const draw = reducedMotion ? 1 : Math.min(1, st.t / 0.45);
      const ease = 1 - Math.pow(1 - draw, 3);
      let fade = 1;
      if (st.phase === 'draw' && t >= st.endAt) {
        st.phase = 'out';
        st.burstAt = st.t;
        // 炸成火花：沿著每條譜線、每顆音符
        for (const arm of Object.values(st.arms)) {
          for (let k = 0; k < 5; k++) {
            for (let j = 0; j < 7; j++) {
              const p = staffPoint(arm, Math.random() * ARM_LEN, (k * 2 - 4) * LINE_GAP, st.wt, st.amp, tmpP);
              burst(p.x, p.y, p.z, st.color, 1, { spread: [0.2, 1.1], up: [0.6, 2.4], l: [0.45, 0.85], jitter: 0.05 });
            }
          }
        }
        for (const n of st.notes) burst(n.sprite.position.x, n.sprite.position.y + 0.1, n.sprite.position.z, st.color, 6, { spread: [0.4, 1.6], up: [1.2, 3.2], l: [0.5, 0.9], jitter: 0.1 });
      }
      if (st.phase === 'out') fade = Math.max(0, 1 - (st.t - st.burstAt) / (reducedMotion ? 0.6 : 0.3));
      st.flash *= Math.exp(-dt * 6);
      // 波動：一出來就開始起伏，音符響的時候波浪大一下
      if (!reducedMotion) {
        st.wt += dt * WAVE_W;
        st.amp = WAVE_AMP * Math.min(1, st.t / 0.5) * (1 + 0.8 * st.flash) * (st.phase === 'out' ? 1 + (1 - fade) : 1);
      }
      for (const m of st.mats) {
        const u = m.uniforms;
        u.uTime.value = st.wt;
        u.uAmp.value = st.amp;
        u.uLen.value = ARM_LEN * ease;
        u.uOpacity.value = Math.min(1, st.t / 0.15) * fade;
        u.uFlash.value = st.flash;
      }
      // 音符：響了就亮、彈一下，跟著譜線起伏
      for (const n of st.notes) {
        if (!n.shown && t >= n.at) {
          n.shown = true;
          st.flash = 1;
        }
        if (!n.shown) continue;
        const first = n.k === 0;
        n.k = Math.min(1, n.k + dt / 0.16);
        staffPoint(st.arms[n.arm], n.d, n.v, st.wt, st.amp, n.sprite.position);
        if (first && t - n.at < 0.5) burst(n.sprite.position.x, n.sprite.position.y + 0.08, n.sprite.position.z, st.color, 4, { spread: [0.3, 1.0], up: [1.0, 2.2], l: [0.35, 0.6], jitter: 0.05 });
        const pop = reducedMotion ? 1 : n.k < 1 ? 1 + 0.45 * Math.sin(n.k * Math.PI) : 1;
        const grow = st.phase === 'out' ? 1 + (1 - fade) * 0.5 : 1;
        n.sprite.scale.setScalar(0.85 * Math.min(1, n.k * 2.5) * pop * grow);
        n.mat.opacity = Math.min(1, n.k * 2) * fade;
      }
      if (st.phase === 'out' && fade <= 0) {
        st.dispose();
        staffs.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- 對外
  const padTop = (idx) => new THREE.Vector3((idx & 7) - 3.5, PAD_TOP, (idx >> 3) - 3.5);

  return {
    /** 落子：光環 + 火花；flips 翻了幾子 */
    place(idx, side, flips = 0) {
      const p = padTop(idx);
      const f = Math.min(12, flips);
      ring(p.x, p.z, colors[side], { r: 1.9 + f * 0.24, dur: 0.5 + f * 0.02 });
      burst(p.x, p.y + 0.04, p.z, colors[side], 18 + f * 4);
    },

    /** 佔角：大光環、一大把火花、兩段五線譜。getPlan() 回傳過門的音符表（StudioAudio.cornerPlan），下一格才問 */
    corner(idx, side, getPlan) {
      const p = padTop(idx);
      ring(p.x, p.z, colors[side], { r: 10, dur: 1.0, strength: 1.3 });
      ring(p.x, p.z, colors[side], { r: 6.5, dur: 0.8, strength: 0.8, delay: 0.14 });
      burst(p.x, p.y + 0.04, p.z, colors[side], 70, { spread: [0.6, 3.2], up: [3.0, 6.2], l: [0.7, 1.3] });
      staffs.push(createStaff(idx, side, typeof getPlan === 'function' ? getPlan : () => null));
    },

    /** 佔角特效大概還要多久結束（秒），給搖頭燈對準的時間用 */
    get busyFor() {
      const t = now();
      return staffs.reduce((a, s) => Math.max(a, (Number.isFinite(s.endAt) ? s.endAt : t + 2.6) - t + 0.3), 0);
    },

    update(dt) {
      updateRings(dt);
      updateStaffs(dt);
      updateSparks(dt);
    },

    /** 新的一局：清掉所有特效 */
    clear() {
      for (const o of rings) { o.mesh.visible = false; o.queued = false; }
      for (const st of staffs) st.dispose();
      staffs.length = 0;
      life.fill(0);
      col.fill(0);
      alive = 0;
      sparkGeo.attributes.color.needsUpdate = true;
    },

    setQuality(level) { lowQuality = level === 'low'; },

    dispose() {
      this.clear();
      scene.remove(sparks);
      for (const o of rings) scene.remove(o.mesh);
      disposables.forEach((d) => d.dispose && d.dispose());
    },
  };
}
