/*
 * 舞台：反光地板、立體 LED 牆、鋁製燈架、搖頭燈與光束、打在角色身上的追蹤燈、空氣中的灰塵。
 *
 * 地板的倒影是把 LED 牆和立繪鏡像複製到地板下方，再蓋一層半透明地板，
 * 比真的再畫一次場景（Reflector）便宜，也不挑顯示卡。
 *
 * LED 牆有 16 條光柱：左半 8 條是千冬的直行 a–h（藍），右半 8 條是テト的橫列 1–8（紅）。
 * 哪一軌在響（那條線由該角色佔多數），那一條就跟著那一軌實際的音符跳（hit）；沒接音樂時跟拍子跳（beat）。
 * 整體音量（setEnergy）讓 LED 牆跟著音樂呼吸，兩翼另顯示混音後的即時頻譜。
 * 搖頭燈左 3 顆藍、右 3 顆紅，平常在兩側和舞台後方慢慢掃；遊戲結束時全部轉向勝方。
 * 佔角時（focus）搖頭燈全部甩向那一格、換成佔角方的顏色，LED 牆打出 CORNER（flashWall）。
 * 主題曲彩蛋期間（setTheme）台座上的四台雷射照段落打出扇形光束，副歌全開；搖頭燈也跟著變亮、掃快一點（themeLevel）。
 * 下棋的鏡頭拍不到燈架，所以 LED 牆前的台座上另外有一排落地搖頭燈（floorHeads），光束往上打，平常淡、主題曲全開。
 * 貼地的薄霧在 haze3d.js（board3d 建立），用這裡的 spots（燈打在地上的位置）照亮。
 */
import * as THREE from 'three';

const FLOOR_Y = -0.75;

// LED 牆（主螢幕在控制器正後方，兩片側翼斜放）
const WALL = { z: -9.4, w: 24, h: 9, y0: -0.1 };
const WING = { w: 8.5, angle: 0.62 };
const BANDS = 24; // 兩翼各 24 格，低頻靠舞台中央
// 燈架
// y：2026-12-06 從 10.6 降到 9.9，16:9 的遠景要框住整條燈架，太高的話鏡頭得退很遠、角色變小
const TRUSS = { y: 9.9, z: -6.6, half: 19, size: 0.55 };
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
        g.fillStyle = ink(it.side, p.on ? 1 : 0.26);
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
    /** 大字橫幅（佔角時的 CORNER）：side 的顏色，k 亮度 */
    banner(text, side, k = 1) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.textBaseline = 'alphabetic';
      g.textAlign = 'center';
      g.fillStyle = ink(side, k);
      g.font = font(84, 900);
      g.save();
      g.letterSpacing = '14px';
      g.fillText(text, W / 2 + 7, 356);
      g.restore();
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
    uniform float uBars;      // 1 = 主螢幕（16 軌），0 = 側翼（總混音頻譜）
    uniform float uSpectrum[${BANDS}];
    uniform float uChorus;
    uniform float uTint;      // 側翼：0 用 A 色、1 用 B 色
    uniform vec2 uRes;        // LED 點陣數
    uniform float uBright;
    uniform sampler2D uText;  // 主螢幕下緣的名字或歌詞（r 千冬、g テト、b 兩人）
    uniform vec2 uName;       // 千冬、テト名字的亮度（跟著各自的音樂）
    uniform float uTextGain;  // 歌詞比名字亮一點
    uniform float uLyrics;    // 唱歌時把字後面的光柱壓暗
    uniform float uTextWhite; // 字混多少白色（CORNER 橫幅要飽和一點，不要被洗白）
    uniform float uBarBot;    // 光柱從牆的哪裡長到哪裡（uv.y）：跟著鏡頭看得到的範圍變（見 update）
    uniform float uBarTop;
    varying vec2 vUv;

    void main() {
      vec2 grid = vUv * uRes;
      vec2 cell = floor(grid);
      vec2 f = fract(grid) - 0.5;
      // 小於兩三個像素的燈點往平均覆蓋率過渡，避免鏡頭移動時產生摩爾紋。
      vec2 footprint = fwidth(grid);
      float led = mix(1.0 - smoothstep(0.22, 0.5, length(f)), 0.42,
                      smoothstep(0.25, 0.68, max(footprint.x, footprint.y)));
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
        col += mix(uColA, vec3(1.0), (0.2 + 0.25 * uName.x) * uTextWhite) * txt.r * (0.3 + 1.0 * uName.x);
        col += mix(uColB, vec3(1.0), (0.2 + 0.25 * uName.y) * uTextWhite) * txt.g * (0.3 + 1.0 * uName.y);
        col += mix(cBoth, vec3(1.0), (0.2 + 0.25 * gBoth) * uTextWhite) * txt.b * (0.3 + 1.0 * gBoth);
        // 光柱：遠景在名字上面；對局的俯角只看得到牆的下面一段，光柱就往下塞進那一段、疊在名字後面
        float span = uBarTop - uBarBot;
        float yy = (uv.y - uBarBot) / span;
        float local = right < 0.5 ? (uv.x - 0.03) / 0.45 : (uv.x - 0.52) / 0.45;
        if (local > 0.0 && local < 1.0 && yy > -0.02 && yy < 1.0) {
          float slot = floor(local * 8.0);
          float within = fract(local * 8.0);
          float bar = smoothstep(0.1, 0.18, within) * (1.0 - smoothstep(0.82, 0.9, within));
          int i = int(slot) + (right > 0.5 ? 8 : 0);
          float h = uLevels[i];
          float p = uPeaks[i];
          vec3 c = right > 0.5 ? uColB : uColA;
          float on = step(yy, h) * step(0.0, yy);
          float grad = 0.25 + 0.75 * pow(clamp(yy / max(h, 0.001), 0.0, 1.0), 2.0);
          // 字的周圍把光柱壓暗，疊在一起時字才讀得出來（像字外面描一圈黑邊）
          float knock = 1.0;
          if (uv.y < 0.3) {
            vec2 px = 1.8 / uRes;
            float halo = 0.0;
            for (int k = 0; k < 8; k++) {
              float a = float(k) * 0.7853982;
              vec3 s = texture2D(uText, uv + vec2(cos(a), sin(a)) * px).rgb;
              halo = max(halo, max(s.r, max(s.g, s.b)));
            }
            vec3 s0 = texture2D(uText, uv).rgb;
            halo = max(halo, max(s0.r, max(s0.g, s0.b)));
            knock = 1.0 - 0.9 * smoothstep(0.02, 0.12, halo);
            float line = (1.0 - smoothstep(0.06, 0.14, abs(uv.y - 0.14)))
                       * (1.0 - smoothstep(0.24, 0.32, abs(uv.x - 0.5)));
            knock *= 1.0 - 0.8 * uLyrics * line;
          }
          // 以三排燈點為一段。休止軌只留暗色底線，避免一排白點壓著小字。
          float lit = bar * knock * (0.14 + 0.86 * smoothstep(0.03, 0.13, max(h, p)));
          float segment = mix(0.42, 1.0, step(0.5, mod(cell.y, 3.0)));
          col += c * lit * on * grad * segment * (0.75 + 0.20 * uChorus);
          // 頂端亮線與掉落的峰值（粗細用牆的高度算，光柱範圍變矮也一樣粗）
          col += mix(c, vec3(1.0), 0.24) * lit * (1.0 - smoothstep(0.0, 0.015, abs(yy - h) * span)) * step(0.02, h) * 0.48;
          col += mix(c, vec3(1.0), 0.18) * lit * (1.0 - smoothstep(0.0, 0.009, abs(yy - p) * span)) * step(h + 0.03, p) * 0.55;
        }
      } else {
        // 兩翼以低頻端相對，沿微彎的基線向外展開。亮點下面拖一小段暗尾。
        float x = mix(1.0 - uv.x, uv.x, uTint);
        float band = x * ${BANDS}.0;
        float amp = uSpectrum[int(floor(band))];
        float baseY = 0.07 + 0.12 * x * x;
        float height = amp * (0.12 + 0.28 * uBarTop + 0.13 * uChorus);
        float y = uv.y - baseY;
        float stripe = 1.0 - smoothstep(0.28, 0.47, abs(fract(band) - 0.5));
        float tail = 1.0 - smoothstep(0.0, 0.12 + 0.14 * uChorus, height - y);
        float cap = 1.0 - smoothstep(0.003, 0.013, abs(y - height));
        float mask = stripe * smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.84, 1.0, x));
        col += tint * mask * (0.065 + 0.26 * amp + 0.14 * uChorus)
             * (cap + 0.46 * tail * step(0.0, y) * step(y, height));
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
    uniform float uFloor;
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
      // 煙霧：大塊的雲（慢慢翻）＋細的灰塵；光束裡順著方向的一絲一絲條紋
      float n = noise(vW * 0.8 + vec3(0.0, uTime * 0.22, uTime * 0.08));
      float haze = 0.42 + 0.5 * n + 0.22 * noise(vW * 2.7 - vec3(uTime * 0.12, 0.0, 0.0));
      float streak = 0.78 + 0.22 * sin(vUv.x * 43.98 + n * 5.0);          // 7 條（2π × 7），繞一圈接得起來
      // 打進地上那層薄霧（haze3d.js）的那一段比較亮
      float ground = 1.0 + 0.9 * exp(-max(vW.y - uFloor, 0.0) * 0.9);
      gl_FragColor = vec4(uColor * edge * along * haze * streak * ground * uOpacity, 1.0);
    }`,
};

/** 雷射：細長圓柱，正對鏡頭的中心最亮，靠發射器亮、往遠處淡，煙霧裡一段一段閃 */
const laserShader = {
  vertexShader: beamShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    varying vec3 vW;
    void main() {
      float facing = abs(dot(normalize(vN + 1e-6), normalize(vV + 1e-6)));
      float core = pow(clamp(facing, 0.0, 1.0), 1.4);
      float y = clamp(vUv.y, 0.0, 1.0);
      float along = 0.18 + 0.82 * exp(-y * 2.4);
      float tip = 1.0 - smoothstep(0.75, 1.0, y);
      float haze = 0.72 + 0.28 * sin(vW.y * 2.3 - uTime * 5.0 + vW.x * 0.7);
      vec3 c = mix(uColor, vec3(1.0), 0.4 * core * core) * core * along * tip * haze * uOpacity;
      gl_FragColor = vec4(c, 1.0);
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
  const spectrum = new Float32Array(BANDS);
  const chorus = { value: 0 };
  const wallText = createWallText();
  wallText.draw(null);
  const textTex = keep(wallText.texture);
  const nameGlow = new THREE.Vector2(0, 0);
  const textGain = { value: 1 };
  const textWhite = { value: 1 };
  const barBot = { value: 0.27 };
  const barTop = { value: 0.98 };
  // 牆上的字：歌詞（主題曲）優先，其次是佔角的 CORNER 橫幅，平常是名字。wallKey 沒變就不重畫
  let wallLyrics = null;
  let wallFlash = null; // { side, start, until }
  let wallKey = null;
  let lastClock = 0;

  // 重用棋盤讀取的 FFT，每個八度三格。取各頻帶的均方根，音符起音快、退得慢。
  // 停播或沒有分析器時自然回到基線，不拿上次的數值繼續播。
  function updateSpectrum(dt, bins, binHz) {
    if (reducedMotion) return;
    const count = bins && binHz > 0 ? bins.length : 0;
    let start = count ? Math.max(1, Math.floor(46 / binHz)) : 0;
    const attack = 1 - Math.exp(-dt * 18);
    const release = 1 - Math.exp(-dt * 4);
    for (let i = 0; i < BANDS; i++) {
      const edge = count ? Math.round(46 * 2 ** ((i + 1) / 3) / binHz) : 0;
      const end = Math.min(count, Math.max(start + 1, edge));
      let sum = 0;
      for (let j = start; j < end; j++) sum += bins[j] * bins[j];
      const amp = end > start ? Math.sqrt(sum / (end - start)) / 255 : 0;
      spectrum[i] += (amp - spectrum[i]) * (amp > spectrum[i] ? attack : release);
      start = end;
    }
  }

  function wallMaterial({ bars, tint, res }) {
    return keep(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLevels: { value: levels },
        uPeaks: { value: peaks },
        uSpectrum: { value: spectrum },
        uChorus: chorus,
        uColA: { value: colors.chifuyu.clone() },
        uColB: { value: colors.teto.clone() },
        uBars: { value: bars ? 1 : 0 },
        uTint: { value: tint },
        uRes: { value: new THREE.Vector2(res[0], res[1]) },
        uBright: { value: 1 },
        uText: { value: textTex },
        uName: { value: nameGlow },
        uTextGain: textGain,
        uLyrics: { value: 0 },
        uTextWhite: textWhite,
        uBarBot: barBot,
        uBarTop: barTop,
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
      uniforms: { uColor: { value: colors[side].clone() }, uOpacity: { value: 0.2 }, uTime: { value: 0 }, uFloor: { value: FLOOR_Y } },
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
      side, root, yoke, head, lensMat, beam, beamMat, spot, spotMat, origin: new THREE.Vector3(),
      phase: i * 1.37, target: new THREE.Vector3(cx + dx * 0.7, FLOOR_Y, -3), beat: 0,
      aim: null, // 實際對準的點：往目標平滑轉過去（佔角時要從巡邏位置甩到棋盤角落）
      color: colors[side].clone(),
    };
  });
  let focus = null; // 佔角：全部搖頭燈打向那一格 { x, y, z, side, start }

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
      uniforms: { uColor: { value: col.clone() }, uOpacity: { value: 0 }, uTime: { value: 0 }, uFloor: { value: FLOOR_Y } },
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
      map: glowMap, color: col.clone().lerp(colors[side], 0.32), transparent: true, opacity: 0,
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
  // 灰塵只放在控制器後方兩側。用搖頭燈實際的軸心算受光，整群共用一次繪製。
  const DUST = 300;
  const dustPos = new Float32Array(DUST * 3);
  const dustColor = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = cx + (i % 2 ? -1 : 1) * (4.7 + Math.random() * 9.3);
    dustPos[i * 3 + 1] = Math.random() * 8;
    dustPos[i * 3 + 2] = -8.8 + Math.random() * 8;
    dustSeed[i] = Math.random() * 10;
  }
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColor, 3));
  const dust = new THREE.Points(dustGeo, keep(new THREE.PointsMaterial({
    size: 0.14, map: glowMap, vertexColors: true, transparent: true, opacity: 0.52,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  })));
  dust.visible = !reducedMotion;
  scene.add(dust);

  function updateDust(dt, clock) {
    if (!dust.visible) return;
    for (let i = 0; i < DUST; i++) {
      const j = i * 3;
      const x = dustPos[j] += Math.sin(clock * 0.3 + dustSeed[i]) * dt * 0.05;
      const y = dustPos[j + 1] = (dustPos[j + 1] + dt * (0.08 + (dustSeed[i] % 1) * 0.12)) % 8;
      const z = dustPos[j + 2];
      // 對每盞燈求出粒子所在高度的光錐截面。離軸越遠，亮度平滑降到零。
      tmpC.setRGB(0, 0, 0);
      for (const h of heads) {
        const t = (h.origin.y - y) / (h.origin.y - h.aim.y);
        if (t < 0 || t > 1) continue;
        const dx = x - h.origin.x - t * (h.aim.x - h.origin.x);
        const dz = z - h.origin.z - t * (h.aim.z - h.origin.z);
        const radius = 0.3 + 1.55 * t * h.beam.scale.x;
        const w = 1 - (dx * dx + dz * dz) / (radius * radius);
        if (w <= 0) continue;
        const k = w * w * h.beamMat.uniforms.uOpacity.value;
        tmpC.r += (h.color.r + 0.24) * k;
        tmpC.g += (h.color.g + 0.24) * k;
        tmpC.b += (h.color.b + 0.24) * k;
      }
      tmpC.multiplyScalar(Math.min(1, y, 8 - y)).toArray(dustColor, j);
    }
    dustGeo.attributes.position.needsUpdate = dustGeo.attributes.color.needsUpdate = true;
  }

  // ---------------------------------------------------------------- 主題曲的雷射
  // 四台發射器放在 LED 牆台座上、歌詞兩側（不擋字），往上偏向觀眾打出扇形光束。
  // 下棋的鏡頭往下看 42°，光束要比這更陡（往鏡頭傾斜 < 48°）在畫面上才會往上散開、不會蓋住棋盤。
  // 鋪陳時內側兩台先亮；前奏內側掃；主歌全部；副歌全開（每台 7 條、掃得最快、左右對剪）。鼓點讓光閃一下。
  const LASER_X = [-10.5, -6.3, 6.3, 10.5];
  const LASER_BEAMS = 7;
  const LASER_LEN = 46;
  const laserGeo = keep(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true));
  laserGeo.translate(0, 0.5, 0); // 底部在原點、往 +y 延伸
  const laserBox = keep(new THREE.BoxGeometry(0.7, 0.3, 0.5));
  const lasers = LASER_X.map((dx) => {
    const side = dx < 0 ? 'chifuyu' : 'teto';
    const root = new THREE.Group();
    root.position.set(cx + dx, FLOOR_Y + 0.65 + 0.18, WALL.z + 2.5);
    const box = new THREE.Mesh(laserBox, blackBox);
    box.position.y = -0.1;
    root.add(box);
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: colors[side].clone().multiplyScalar(2.2) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
      vertexShader: laserShader.vertexShader,
      fragmentShader: laserShader.fragmentShader,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const fan = new THREE.Group();
    root.add(fan);
    const beams = [];
    for (let j = 0; j < LASER_BEAMS; j++) {
      const b = new THREE.Mesh(laserGeo, mat);
      b.renderOrder = 3;
      b.frustumCulled = false;
      fan.add(b);
      beams.push(b);
    }
    const dotMat = keep(new THREE.SpriteMaterial({ map: glowMap, color: colors[side].clone().multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const dot = new THREE.Sprite(dotMat);
    dot.scale.setScalar(1.1);
    root.add(dot);
    root.visible = false;
    scene.add(root);
    return { side, dx, outer: Math.abs(dx) > 8, root, fan, beams, mat, dotMat, level: 0, flash: 0, color: colors[side].clone() };
  });
  // ---------------------------------------------------------------- 台座上的落地搖頭燈
  // 下棋的鏡頭只拍得到 LED 牆下半部（燈架和吊著的搖頭燈都在畫面外，鏡頭再怎麼調都框不進來），
  // 所以在台座上（拍得到的那一條）放一排落地燈，光束往上打穿牆前的煙霧，燈源看得到、棋盤大小不變。
  // 平常淡淡地慢慢掃；主題曲時跟雷射一起全開、掃得快、鼓點閃。往鏡頭倒的角度要小於 48°（理由同雷射），光束才不會蓋到棋盤。
  // x 跟雷射（±6.3、±10.5）錯開；±8.4 在下棋鏡頭裡被角色擋住，光束會從角色頭頂後面冒出來。
  // 內側兩盞要在 LED 牆下緣的名字（約 cx −4.5 ～ +4.1）外面：結局的低角度鏡頭裡，燈具會擋在名字前面。
  const FLOOR_X = [-12.6, -8.4, -5.2, 5.2, 8.4, 12.6];
  const FLOOR_LEN = 26;
  const floorHeads = FLOOR_X.map((dx, i) => {
    const side = dx < 0 ? 'chifuyu' : 'teto';
    const root = new THREE.Group();
    root.position.set(cx + dx, FLOOR_Y + 0.65, WALL.z + 1.75);
    const base = new THREE.Mesh(baseGeo, blackBox);
    base.position.y = 0.12;
    root.add(base);
    const yoke = new THREE.Group();
    yoke.position.y = 0.24;
    for (const ax of [-0.33, 0.33]) {
      const arm = new THREE.Mesh(armGeo, blackBox);
      arm.position.set(ax, 0.3, 0);
      yoke.add(arm);
    }
    const head = new THREE.Group();
    head.position.y = 0.5;
    head.add(new THREE.Mesh(headBodyGeo, blackBox));
    const lensMat = keep(new THREE.MeshBasicMaterial({ color: colors[side].clone() }));
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.z = 0.32;
    head.add(lens);
    yoke.add(head);
    root.add(yoke);
    scene.add(root);
    const beamMat = keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: colors[side].clone() }, uOpacity: { value: 0 }, uTime: { value: 0 }, uFloor: { value: FLOOR_Y } },
      vertexShader: beamShader.vertexShader,
      fragmentShader: beamShader.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.renderOrder = 3;
    beam.frustumCulled = false;
    scene.add(beam);
    return { side, dx, root, yoke, head, lens, lensMat, beam, beamMat, phase: i * 0.9, beat: 0, color: colors[side].clone() };
  });
  const floorDir = new THREE.Vector3();
  const floorEnd = new THREE.Vector3();

  let themeIn = null; // 主題曲狀態（board 每格傳進來的 themeState()）

  /** 主題曲現在在哪一段：off | build（鋪陳）| intro | verse | chorus | outro；pos 是第幾格（16 分音符） */
  function themeSection() {
    const th = themeIn;
    if (th && th.phase === 'build') return { sec: 'build', pos: -th.startsIn / (th.barSec / 16), th };
    if (th && th.phase === 'playing') {
      const pos = th.pos;
      return { sec: pos < 64 ? 'intro' : pos < 192 ? 'verse' : pos < 320 ? 'chorus' : 'outro', pos, th };
    }
    return { sec: 'off', pos: 0, th };
  }

  function updateLasers(dt, clock, section) {
    const { sec, pos, th } = section;
    const BEAMS = { off: 0, build: 1, intro: 3, verse: 5, chorus: 7, outro: 5 };
    const SPREAD = { off: 0, build: 0.02, intro: 0.14, verse: 0.19, chorus: 0.19, outro: 0.17 };
    const tau = Math.PI * 2;
    // 用樂曲位置帶動左右兩扇光，每兩小節開合一次。淡入淡出取代整排切白。
    const open = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.cos(tau * pos / 32);
    const fan = chorus.value * (0.45 + 0.55 * open);
    for (const L of lasers) {
      const sgn = L.side === 'chifuyu' ? -1 : 1;
      let goal = 0;
      if (sec === 'build') goal = L.outer ? 0 : 0.35 + 0.45 * Math.min(1, Math.max(0, 1 - th.startsIn / (th.barSec * 2)));
      else if (sec === 'intro') goal = L.outer ? 0 : 0.8;
      else if (sec === 'verse') goal = L.outer ? 0.75 : 0.9;
      else if (sec === 'chorus') goal = 1;
      else if (sec === 'outro') goal = 1 - Math.min(1, Math.max(0, (pos - 352) / 32));
      L.level += (goal - L.level) * (1 - Math.exp(-dt * (goal > L.level ? 5 : 2.5)));
      L.root.visible = L.level > 0.01;
      if (!L.root.visible) continue;
      // 左右兩邊對稱掃（對剪），外側和內側錯開
      const ph = (sgn > 0 ? Math.PI : 0) + (L.outer ? Math.PI / 2 : 0);
      let sweep = 0, tilt = 0.2;
      if (!reducedMotion) {
        if (sec === 'intro') sweep = 0.2 * Math.sin(tau * pos / 64 + ph);
        else if (sec === 'verse') sweep = 0.32 * Math.sin(tau * pos / 32 + ph);
        else if (sec === 'chorus') { sweep = 0.23 * Math.sin(tau * pos / 32 + ph); tilt = 0.18 + 0.07 * open; }
        else if (sec === 'outro') sweep = 0.22 * Math.sin(tau * pos / 48 + ph);
      }
      // 內側最靠近舞台中心的光束也要避開歌詞，扇面展開時把轉軸一起往外帶。
      const n = BEAMS[sec], spread = SPREAD[sec] + 0.17 * fan;
      const halfWidth = spread * (n - 1) / (LASER_BEAMS - 1);
      const angle = L.outer ? 0.22 + fan * 0.22 - sgn * sweep
        : Math.max(halfWidth - 0.035, 0.14 + fan * 0.2 - sgn * sweep * 0.55);
      L.root.rotation.set(tilt, 0, -sgn * angle);
      const len = LASER_LEN * Math.min(1, L.level * 1.6);
      L.beams.forEach((b, j) => {
        const k = j - (LASER_BEAMS - 1) / 2;
        b.visible = Math.abs(k) <= (n - 1) / 2;
        b.rotation.z = (LASER_BEAMS > 1 ? k / ((LASER_BEAMS - 1) / 2) : 0) * spread;
        b.scale.set(0.035, len, 0.035);
      });
      L.color.copy(colors[L.side]).lerp(WHITE, fan * 0.18);
      L.mat.uniforms.uColor.value.copy(L.color).multiplyScalar(1.65 + 0.45 * fan);
      L.mat.uniforms.uOpacity.value = L.level * (0.5 + 0.22 * L.flash + 0.12 * fan);
      L.mat.uniforms.uTime.value = clock;
      L.dotMat.opacity = Math.min(1, L.level * (0.7 + 0.5 * L.flash));
      L.flash *= Math.exp(-dt * 7);
    }
  }

  // ---------------------------------------------------------------- 動畫
  const tmpV = new THREE.Vector3();
  const rayV = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const WHITE = new THREE.Color(1, 1, 1);
  let ending; // undefined = 遊戲中；'chifuyu' | 'teto' | null(平手) = 結束
  let themeLevel = 0; // 主題曲讓搖頭燈和煙霧變亮多少（0–1，慢慢跟）
  let patrolT = 0;    // 搖頭燈巡邏用的時間（主題曲時走得快一點，用累加的才不會跳）
  // 燈打在地上的位置（6 盞吊著的搖頭燈 + 2 盞追蹤燈 + 6 盞落地燈的腳下），給煙霧照亮用
  const spots = Array.from({ length: 14 }, () => ({ pos: new THREE.Vector3(), color: new THREE.Color(), k: 0 }));

  /** 牆上的字該顯示什麼：歌詞 > CORNER 橫幅 > 名字。內容沒變就不重畫 canvas */
  function refreshWall(clock) {
    if (wallFlash && clock >= wallFlash.until) wallFlash = null;
    let key;
    if (wallLyrics) key = 'L' + wallLyrics.key;
    else if (wallFlash) {
      // 前 0.6 秒閃三下，之後常亮
      const e = clock - wallFlash.start;
      const on = reducedMotion || e > 0.6 || Math.floor(e * 10) % 2 === 0;
      key = `C${wallFlash.side}${on ? 1 : 0}`;
    } else key = 'N';
    if (key === wallKey) return;
    wallKey = key;
    textWhite.value = key[0] === 'C' ? 0.15 : 1;
    if (key[0] === 'L') { wallText.draw(wallLyrics); textGain.value = 1.35; }
    else if (key[0] === 'C') { wallText.banner('CORNER', wallFlash.side, key.endsWith('1') ? 1 : 0.25); textGain.value = 2.0; }
    else { wallText.draw(null); textGain.value = 1; }
  }

  function update(dt, clock, { activeSide, idle, camera }) {
    lastClock = clock;
    refreshWall(clock);
    const lyrics = mainMat.uniforms.uLyrics;
    lyrics.value += ((wallLyrics ? 1 : 0) - lyrics.value) * (1 - Math.exp(-dt * 8));
    // 光柱的範圍跟著鏡頭：畫面上緣（正中間）往牆上打一條線，看牆在畫面裡露出多高，光柱就排在那一段裡。
    // 遠景整面牆都看得到 → 光柱在名字上面（0.27–0.98）；對局的俯角只看得到牆的下面四成 → 光柱從牆底長起、疊在名字後面
    if (camera) {
      camera.updateMatrixWorld();
      rayV.set(0, 1, 0.5).unproject(camera).sub(camera.position);
      const t = rayV.z < -1e-4 ? (WALL.z - camera.position.z) / rayV.z : Infinity;
      const yTop = Number.isFinite(t) ? camera.position.y + rayV.y * t : WALL.y0 + WALL.h;
      const goal = Math.min(0.98, Math.max(0.34, (yTop - WALL.y0) / WALL.h - 0.035));
      barTop.value += (goal - barTop.value) * (1 - Math.exp(-dt * 4));
      barBot.value = Math.min(0.27, Math.max(0.03, barTop.value - 0.71)); // 0.03：從小字（CHIFUYU）下面長出來，不要剛好壓在字上
    }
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
      else if (wallFlash && !wallLyrics) e = wallFlash.side === side ? 1 : 0;
      else if (idle) e = reducedMotion ? 0.45 : 0.45 + 0.15 * Math.sin(clock * 1.3 + j * 3.1);
      const cur = j ? nameGlow.y : nameGlow.x;
      const next = cur + (e - cur) * (1 - Math.exp(-dt * (e > cur ? 18 : 5)));
      if (j) nameGlow.y = next; else nameGlow.x = next;
    }
    mainMat.uniforms.uTime.value = reducedMotion ? 0 : clock;
    for (const m of wingMats) m.uniforms.uTime.value = mainMat.uniforms.uTime.value;

    // 台座燈條：輪到誰就是誰的顏色
    tmpC.setRGB(0.16, 0.16, 0.22);
    if (ending) tmpC.copy(colors[ending]).multiplyScalar(0.8);
    else if (activeSide) tmpC.copy(colors[activeSide]).multiplyScalar(0.55);
    stripMat.color.lerp(tmpC, 1 - Math.exp(-dt * 4));

    // 搖頭燈：平常淡淡的；主題曲時跟雷射一起全開、掃得快一點（副歌最亮）
    const section = themeSection();
    const { sec, pos } = section;
    const lift = sec === 'chorus' && !reducedMotion ? 1 : 0;
    chorus.value += (lift - chorus.value) * (1 - Math.exp(-dt * (lift ? 5 : 2)));
    const themeGoal = { off: 0, build: 0.35, intro: 0.6, verse: 0.8, chorus: 1, outro: 1 - Math.min(1, Math.max(0, (pos - 352) / 32)) }[sec];
    themeLevel += (themeGoal - themeLevel) * (1 - Math.exp(-dt * (themeGoal > themeLevel ? 3 : 1.5)));
    patrolT += (reducedMotion ? 0 : dt) * (1 + 0.9 * themeLevel);
    const focused = !ending && focus;
    heads.forEach((h, i) => {
      let tx, ty = FLOOR_Y, tz;
      if (ending) {
        // 結束：全部轉向勝方，繞著他畫小圈
        const p = characterPos(ending);
        const a = clock * 1.6 + h.phase;
        tx = p.x + Math.cos(a) * 1.2;
        tz = p.z + Math.sin(a) * 0.9;
      } else if (focused) {
        // 佔角：全部打向那一格，在格子上輕輕晃
        const a = (reducedMotion ? 0 : clock * 2.2) + h.phase;
        tx = focus.x + Math.cos(a) * 0.22;
        ty = focus.y;
        tz = focus.z + Math.sin(a) * 0.18;
      } else {
        [tx, tz] = patrol(h, i, patrolT);
      }
      h.target.set(tx, ty, tz);
      if (!h.aim) h.aim = h.target.clone();
      // 轉向：佔角時甩得快，平常慢慢跟
      h.aim.lerp(h.target, 1 - Math.exp(-dt * (focused ? 10 : 4)));
      h.root.getWorldPosition(tmpV);
      h.yoke.rotation.y = Math.atan2(h.aim.x - tmpV.x, h.aim.z - tmpV.z);
      h.head.lookAt(h.aim);
      h.head.getWorldPosition(h.origin);
      const len = h.origin.distanceTo(h.aim);
      // 光束細一點才像一道光柱（太粗會變成一片糊糊的色帶）；地上的光斑維持原本的大小
      const r = 0.12 + len * (focused ? 0.045 : 0.058);
      const rSpot = 0.18 + len * (focused ? 0.05 : 0.085);
      h.beam.scale.set(r, r, len);

      // 顏色：結束時換成勝方的顏色；佔角時換成佔角那方的顏色
      const goalColor = ending ? colors[ending] : focused ? colors[focus.side] : colors[h.side];
      h.color.lerp(goalColor, 1 - Math.exp(-dt * (focused ? 8 : 3)));
      h.beamMat.uniforms.uColor.value.copy(h.color);
      h.spotMat.color.copy(h.color);
      tmpC.copy(h.color).lerp(WHITE, 0.35 + h.beat * 0.3).multiplyScalar(1.6 + h.beat);
      h.lensMat.color.copy(tmpC);

      const on = (ending ? 1.25 : focused ? 1.5 : h.side === activeSide ? 1.15 : 0.85) * (1 + 1.4 * themeLevel);
      h.beamMat.uniforms.uOpacity.value = (0.26 + h.beat * (0.1 + 0.14 * themeLevel)) * on * theme.beam;
      h.beamMat.uniforms.uTime.value = clock;
      h.spot.position.set(h.aim.x, h.aim.y + 0.012, h.aim.z);
      h.spot.scale.setScalar(rSpot * 2.6);
      // 六盞疊在同一格會太亮，打在棋盤上時光斑淡一點
      h.spotMat.opacity = Math.min(1, (0.22 + h.beat * 0.12) * on * theme.beam * (h.aim.y > FLOOR_Y + 0.3 ? 0.35 : 1));
      // 煙霧被這盞燈照亮的位置和亮度（打在棋盤上時不算，免得棋盤旁邊的霧亮起來）
      const sp = spots[i];
      sp.pos.copy(h.aim);
      sp.color.copy(h.color);
      sp.k = h.aim.y > FLOOR_Y + 0.3 ? 0 : 0.16 * (0.22 + h.beat * 0.25) * on * theme.beam / 0.22;
      h.beat *= Math.exp(-dt * 6);
    });
    // 台座上的落地搖頭燈：左右對稱往上掃；結束時換勝方顏色，佔角時換佔角方顏色、閃一下
    for (const f of floorHeads) {
      const sgn = f.side === 'chifuyu' ? -1 : 1;
      const outer = Math.abs(f.dx) > 10, inner = Math.abs(f.dx) < 6;
      const speed = (0.45 + 0.45 * themeLevel) * (inner ? 1.25 : 1);
      const sweep = reducedMotion ? 0 : (0.26 + 0.2 * themeLevel) * Math.sin(patrolT * speed + (sgn > 0 ? Math.PI : 0) + f.phase);
      const tilt = (outer ? 0.34 : inner ? 0.1 : 0.22) + 0.18 * chorus.value;
      const lx = sgn * (tilt + (inner ? 0.18 * lyrics.value : 0)) + sweep * (1 - (inner ? 0.65 * lyrics.value : 0.4 * chorus.value));
      const lz = 0.3 + (reducedMotion ? 0 : 0.08 * Math.sin(patrolT * 0.37 + f.phase)); // 往觀眾倒（< 48°）
      floorDir.set(Math.sin(lx), Math.cos(lx) * Math.cos(lz), Math.cos(lx) * Math.sin(lz)).normalize();
      f.yoke.rotation.y = Math.atan2(floorDir.x, floorDir.z);
      f.head.getWorldPosition(tmpV);
      floorEnd.copy(tmpV).addScaledVector(floorDir, 10);
      f.head.lookAt(floorEnd);
      f.lens.getWorldPosition(tmpV);
      f.beam.position.copy(tmpV);
      floorEnd.copy(tmpV).addScaledVector(floorDir, FLOOR_LEN);
      f.beam.lookAt(floorEnd);
      const r = 0.08 + FLOOR_LEN * 0.035;
      f.beam.scale.set(r, r, FLOOR_LEN);

      const goalColor = ending ? colors[ending] : focused ? colors[focus.side] : colors[f.side];
      f.color.lerp(goalColor, 1 - Math.exp(-dt * (focused ? 8 : 3)));
      const on = (ending ? 1.3 : focused ? 1.4 : f.side === activeSide ? 1.1 : 0.9) * (1 + 1.6 * themeLevel);
      f.beamMat.uniforms.uColor.value.copy(f.color);
      f.beamMat.uniforms.uOpacity.value = (0.15 + f.beat * (0.08 + 0.14 * themeLevel)) * on * theme.beam;
      f.beamMat.uniforms.uTime.value = clock;
      tmpC.copy(f.color).lerp(WHITE, 0.2 + f.beat * 0.3).multiplyScalar((0.5 + f.beat * 0.6) * (0.9 + 0.7 * themeLevel)); // 燈頭：平常暗一點，不搶棋盤
      f.lensMat.color.copy(tmpC);
      // 煙霧：燈腳下那一帶被照亮一點
      const sp = spots[8 + floorHeads.indexOf(f)];
      tmpV.y = FLOOR_Y;
      sp.pos.copy(tmpV);
      sp.color.copy(f.color);
      sp.k = 0.05 * on * theme.beam;
      f.beat *= Math.exp(-dt * 6);
    }
    updateLasers(dt, reducedMotion ? 0 : clock, section);

    // 追蹤燈：輪到誰誰亮；結束時勝方最亮、敗方暗下來
    for (const f of follows) {
      const p = characterPos(f.side);
      const out = Math.sign(p.x - cx);
      const origin = tmpV.set(p.x + out * 1.2, TRUSS.y - TRUSS.size / 2 - 0.35, TRUSS.z);
      f.fixture.position.copy(origin);
      f.fixture.lookAt(p);
      const len = origin.distanceTo(p);
      f.beam.position.copy(origin).lerp(p, 0.32 / len);
      f.beam.lookAt(p);
      f.beam.scale.set(1.6, 1.6, len - 0.32);
      // 追蹤燈的落點對準鞋底，光圈放寬並降低亮度，留出接觸陰影和倒影的明暗層次。
      f.floor.position.set(p.x, p.y + 0.014, p.z);
      f.floor.scale.set(4.5, 3.6, 1);
      const goal = ending !== undefined ? (ending === f.side ? 1.3 : ending === null ? 0.8 : 0.3)
        : idle && activeSide ? (f.side === activeSide ? 1.5 : 0.24)
        : f.side === activeSide ? 1 : 0.72;
      f.level += (goal - f.level) * (1 - Math.exp(-dt * (idle ? 7 : 3)));
      f.mat.uniforms.uOpacity.value = theme.follow.beam * f.level;
      f.mat.uniforms.uTime.value = clock;
      f.floorMat.opacity = theme.follow.floor * 0.48 * f.level;
      const sp = spots[6 + follows.indexOf(f)];
      sp.pos.copy(p);
      sp.color.copy(f.mat.uniforms.uColor.value);
      sp.k = 0.05 * f.level;
    }

    updateDust(dt, clock);
  }

  function beat({ columns = true, heads: lights = true } = {}) {
    if (reducedMotion) return;
    for (let i = 0; i < 16; i++) {
      const side = i < 8 ? 'chifuyu' : 'teto';
      // 結局時勝方的光柱照拍子跳（主循環已經停了，沒有音符可跟）
      if ((columns && isPlaying(side, i & 7)) || ending === side) energy[i] = 0.55 + Math.random() * 0.45;
    }
    if (lights || ending) for (const h of [...heads, ...floorHeads]) h.beat = 1;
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
    for (const f of floorHeads) f.beat = 1;
    for (const L of lasers) L.flash = 1;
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
    updateSpectrum,
    get chorus() { return chorus.value; },
    /** 遊戲結束：winner 為 'chifuyu' | 'teto' | null（平手）；傳 undefined 回到遊戲中。 */
    setEnding(winner) { ending = winner; if (winner !== undefined) { focus = null; wallFlash = null; } },
    /** 主題曲歌詞：frame 是 theme-lyrics.js 的 lyricFrame()；null 換回名字。內容沒變就不重畫。 */
    setLyrics(frame) { wallLyrics = frame || null; },
    /** 主題曲狀態（StudioAudio.themeState()，沒有就 null）：雷射照段落動 */
    setTheme(th) { themeIn = th || null; },
    /** 佔角：搖頭燈全部打向 p（世界座標）並換成 side 的顏色；傳 null 放回去巡邏 */
    focus(p, side) {
      focus = p ? { x: p.x, y: p.y, z: p.z, side } : null;
      if (focus && !reducedMotion) for (const h of [...heads, ...floorHeads]) h.beat = 1;
    },
    /** LED 牆打出 CORNER（side 的顏色）seconds 秒；主題曲唱歌詞時不打 */
    flashWall(side, seconds = 1.8) {
      wallFlash = { side, start: lastClock, until: lastClock + seconds };
    },
    /** 燈打在地上的位置、顏色、強度（角色與煙霧共用） */
    spots,
    /** 主題曲讓舞台變亮多少（0–1） */
    get themeLevel() { return themeLevel; },
    /** 倒影群組：立繪等物件放進來就會出現在地板倒影裡 */
    mirrorGroup,
    setSize() {},
    setQuality(level) {
      const high = level !== 'low';
      mirrorGroup.visible = high;
      dust.visible = high && !reducedMotion;
    },
    debug: { mirrorGroup, dust },
    /** 遠景鏡頭要框住的點 */
    widePoints: [
      new THREE.Vector3(cx - WALL.w / 2 - 2, WALL.y0 + WALL.h, WALL.z),
      new THREE.Vector3(cx + WALL.w / 2 + 2, WALL.y0 + WALL.h, WALL.z),
      // 燈架上緣（兩端的搖頭燈那一段）：16:9 的遠景原本只看得到半顆搖頭燈、燈架整條在畫面外
      new THREE.Vector3(cx + HEAD_X[0] - 0.6, TRUSS.y + TRUSS.size / 2 + 0.15, TRUSS.z),
      new THREE.Vector3(cx + HEAD_X[5] + 0.6, TRUSS.y + TRUSS.size / 2 + 0.15, TRUSS.z),
      new THREE.Vector3(cx - WALL.w / 2 - 2, FLOOR_Y, WALL.z + 3),
      new THREE.Vector3(cx + WALL.w / 2 + 2, FLOOR_Y, WALL.z + 3),
    ],
    dispose() {
      disposables.forEach((d) => d.dispose && d.dispose());
    },
  };
}
