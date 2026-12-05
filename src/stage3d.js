/*
 * 舞台：反光地板、立體 LED 牆、鋁製燈架、搖頭燈與光束、打在角色身上的追蹤燈、空氣中的灰塵。
 *
 * 地板的倒影是把 LED 牆和立繪鏡像複製到地板下方，再蓋一層半透明地板，
 * 比真的再畫一次場景（Reflector）便宜，也不挑顯示卡。
 *
 * LED 牆有 16 條光柱：左半 8 條是千冬的直行 a–h（藍），右半 8 條是テト的橫列 1–8（紅）。
 * 哪一軌在響（那條線由該角色佔多數），那一條就跟著那一軌實際的音符跳（hit）；沒接音樂時跟拍子跳（beat）。
 * 整體音量（setEnergy）讓 LED 牆跟著音樂呼吸。
 * 搖頭燈左 3 顆藍、右 3 顆紅，平常在兩側和舞台後方慢慢掃；遊戲結束時全部轉向勝方。
 */
import * as THREE from 'three';

const FLOOR_Y = -0.75;

// LED 牆（主螢幕在控制器正後方，兩片側翼斜放）
const WALL = { z: -9.4, w: 24, h: 9, y0: -0.1 };
const WING = { w: 8.5, angle: 0.62 };
// 燈架
const TRUSS = { y: 10.6, z: -6.6, half: 19, size: 0.55 };
const HEAD_X = [-13.5, -9, -4.5, 4.5, 9, 13.5];

// ---------------------------------------------------------------- 貼圖

/**
 * 主螢幕下緣的字：平常是兩人的名字，主題曲時換成歌詞（studio/song.js 的 THEME_LYRICS）。
 * 黑底，顏色用 RGB 三個通道分：r = 千冬、g = テト、b = 兩人一起；shader 照通道上色、照 LED 點陣取樣。
 * 放在螢幕下緣、靠中間：下棋的鏡頭只看得到 LED 牆的下半部，兩側又被立繪擋住。
 */
function createWallText() {
  const W = 1024, H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  const font = (px, w = 900) => `${w} ${px}px "Noto Sans TC","Microsoft JhengHei","PingFang TC","Yu Gothic",sans-serif`;
  const CHANNEL = { chifuyu: [1, 0, 0], teto: [0, 1, 0], both: [0, 0, 1] };
  const ink = (side, k = 1) => `rgb(${CHANNEL[side].map((v) => Math.round(v * k * 255)).join(',')})`;
  const SLOT_X = { left: 0.36, right: 0.64, center: 0.5 };

  function names() {
    g.textAlign = 'center';
    for (const [x, side, big, small] of [[0.36, 'chifuyu', '千冬', 'CHIFUYU'], [0.64, 'teto', 'テト', 'TETO']]) {
      g.fillStyle = ink(side);
      g.font = font(52);
      g.fillText(big, x * W, 336);
      g.font = font(17, 800);
      g.save();
      g.letterSpacing = '5px';
      g.fillText(small, x * W, 362);
      g.restore();
    }
    g.fillStyle = ink('both');
    g.font = font(28, 900);
    g.fillText('VS', W / 2, 340);
  }

  /** 一句一句排：還沒唱到的字暗、唱到的字亮（卡拉 OK） */
  function lyrics(items) {
    g.textAlign = 'left';
    for (const it of items) {
      g.font = font(it.slot === 'center' ? 50 : 54);
      const space = g.measureText('あ').width * 0.5;
      const parts = it.syl.map((x) => ({ ...x, w: g.measureText(x.t).width }));
      const total = parts.reduce((s, p) => s + p.w + (p.sp ? space : 0), 0);
      let x = SLOT_X[it.slot] * W - total / 2;
      for (const p of parts) {
        if (p.sp) x += space;
        g.fillStyle = ink(it.side, p.on ? 1 : 0.16);
        g.fillText(p.t, x, 350);
        x += p.w;
      }
    }
  }

  return {
    texture: t,
    /** frame：theme-lyrics.js 的 lyricFrame() 結果；null 顯示名字 */
    draw(frame) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.textBaseline = 'alphabetic';
      if (frame) lyrics(frame.items); else names();
      t.needsUpdate = true;
    },
  };
}

/** 地板罩：中間透一點（看得到倒影）、往外漸漸變成背景色。bg 是舞台背景色（stage-theme.js） */
function floorOverlayTexture(bg) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const col = new THREE.Color(bg);
  const rgb = (k) => [col.r, col.g, col.b].map((v) => Math.min(255, Math.round(v * 255 * k))).join(',');
  const grad = g.createRadialGradient(256, 280, 10, 256, 256, 256);
  grad.addColorStop(0, `rgba(${rgb(2.2)},0.62)`);
  grad.addColorStop(0.3, `rgba(${rgb(1.4)},0.7)`);
  grad.addColorStop(0.62, `rgba(${rgb(1)},0.9)`);
  grad.addColorStop(1, `rgba(${rgb(1)},1)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- 材質

const wallShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uLevels[16];
    uniform float uPeaks[16];
    uniform vec3 uColA;
    uniform vec3 uColB;
    uniform float uBars;      // 1 = 主螢幕（有 16 條光柱），0 = 側翼（只有流動的光）
    uniform float uTint;      // 側翼：0 用 A 色、1 用 B 色
    uniform vec2 uRes;        // LED 點陣數
    uniform float uBright;
    uniform sampler2D uText;  // 主螢幕下緣的名字或歌詞（r 千冬、g テト、b 兩人）
    uniform vec2 uName;       // 千冬、テト名字的亮度（跟著各自的音樂）
    uniform float uTextGain;  // 歌詞比名字亮一點
    varying vec2 vUv;

    void main() {
      vec2 grid = vUv * uRes;
      vec2 cell = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float led = smoothstep(0.5, 0.22, length(f));        // 圓形 LED 顆粒
      vec2 uv = (cell + 0.5) / uRes;                       // 內容對齊點陣

      // 底層：緩慢流動的光波
      float w = 0.5 + 0.5 * sin(uv.x * 7.0 - uTime * 0.5 + sin(uv.y * 4.0 + uTime * 0.35) * 1.6);
      float w2 = 0.5 + 0.5 * sin(uv.y * 9.0 + uTime * 0.8 + uv.x * 3.0);
      vec3 tint = uBars > 0.5 ? mix(uColA, uColB, smoothstep(0.42, 0.58, uv.x)) : mix(uColA, uColB, uTint);
      vec3 col = tint * (0.035 + 0.06 * w * w2) * (0.6 + 0.4 * uv.y);

      if (uBars > 0.5) {
        float right = step(0.5, uv.x);
        // 下緣的字：千冬藍、テト紅，兩人一起的從藍漸層到紅；亮度跟著各自的音樂
        vec3 txt = texture2D(uText, uv).rgb * uTextGain;
        float gBoth = max(uName.x, uName.y);
        vec3 cBoth = mix(uColA, uColB, smoothstep(0.3, 0.7, uv.x));
        col += mix(uColA, vec3(1.0), 0.2 + 0.25 * uName.x) * txt.r * (0.3 + 1.0 * uName.x);
        col += mix(uColB, vec3(1.0), 0.2 + 0.25 * uName.y) * txt.g * (0.3 + 1.0 * uName.y);
        col += mix(cBoth, vec3(1.0), 0.2 + 0.25 * gBoth) * txt.b * (0.3 + 1.0 * gBoth);
        // 光柱在名字上面
        float yy = (uv.y - 0.27) / 0.71;
        float local = right < 0.5 ? (uv.x - 0.03) / 0.45 : (uv.x - 0.52) / 0.45;
        if (local > 0.0 && local < 1.0 && yy > -0.02 && yy < 1.0) {
          float slot = floor(local * 8.0);
          float within = fract(local * 8.0);
          float bar = smoothstep(0.1, 0.18, within) * smoothstep(0.9, 0.82, within);
          int i = int(slot) + (right > 0.5 ? 8 : 0);
          float h = uLevels[i];
          float p = uPeaks[i];
          vec3 c = right > 0.5 ? uColB : uColA;
          float on = step(yy, h) * step(0.0, yy);
          float grad = 0.25 + 0.75 * pow(clamp(yy / max(h, 0.001), 0.0, 1.0), 2.0);
          col += c * bar * on * grad * 1.1;
          // 頂端亮線與掉落的峰值
          col += mix(c, vec3(1.0), 0.45) * bar * (1.0 - smoothstep(0.0, 0.03, abs(yy - h))) * step(0.02, h) * 0.6;
          col += mix(c, vec3(1.0), 0.3) * bar * (1.0 - smoothstep(0.0, 0.012, abs(yy - p))) * step(h + 0.03, p) * 0.9;
        }
      }

      // 箱體接縫
      vec2 cab = abs(fract(vUv * vec2(uRes.x / 16.0, uRes.y / 16.0)) - 0.5);
      float seam = smoothstep(0.485, 0.5, max(cab.x, cab.y));
      vec3 base = vec3(0.016, 0.018, 0.028);
      vec3 outc = (base + col * uBright) * led;
      outc *= 1.0 - seam * 0.85;
      gl_FragColor = vec4(outc, 1.0);
    }`,
};

const beamShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    varying vec3 vW;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      vV = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    varying vec3 vW;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z);
    }
    void main() {
      // pow 的底數不能是負的（GLSL 沒定義，有些顯示卡會算出 NaN）：錐底那圈 vUv.y 是 0，內插誤差可能變成 -0.0000001
      float facing = abs(dot(normalize(vN + 1e-6), normalize(vV + 1e-6)));
      float edge = pow(clamp(facing, 0.0, 1.0), 2.2);                    // 中心濃、邊緣淡
      float along = mix(0.05, 1.0, pow(clamp(vUv.y, 0.0, 1.0), 1.6));    // 靠燈頭亮，往下淡
      float haze = 0.65 + 0.35 * noise(vW * 1.3 + vec3(0.0, uTime * 0.25, uTime * 0.1)); // 煙霧裡的灰塵
      gl_FragColor = vec4(uColor * edge * along * haze * uOpacity, 1.0);
    }`,
};

// ---------------------------------------------------------------- 主體

/**
 * @param {THREE.Scene} scene
 * @param {object} o
 * @param {{x:number, z:number}} o.center           控制器中心
 * @param {{chifuyu: THREE.Color, teto: THREE.Color}} o.colors
 * @param {(side: string, k: number) => boolean} o.isPlaying
 * @param {(side: string) => THREE.Vector3} o.characterPos  角色站的位置（結束時光束要打過去）
 * @param {THREE.Texture} o.glowMap
 * @param {boolean} o.reducedMotion
 * @param {object} o.theme  舞台配色（stage-theme.js）
 */
export function createStage(scene, { center, colors, isPlaying, characterPos, glowMap, reducedMotion, theme }) {
  const cx = center.x;
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // ---------------------------------------------------------------- 地板：倒影 + 半透明漸層罩
  // 倒影群組：以地板為鏡面上下翻轉，放進來的東西就是它的倒影
  const mirrorGroup = new THREE.Group();
  mirrorGroup.scale.y = -1;
  mirrorGroup.position.y = 2 * FLOOR_Y;
  scene.add(mirrorGroup);

  const overlay = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(110, 110)),
    keep(new THREE.MeshBasicMaterial({ map: keep(floorOverlayTexture(theme.bg)), transparent: true, depthWrite: false, toneMapped: false })),
  );
  overlay.rotation.x = -Math.PI / 2;
  overlay.position.set(cx, FLOOR_Y, -2);
  overlay.renderOrder = -1;
  scene.add(overlay);

  // ---------------------------------------------------------------- 共用材質
  const metal = keep(new THREE.MeshStandardMaterial({ color: '#a7afc2', metalness: 0.9, roughness: 0.32 }));
  const blackBox = keep(new THREE.MeshStandardMaterial({ color: '#0d0e14', metalness: 0.4, roughness: 0.6 }));

  // ---------------------------------------------------------------- LED 牆
  const levels = new Array(16).fill(0.03);
  const peaks = new Array(16).fill(0);
  const energy = new Array(16).fill(0);
  const wallText = createWallText();
  wallText.draw(null);
  const textTex = keep(wallText.texture);
  const nameGlow = new THREE.Vector2(0, 0);
  const textGain = { value: 1 };
  let lyricKey = null; // 目前牆上的歌詞（null = 名字）

  function wallMaterial({ bars, tint, res }) {
    return keep(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLevels: { value: levels },
        uPeaks: { value: peaks },
        uColA: { value: colors.chifuyu.clone() },
        uColB: { value: colors.teto.clone() },
        uBars: { value: bars ? 1 : 0 },
        uTint: { value: tint },
        uRes: { value: new THREE.Vector2(res[0], res[1]) },
        uBright: { value: 1 },
        uText: { value: textTex },
        uName: { value: nameGlow },
        uTextGain: textGain,
      },
      vertexShader: wallShader.vertexShader,
      fragmentShader: wallShader.fragmentShader,
    }));
  }

  const wallGroup = new THREE.Group();
  scene.add(wallGroup);

  function buildScreen(w, h, mat) {
    const g = new THREE.Group();
    const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat);
    screen.position.y = h / 2;
    g.add(screen);
    // 外框與背板
    const t = 0.22;
    const frameGeo = [
      [w + t * 2, t, 0.4, 0, h + t / 2],
      [w + t * 2, t, 0.4, 0, -t / 2],
      [t, h, 0.4, -w / 2 - t / 2, h / 2],
      [t, h, 0.4, w / 2 + t / 2, h / 2],
    ];
    for (const [fw, fh, fd, fx, fy] of frameGeo) {
      const m = new THREE.Mesh(keep(new THREE.BoxGeometry(fw, fh, fd)), blackBox);
      m.position.set(fx, fy, -0.12);
      g.add(m);
    }
    const back = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, 0.25)), blackBox);
    back.position.set(0, h / 2, -0.2);
    g.add(back);
    return { group: g, screen };
  }

  const mainMat = wallMaterial({ bars: true, tint: 0, res: [324, 122] });
  const main = buildScreen(WALL.w, WALL.h, mainMat);
  main.group.position.set(cx, WALL.y0, WALL.z);
  wallGroup.add(main.group);

  const wingMats = [];
  for (const dir of [-1, 1]) {
    const mat = wallMaterial({ bars: false, tint: dir < 0 ? 0 : 1, res: [114, 122] });
    wingMats.push(mat);
    const wing = buildScreen(WING.w, WALL.h, mat);
    const hx = (WALL.w / 2 + 0.35) + (WING.w / 2) * Math.cos(WING.angle);
    wing.group.position.set(cx + dir * hx, WALL.y0, WALL.z + (WING.w / 2) * Math.sin(WING.angle));
    wing.group.rotation.y = -dir * WING.angle;
    wallGroup.add(wing.group);
  }

  mirrorGroup.add(wallGroup.clone()); // LED 牆的倒影（共用材質，內容同步）

  // 牆下的台座，前緣一條 LED 燈條
  const riserW = WALL.w + 2 * WING.w * Math.cos(WING.angle) + 1.5;
  const riser = new THREE.Mesh(keep(new THREE.BoxGeometry(riserW, 0.65, 3.4)), blackBox);
  riser.position.set(cx, FLOOR_Y + 0.325, WALL.z + 1.1);
  riser.receiveShadow = true;
  scene.add(riser);
  const stripMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const strip = new THREE.Mesh(keep(new THREE.BoxGeometry(riserW - 0.4, 0.06, 0.04)), stripMat);
  strip.position.set(cx, FLOOR_Y + 0.5, WALL.z + 2.82);
  scene.add(strip);

  // ---------------------------------------------------------------- 燈架（鋁製桁架）
  const chordGeo = keep(new THREE.CylinderGeometry(0.055, 0.055, 1, 8));
  const braceGeo = keep(new THREE.CylinderGeometry(0.03, 0.03, 1, 6));

  /** 沿著 a→b 建一段方形桁架，回傳 Group。 */
  function truss(a, b, size, step = 0.6) {
    const g = new THREE.Group();
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    dir.normalize();
    // 斷面的兩個方向
    const helper = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, helper).normalize().multiplyScalar(size / 2);
    const v = new THREE.Vector3().crossVectors(dir, u).normalize().multiplyScalar(size / 2);
    const corners = [
      u.clone().add(v), u.clone().sub(v), u.clone().negate().sub(v), u.clone().negate().add(v),
    ];
    const Y = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const mid = new THREE.Vector3();
    function rod(p0, p1) {
      const d = new THREE.Vector3().subVectors(p1, p0);
      const l = d.length();
      q.setFromUnitVectors(Y, d.normalize());
      mid.addVectors(p0, p1).multiplyScalar(0.5);
      s.set(1, l, 1);
      return m.compose(mid, q, s).clone();
    }
    const chords = new THREE.InstancedMesh(chordGeo, metal, 4);
    corners.forEach((c, i) => chords.setMatrixAt(i, rod(a.clone().add(c), b.clone().add(c))));
    g.add(chords);
    const segs = Math.max(1, Math.round(len / step));
    const braces = new THREE.InstancedMesh(braceGeo, metal, segs * 4);
    let n = 0;
    for (let k = 0; k < segs; k++) {
      const p0 = a.clone().addScaledVector(dir, (k / segs) * len);
      const p1 = a.clone().addScaledVector(dir, ((k + 1) / segs) * len);
      for (let f = 0; f < 4; f++) {
        const c0 = corners[f], c1 = corners[(f + 1) % 4];
        const zig = k % 2 === 0;
        braces.setMatrixAt(n++, rod(p0.clone().add(zig ? c0 : c1), p1.clone().add(zig ? c1 : c0)));
      }
    }
    g.add(braces);
    return g;
  }

  const L = cx - TRUSS.half, R = cx + TRUSS.half;
  scene.add(truss(new THREE.Vector3(L, TRUSS.y, TRUSS.z), new THREE.Vector3(R, TRUSS.y, TRUSS.z), TRUSS.size));
  scene.add(truss(new THREE.Vector3(L, FLOOR_Y, TRUSS.z), new THREE.Vector3(L, TRUSS.y + TRUSS.size / 2, TRUSS.z), TRUSS.size));
  scene.add(truss(new THREE.Vector3(R, FLOOR_Y, TRUSS.z), new THREE.Vector3(R, TRUSS.y + TRUSS.size / 2, TRUSS.z), TRUSS.size));
  for (const x of [L, R]) {
    const foot = new THREE.Mesh(keep(new THREE.BoxGeometry(1.4, 0.12, 1.4)), metal);
    foot.position.set(x, FLOOR_Y + 0.06, TRUSS.z);
    scene.add(foot);
  }

  // ---------------------------------------------------------------- 搖頭燈 + 光束
  const beamGeo = keep(new THREE.ConeGeometry(1, 1, 40, 1, true));
  beamGeo.translate(0, -0.5, 0);
  beamGeo.rotateX(-Math.PI / 2); // 錐尖在原點，往 +z 延伸 1
  const headBodyGeo = keep(new THREE.CylinderGeometry(0.24, 0.3, 0.62, 24));
  headBodyGeo.rotateX(Math.PI / 2);
  const lensGeo = keep(new THREE.CircleGeometry(0.21, 24));
  const baseGeo = keep(new THREE.BoxGeometry(0.75, 0.24, 0.55));
  const armGeo = keep(new THREE.BoxGeometry(0.08, 0.62, 0.16));
  const spotGeo = keep(new THREE.PlaneGeometry(1, 1));

  const heads = HEAD_X.map((dx, i) => {
    const side = i < 3 ? 'chifuyu' : 'teto';
    const root = new THREE.Group();
    root.position.set(cx + dx, TRUSS.y - TRUSS.size / 2 - 0.12, TRUSS.z);
    const base = new THREE.Mesh(baseGeo, blackBox);
    root.add(base);
    const yoke = new THREE.Group();
    yoke.position.y = -0.14;
    for (const ax of [-0.33, 0.33]) {
      const arm = new THREE.Mesh(armGeo, blackBox);
      arm.position.set(ax, -0.3, 0);
      yoke.add(arm);
    }
    const head = new THREE.Group();
    head.position.y = -0.5;
    const body = new THREE.Mesh(headBodyGeo, blackBox);
    head.add(body);
    const lensMat = keep(new THREE.MeshBasicMaterial({ color: colors[side].clone() }));
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.z = 0.32;
    head.add(lens);
    const beamMat = keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: colors[side].clone() }, uOpacity: { value: 0.2 }, uTime: { value: 0 } },
      vertexShader: beamShader.vertexShader,
      fragmentShader: beamShader.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.z = 0.32;
    beam.renderOrder = 3;
    head.add(beam);

    yoke.add(head);
    root.add(yoke);
    scene.add(root);

    const spotMat = keep(new THREE.MeshBasicMaterial({
      map: glowMap, color: colors[side].clone(), transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    const spot = new THREE.Mesh(spotGeo, spotMat);
    spot.rotation.x = -Math.PI / 2;
    spot.renderOrder = 1;
    scene.add(spot);

    return {
      side, root, yoke, head, lensMat, beam, beamMat, spot, spotMat,
      phase: i * 1.37, target: new THREE.Vector3(cx + dx * 0.7, FLOOR_Y, -3), beat: 0,
      color: colors[side].clone(),
    };
  });

  // 每顆燈平常掃的區域：外側兩顆掃兩側地板（角色那一帶），其餘掃控制器後方
  function patrol(h, i, t) {
    const sgn = h.side === 'chifuyu' ? -1 : 1;
    const outer = i === 0 || i === 5, mid = i === 1 || i === 4;
    if (outer) return [cx + sgn * (11 + 2.5 * Math.sin(t * 0.37 + h.phase)), -1 + 4 * Math.sin(t * 0.23 + h.phase)];
    if (mid) return [cx + sgn * (7.5 + 2 * Math.sin(t * 0.41 + h.phase)), -5 + 2.5 * Math.sin(t * 0.29 + h.phase)];
    return [cx + sgn * (3.5 + 2.5 * Math.sin(t * 0.33 + h.phase)), -7.6 + 0.8 * Math.sin(t * 0.47 + h.phase)];
  }

  // ---------------------------------------------------------------- 追蹤燈：從燈架往下打在角色身上（theme.follow）
  // 角色在 stage 之後才建立，所以位置在 update 裡才問 characterPos
  const follows = !theme.follow ? [] : ['chifuyu', 'teto'].map((side) => {
    const col = new THREE.Color(theme.follow.color);
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: col.clone() }, uOpacity: { value: 0 }, uTime: { value: 0 } },
      vertexShader: beamShader.vertexShader,
      fragmentShader: beamShader.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const beam = new THREE.Mesh(beamGeo, mat);
    beam.renderOrder = 3;
    const floorMat = keep(new THREE.MeshBasicMaterial({
      map: glowMap, color: col.clone(), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    const floor = new THREE.Mesh(spotGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = 1;
    const fixture = new THREE.Mesh(headBodyGeo, blackBox);
    const lens = new THREE.Mesh(lensGeo, keep(new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8) })));
    lens.position.z = 0.32;
    fixture.add(lens);
    scene.add(beam, floor, fixture);
    return { side, beam, mat, floorMat, floor, fixture, level: 0 };
  });

  // ---------------------------------------------------------------- 空氣中的灰塵
  const DUST = 420;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = cx + (Math.random() - 0.5) * 40;
    dustPos[i * 3 + 1] = FLOOR_Y + Math.random() * 11;
    dustPos[i * 3 + 2] = -12 + Math.random() * 14;
    dustSeed[i] = Math.random() * 10;
  }
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, keep(new THREE.PointsMaterial({
    size: 0.09, map: glowMap, color: '#aeb8ff', transparent: true, opacity: 0.35,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  })));
  scene.add(dust);

  // ---------------------------------------------------------------- 動畫
  const tmpV = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const WHITE = new THREE.Color(1, 1, 1);
  let ending; // undefined = 遊戲中；'chifuyu' | 'teto' | null(平手) = 結束

  function update(dt, clock, { activeSide, idle }) {
    // LED 光柱
    for (let i = 0; i < 16; i++) {
      const side = i < 8 ? 'chifuyu' : 'teto';
      const playing = isPlaying(side, i & 7);
      let goal;
      if (ending !== undefined && ending === side) goal = 0.55 + 0.4 * energy[i];
      else if (playing) goal = reducedMotion ? 0.6 : 0.22 + 0.62 * energy[i];
      else if (idle && !reducedMotion) goal = 0.08 + 0.16 * (0.5 + 0.5 * Math.sin(clock * 1.7 + i * 0.7));
      else goal = 0.03;
      levels[i] += (goal - levels[i]) * (1 - Math.exp(-dt * 12));
      energy[i] *= Math.exp(-dt * 2.4);
      peaks[i] = Math.max(levels[i], peaks[i] - dt * 0.35);
    }
    // 名字亮度：該角色開著的軌裡最跳的那一條；結局時勝方全亮
    for (const [j, side] of [[0, 'chifuyu'], [1, 'teto']]) {
      let e = 0;
      for (let k = 0; k < 8; k++) if (isPlaying(side, k)) e = Math.max(e, 0.35 + 0.65 * energy[j * 8 + k]);
      if (ending !== undefined) e = ending === side ? 1 : ending === null ? 0.6 : 0.12;
      else if (idle) e = 0.45 + 0.15 * Math.sin(clock * 1.3 + j * 3.1);
      const cur = j ? nameGlow.y : nameGlow.x;
      const next = cur + (e - cur) * (1 - Math.exp(-dt * (e > cur ? 18 : 5)));
      if (j) nameGlow.y = next; else nameGlow.x = next;
    }
    mainMat.uniforms.uTime.value = clock;
    for (const m of wingMats) m.uniforms.uTime.value = clock;

    // 台座燈條：輪到誰就是誰的顏色
    tmpC.setRGB(0.16, 0.16, 0.22);
    if (ending) tmpC.copy(colors[ending]).multiplyScalar(0.8);
    else if (activeSide) tmpC.copy(colors[activeSide]).multiplyScalar(0.55);
    stripMat.color.lerp(tmpC, 1 - Math.exp(-dt * 4));

    // 搖頭燈
    heads.forEach((h, i) => {
      let tx, tz;
      if (ending) {
        // 結束：全部轉向勝方，繞著他畫小圈
        const p = characterPos(ending);
        const a = clock * 1.6 + h.phase;
        tx = p.x + Math.cos(a) * 1.2;
        tz = p.z + Math.sin(a) * 0.9;
      } else {
        [tx, tz] = patrol(h, i, reducedMotion ? 0 : clock);
      }
      h.target.set(tx, FLOOR_Y, tz);
      h.root.getWorldPosition(tmpV);
      h.yoke.rotation.y = Math.atan2(tx - tmpV.x, tz - tmpV.z);
      h.head.lookAt(h.target);
      h.head.getWorldPosition(tmpV);
      const len = tmpV.distanceTo(h.target);
      const r = 0.18 + len * 0.085;
      h.beam.scale.set(r, r, len);

      // 顏色：結束時換成勝方的顏色
      const goalColor = ending ? colors[ending] : colors[h.side];
      h.color.lerp(goalColor, 1 - Math.exp(-dt * 3));
      h.beamMat.uniforms.uColor.value.copy(h.color);
      h.spotMat.color.copy(h.color);
      tmpC.copy(h.color).lerp(WHITE, 0.35 + h.beat * 0.3).multiplyScalar(1.6 + h.beat);
      h.lensMat.color.copy(tmpC);

      const on = ending ? 1.25 : h.side === activeSide ? 1.15 : 0.85;
      h.beamMat.uniforms.uOpacity.value = (0.21 + h.beat * 0.1) * on * theme.beam;
      h.beamMat.uniforms.uTime.value = clock;
      h.spot.position.set(tx, FLOOR_Y + 0.012, tz);
      h.spot.scale.setScalar(r * 2.6);
      h.spotMat.opacity = (0.22 + h.beat * 0.12) * on * theme.beam;
      h.beat *= Math.exp(-dt * 6);
    });

    // 追蹤燈：輪到誰誰亮；結束時勝方最亮、敗方暗下來
    for (const f of follows) {
      const p = characterPos(f.side);
      const out = Math.sign(p.x - cx);
      const origin = tmpV.set(p.x + out * 1.2, TRUSS.y - TRUSS.size / 2 - 0.35, TRUSS.z);
      const target = new THREE.Vector3(p.x, p.y, p.z + 0.3);
      f.fixture.position.copy(origin);
      f.fixture.lookAt(target);
      const len = origin.distanceTo(target);
      f.beam.position.copy(origin).addScaledVector(target.clone().sub(origin).normalize(), 0.32);
      f.beam.lookAt(target);
      f.beam.scale.set(1.6, 1.6, len - 0.32);
      f.floor.position.set(p.x, p.y + 0.014, p.z + 0.3);
      f.floor.scale.setScalar(3.0);
      const goal = ending !== undefined ? (ending === f.side ? 1.3 : ending === null ? 0.8 : 0.3)
        : f.side === activeSide ? 1 : 0.72;
      f.level += (goal - f.level) * (1 - Math.exp(-dt * 3));
      f.mat.uniforms.uOpacity.value = theme.follow.beam * f.level;
      f.mat.uniforms.uTime.value = clock;
      f.floorMat.opacity = theme.follow.floor * f.level;
    }

    // 灰塵慢慢往上飄
    if (dust.visible && !reducedMotion) {
      for (let i = 0; i < DUST; i++) {
        const j = i * 3;
        dustPos[j + 1] += dt * (0.08 + (dustSeed[i] % 1) * 0.12);
        dustPos[j] += Math.sin(clock * 0.3 + dustSeed[i]) * dt * 0.05;
        if (dustPos[j + 1] > FLOOR_Y + 11) dustPos[j + 1] = FLOOR_Y;
      }
      dustGeo.attributes.position.needsUpdate = true;
    }
  }

  function beat({ columns = true, heads: lights = true } = {}) {
    if (reducedMotion) return;
    for (let i = 0; i < 16; i++) {
      const side = i < 8 ? 'chifuyu' : 'teto';
      // 結局時勝方的光柱照拍子跳（主循環已經停了，沒有音符可跟）
      if ((columns && isPlaying(side, i & 7)) || ending === side) energy[i] = 0.55 + Math.random() * 0.45;
    }
    if (lights || ending) for (const h of heads) h.beat = 1;
  }

  /** 某一軌出了一個音：那一條光柱跳起來。 */
  function hit(side, k) {
    if (reducedMotion) return;
    const i = side === 'chifuyu' ? k : 8 + k;
    energy[i] = Math.max(energy[i], 0.7 + Math.random() * 0.3);
  }

  /** 鼓點：搖頭燈閃一下。 */
  function pulse() {
    if (reducedMotion) return;
    for (const h of heads) h.beat = 1;
  }

  /** 整體音量（0–1，頻譜平均）與低頻量：LED 牆亮度跟著呼吸。 */
  function setEnergy(level, low) {
    const b = reducedMotion ? 1 : 0.8 + Math.min(0.6, level * 1.4 + low * 0.25);
    mainMat.uniforms.uBright.value = b;
    for (const m of wingMats) m.uniforms.uBright.value = 0.7 + (b - 0.8) * 0.8;
  }

  return {
    update,
    beat,
    hit,
    pulse,
    setEnergy,
    /** 遊戲結束：winner 為 'chifuyu' | 'teto' | null（平手）；傳 undefined 回到遊戲中。 */
    setEnding(winner) { ending = winner; },
    /** 主題曲歌詞：frame 是 theme-lyrics.js 的 lyricFrame()；null 換回名字。內容沒變就不重畫。 */
    setLyrics(frame) {
      const key = frame ? frame.key : null;
      if (key === lyricKey) return;
      lyricKey = key;
      wallText.draw(frame);
      textGain.value = frame ? 1.35 : 1;
    },
    /** 倒影群組：立繪等物件放進來就會出現在地板倒影裡 */
    mirrorGroup,
    setSize() {},
    setQuality(level) {
      const high = level !== 'low';
      mirrorGroup.visible = high;
      dust.visible = high;
    },
    debug: { mirrorGroup, dust },
    /** 遠景鏡頭要框住的點 */
    widePoints: [
      new THREE.Vector3(cx - WALL.w / 2 - 2, WALL.y0 + WALL.h, WALL.z),
      new THREE.Vector3(cx + WALL.w / 2 + 2, WALL.y0 + WALL.h, WALL.z),
      new THREE.Vector3(cx - WALL.w / 2 - 2, FLOOR_Y, WALL.z + 3),
      new THREE.Vector3(cx + WALL.w / 2 + 2, FLOOR_Y, WALL.z + 3),
    ],
    dispose() {
      disposables.forEach((d) => d.dispose && d.dispose());
    },
  };
}
