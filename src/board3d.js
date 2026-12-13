/*
 * 3D 棋盤：Launchpad / MPC 風格的 DJ pad 控制器。
 * - 8×8 顆半透明矽膠 pad，一格一格分開；棋子就是亮起來的 pad（千冬冰藍、テト紅）
 * - 上緣 8 顆千冬軌道燈（直行）、左緣 8 顆テト軌道燈（橫列）
 * - 落子時 pad 被按下再彈起，翻子時燈光從落子點一圈圈往外換色；衝擊波、火花、佔角的五線譜在 fx3d.js
 * - 鏡頭斜看，滑鼠移動時視角稍微跟著偏
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStage } from './stage3d.js';
import { createCharacters } from './characters3d.js';
import { createCrowd } from './crowd3d.js';
import { pickStaging, pickTheme } from './stage-theme.js';
import { lyricFrame } from './theme-lyrics.js';
import { createFx } from './fx3d.js';
import { createHaze } from './haze3d.js';

export const LED_COLORS = { chifuyu: '#2f9bff', teto: '#ff1f3d' };
const COLORS = { chifuyu: new THREE.Color(LED_COLORS.chifuyu), teto: new THREE.Color(LED_COLORS.teto) };
const WHITE = new THREE.Color('#ffffff');
const PAD_BASE = new THREE.Color('#242834');

const PAD = 0.86;
const PAD_H = 0.2;
const PAD_Y = 0.07 + PAD_H / 2;
const STRIP = -4.58;            // 軌道燈所在的位置（上緣 z、左緣 x）
const LIT = 0.8;                // 有棋子的 pad 亮度（大於 bloom 門檻才會發光暈；太亮會被色調映射洗成白色）

// 機殼範圍：pad 在 -4..4，上緣和左緣多留軌道燈與標籤的空間，下緣留印刷字
const BODY = { x0: -5.75, x1: 4.45, z0: -5.7, z1: 5.05 };
const BODY_W = BODY.x1 - BODY.x0, BODY_D = BODY.z1 - BODY.z0;
const BODY_CX = (BODY.x0 + BODY.x1) / 2, BODY_CZ = (BODY.z0 + BODY.z1) / 2;

const CORNERS = [0, 7, 56, 63];
const padX = (i) => ((i & 7) - 3.5);
const padZ = (i) => ((i >> 3) - 3.5);

export function supportsWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      return !/swiftshader|basic render|llvmpipe|software|lavapipe/i.test(name);
    } finally {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- pad 材質

/**
 * 半透明矽膠 pad：LED 在正中間，所以頂面中心最亮、往邊緣暗下去，很亮時中心偏白；側面比頂面暗。
 * 64 顆共用同一個 shader（customProgramCacheKey 相同）。
 */
function padShader(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPadPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPadPos = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPadPos;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec2 q = vPadPos.xz / ${(PAD / 2).toFixed(3)};
      float padR = length(q);
      float padCore = 1.0 - smoothstep(0.0, 1.05, padR);
      float padTop = smoothstep(${(PAD_H / 2 - 0.075).toFixed(3)}, ${(PAD_H / 2).toFixed(3)}, vPadPos.y);
      float padLum = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
      totalEmissiveRadiance *= mix(0.36, 0.50 + 0.80 * padCore, padTop);
      totalEmissiveRadiance += vec3(1.0) * pow(max(padCore, 0.0), 4.0) * smoothstep(0.45, 1.3, padLum) * 0.4 * padTop;

      // 空鍵靠霧面的明暗和側壁區分，不額外發光。
      diffuseColor.rgb *= mix(0.46, 1.0 - 0.12 * q.y, padTop);`);
}

/**
 * bloom 的第一步（挑出亮的地方）先把壞掉的像素清掉。有些顯示卡／驅動偶爾會在某些像素算出 NaN 或無限大，
 * 單一顆看不出來，但 bloom 一層層模糊下去會擴散成一大塊黑色方框。順便把亮度封頂，避免一顆過亮的點暈開一大片。
 */
function sanitizeBloomInput(bloom) {
  const mat = bloom.materialHighPassFilter;
  const READ = 'vec4 texel = texture2D( tDiffuse, vUv );';
  if (!mat || !mat.fragmentShader.includes(READ)) {
    console.warn('[othello] bloom shader changed; NaN guard not applied');
    return;
  }
  mat.fragmentShader = mat.fragmentShader.replace(READ, `${READ}
    if ( any( equal( floatBitsToUint( texel.rgb ) & 0x7f800000u, uvec3( 0x7f800000u ) ) ) ) texel = vec4( 0.0 );
    texel.rgb = clamp( texel.rgb, 0.0, 32.0 );`);
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- 貼圖

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 面板上的印刷：座標、標題、pad 區的框線。用世界座標畫，所以和 pad 完全對齊。 */
function printTexture(trackLabels) {
  const cw = 2048, ch = Math.round(2048 * BODY_D / BODY_W);
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d');
  const X = (x) => (x - BODY.x0) / BODY_W * cw;
  const Z = (z) => (z - BODY.z0) / BODY_D * ch;
  const S = cw / BODY_W; // 每 1 單位幾個像素
  const font = (px, w = 700) => `${w} ${px}px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif`;

  // 深色面板只留按鍵凹槽和燈座的細接縫。
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 0.035 * S;
  roundRect(g, X(-4.12), Z(-4.12), 8.24 * S, 8.24 * S, 0.18 * S);
  g.stroke();

  g.fillStyle = 'rgba(5,7,12,0.42)';
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = 0.025 * S;
  roundRect(g, X(-4.05), Z(STRIP - 0.30), 8.1 * S, 0.60 * S, 0.30 * S);
  g.fill();
  g.stroke();
  roundRect(g, X(STRIP - 0.30), Z(-4.05), 0.60 * S, 8.1 * S, 0.30 * S);
  g.fill();
  g.stroke();

  // 標籤用低彩度油墨，稍微拉高補償俯視透視，讓亮度留給軌道燈。
  function label(text, x, z, size, stretch, color) {
    g.save();
    g.translate(X(x), Z(z));
    g.scale(1, stretch);
    g.font = font(size * S);
    g.fillStyle = color;
    g.textAlign = 'center';
    const m = g.measureText(text);
    g.fillText(text, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, size * 2.06 * S);
    g.restore();
  }
  for (let i = 0; i < 8; i++) {
    label(trackLabels?.chifuyu?.[i] ?? 'abcdefgh'[i], i - 3.5, -5.24, 0.31, 1.33, '#94adc6');
    label(trackLabels?.teto?.[i] ?? String(i + 1), -5.25, i - 3.5, 0.285, 1.22, '#be999f');
  }

  // 下緣的字分在左右兩端，中間空出來給比數條上的主題曲提示
  g.textBaseline = 'middle';
  g.font = font(0.23 * S, 800);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.textAlign = 'left';
  g.fillText('OTHELLO MIX', X(BODY.x0 + 0.85), Z(4.38));
  g.font = font(0.18 * S, 600);
  g.fillStyle = 'rgba(255,255,255,0.32)';
  g.textAlign = 'right';
  g.fillText('64-PAD CONTROLLER', X(BODY.x1 - 0.8), Z(4.38));

  // 角落螺絲
  for (const [x, z] of [[BODY.x0 + 0.35, BODY.z0 + 0.35], [BODY.x1 - 0.35, BODY.z0 + 0.35], [BODY.x0 + 0.35, BODY.z1 - 0.35], [BODY.x1 - 0.35, BODY.z1 - 0.35]]) {
    g.fillStyle = '#535b68';
    g.strokeStyle = '#080a0d';
    g.lineWidth = 0.04 * S;
    g.beginPath();
    g.arc(X(x), Z(z), 0.10 * S, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(X(x - 0.05), Z(z + 0.05));
    g.lineTo(X(x + 0.05), Z(z - 0.05));
    g.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ---------------------------------------------------------------- 主體

export function createBoard3D(container, { reducedMotion = false, trackLabels = null } = {}) {
  const params = new URLSearchParams(location.search);
  const forceLow = params.has('lq'); // 網址加 ?lq 強制低畫質、?hq 強制高畫質（不自動調整）
  const forceHigh = params.has('hq');
  const theme = pickTheme(); // 舞台配色（stage-theme.js；網址 ?stage=名字 可切換）
  const staging = pickStaging(); // 立繪站位（網址 ?staging=名字）
  // 場景都先畫進 composer 的離屏緩衝再貼到畫布，畫布本身開 MSAA 沒有用、只會多吃記憶體和頻寬
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  // 哪張顯示卡：硬體加速沒開時瀏覽器會用 CPU 模擬（SwiftShader 等），一開始就用低畫質
  const gpuName = (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch { return ''; }
  })();
  const softwareGL = /swiftshader|basic render|llvmpipe|software/i.test(gpuName);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // 比 ACES 保色，亮的 pad 不會被洗成粉彩
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'board-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.bg);
  scene.fog = new THREE.FogExp2(theme.bg, 0.0085); // 遠處淡進背景，舞台才有深度
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.4;

  // 預覽不同的下棋鏡頭用：網址加 ?cam=仰角,視野,瞄準點往後移（度、度、格），例如 ?cam=34,36,1
  const camOverride = (() => {
    try {
      const v = new URLSearchParams(location.search).get('cam');
      if (!v) return null;
      const [elev, fov, back = 0, all = 0] = v.split(',').map(Number);
      return { elev, fov, back, all: !!all };
    } catch { return null; }
  })();
  const camera = new THREE.PerspectiveCamera(camOverride?.fov || 30, 1, 0.1, 300);
  scene.add(camera); // 前景觀眾掛在鏡頭底下，鏡頭要在場景裡才畫得出來
  const crowd = createCrowd(camera, { colors: COLORS, reducedMotion });

  // 燈光
  const key = new THREE.DirectionalLight('#ffffff', 1.6);
  key.position.set(-5, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -9;
  key.shadow.camera.right = 9;
  key.shadow.camera.top = 9;
  key.shadow.camera.bottom = -9;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 4;
  scene.add(key);
  scene.add(new THREE.HemisphereLight(...theme.hemi));

  const glowMap = glowTexture();

  // 機殼底下的柔和陰影
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(BODY_W * 1.35, BODY_D * 1.35),
    new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, opacity: 0.85, color: '#000000', depthWrite: false, toneMapped: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(BODY_CX + 0.4, -0.745, BODY_CZ + 0.5);
  scene.add(contact);

  // 機殼底下的氛圍光，顏色跟著兩邊棋子比例變
  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(BODY_W * 1.25, BODY_D * 1.25),
    new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, color: '#7a6cff' }),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(BODY_CX, -0.74, BODY_CZ);
  scene.add(underglow);

  // 舞台兩側的地板光：左邊千冬藍、右邊テト紅，輪到誰誰就亮一點，跟著拍子跳
  const pools = {};
  for (const [side, dx] of [['chifuyu', -9.5], ['teto', 9.5]]) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 15),
      new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: theme.poolColor || COLORS[side] }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(BODY_CX + dx, -0.745, BODY_CZ - 1);
    m.visible = theme.pool > 0;
    scene.add(m);
    pools[side] = { mesh: m, beat: 0, level: 0 };
  }

  // 機殼
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(BODY_W, 0.7, BODY_D, 6, 0.22),
    new THREE.MeshStandardMaterial({ color: '#16171f', roughness: 0.5, metalness: 0.25 }),
  );
  body.position.set(BODY_CX, -0.35, BODY_CZ);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  // 金屬面板
  const plate = new THREE.Mesh(
    new RoundedBoxGeometry(BODY_W - 0.3, 0.08, BODY_D - 0.3, 4, 0.035),
    new THREE.MeshStandardMaterial({ color: '#232631', roughness: 0.42, metalness: 0.72 }),
  );
  plate.position.set(BODY_CX, 0.0, BODY_CZ);
  plate.receiveShadow = true;
  scene.add(plate);

  // 面板印刷
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(BODY_W, BODY_D),
    new THREE.MeshBasicMaterial({ map: printTexture(trackLabels), transparent: true, depthWrite: false }),
  );
  print.rotation.x = -Math.PI / 2;
  print.position.set(BODY_CX, 0.042, BODY_CZ);
  scene.add(print);

  // pad 區凹槽（深色底，讓 pad 和縫隙的光比較明顯）
  const well = new THREE.Mesh(
    new RoundedBoxGeometry(8.2, 0.03, 8.2, 3, 0.012),
    new THREE.MeshStandardMaterial({ color: '#07080c', roughness: 0.8, metalness: 0.1 }),
  );
  well.position.set(0, 0.045, 0);
  well.receiveShadow = true;
  scene.add(well);

  // 角落的 master 旋鈕（裝飾）
  const knob = new THREE.Group();
  const knobBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.38, 0.32, 40),
    new THREE.MeshStandardMaterial({ color: '#2b2e3a', roughness: 0.4, metalness: 0.6 }),
  );
  knobBody.position.y = 0.2;
  knobBody.castShadow = true;
  const knobMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.02, 0.22),
    new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  );
  knobMark.position.set(0, 0.37, -0.15);
  knob.add(knobBody, knobMark);
  knob.position.set(STRIP, 0.04, STRIP);
  scene.add(knob);

  // ---- 64 顆 pad
  const padGeo = new RoundedBoxGeometry(PAD, PAD_H, PAD, 3, 0.075);
  const glowGeo = new THREE.PlaneGeometry(1.18, 1.18);
  const pads = [];
  for (let i = 0; i < 64; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: PAD_BASE.clone(),
      roughness: 0.55,
      metalness: 0,
      emissive: new THREE.Color(0, 0, 0),
    });
    mat.onBeforeCompile = padShader;
    mat.customProgramCacheKey = () => 'pad-v3';
    const mesh = new THREE.Mesh(padGeo, mat);
    mesh.position.set(padX(i), PAD_Y, padZ(i));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.idx = i;
    scene.add(mesh);

    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({
      map: glowMap, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(padX(i), 0.064, padZ(i));
    scene.add(glow);

    pads.push({
      mesh, mat, glow,
      owner: null,          // 'chifuyu' | 'teto' | null
      flash: 0,             // 落子 / 翻子瞬間的閃光
      press: 0, vel: 0,     // 按下的深度（彈簧）
      events: [],           // 排程中的換色 { at, owner, flash, kick }
      emissive: new THREE.Color(0, 0, 0),
    });
  }

  // ---- 16 顆軌道燈
  const ledGeo = new THREE.CylinderGeometry(0.2, 0.23, 0.12, 36);
  const leds = { chifuyu: [], teto: [] };
  for (const side of ['chifuyu', 'teto']) {
    for (let k = 0; k < 8; k++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#1d2029', roughness: 0.35, metalness: 0.1, emissive: new THREE.Color(0, 0, 0),
      });
      const mesh = new THREE.Mesh(ledGeo, mat);
      if (side === 'chifuyu') mesh.position.set(k - 3.5, 0.11, STRIP);
      else mesh.position.set(STRIP, 0.11, k - 3.5);
      mesh.castShadow = true;
      scene.add(mesh);
      const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({
        map: glowMap, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, color: COLORS[side],
      }));
      glow.rotation.x = -Math.PI / 2;
      glow.scale.setScalar(0.9);
      glow.position.set(mesh.position.x, 0.05, mesh.position.z);
      scene.add(glow);
      leds[side].push({ mesh, mat, glow, level: 0, preview: null, beat: 0 });
    }
  }

  // ---- 音樂輸入：每一軌實際出聲的時間（StudioAudio.activity）和整體頻譜（AnalyserNode）。
  // 沒接音樂時（或音訊引擎不支援）退回用 beat() 打拍子。
  const audioIn = {
    activity: null, analyser: null, freq: null, live: false,
    pulse: [],            // 哪幾軌出聲時讓搖頭燈閃（大鼓、軍鼓…），[side, k]
    vocal: [],            // 人聲軌，出聲時那一方的立繪張嘴，[side, k]
    theme: null,          // 主題曲狀態 themeState()；lyrics 歌詞（studio/song.js 的 THEME_LYRICS）
    lyrics: null,
    themeOn: false,       // 主題曲正在唱：16 軌全開（不看盤面），光柱、對嘴都照每一軌的音符
    corner: null,         // corner(side) → 佔角過門的音符表（StudioAudio.cornerPlan），五線譜特效用
    fired: { chifuyu: new Array(8).fill(-1), teto: new Array(8).fill(-1) },
    hit: { chifuyu: new Float32Array(8), teto: new Float32Array(8) },
    low: 0, level: 0,
  };

  // ---- 特效：落子的衝擊波和火花、佔角的五線譜（fx3d.js）
  const fx = createFx(scene, { colors: COLORS, body: BODY, floorY: -0.75, reducedMotion });
  let cornerFocus = false; // 搖頭燈正對著佔角的那一格，五線譜特效結束才放回去

  // ---- 後製：bloom 讓亮著的 pad 有光暈
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.35, 0.72);
  sanitizeBloomInput(bloom);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------------------------------------------------------------- 狀態

  const ui = {
    legal: new Set(),
    hintSide: 'chifuyu',
    hover: -1,
    pressed: -1,
    last: -1,
    thinking: null,
    balance: 0.5, // 千冬棋子比例
    flipPreview: new Set(), // 預提子提示：這步會翻掉的格子
  };
  const handlers = { hover: () => {}, pick: () => {} };

  // ---------------------------------------------------------------- 尺寸與鏡頭

  let width = 1, height = 1;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  let stage = null; // 舞台與角色在下面建立（要用到軌道燈狀態）
  let characters = null;

  // 畫質狀態：scale 是解析度倍率（會隨幀率自動調整），low 是關掉反光地板和灰塵
  const MAX_PIXELS = 2560 * 1440; // 高 DPI 大螢幕上最多畫這麼多像素，再多肉眼看不出差別、只會變慢
  const quality = { scale: 1, min: 0.6, ceiling: Infinity, low: false };
  function pixelRatio() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const budget = Math.sqrt(MAX_PIXELS / Math.max(1, width * height));
    return Math.max(0.5, Math.min(dpr, budget) * quality.scale);
  }

  function resize() {
    const r = container.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    const pr = pixelRatio();
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr); // composer 自己記一份像素比，不跟著改的話離屏緩衝還是原本的大小
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloom.resolution.set(width / 2, height / 2);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    crowd.layout(camera.aspect, camera.fov);
    const px = renderer.getPixelRatio();
    stage?.setSize(width * px, height * px);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // ---- 鏡頭：三種模式
  //   wide：舞台遠景（選角畫面、還沒開始）
  //   play：下棋用的俯角，微微偏向輪到的那一方
  //   end ：結束時推近到勝方（平手就拉遠看全場）
  const deg = THREE.MathUtils.degToRad;
  const PLAY = camOverride
    ? { elev: deg(camOverride.elev), target: new THREE.Vector3(BODY_CX, 0, BODY_CZ - 1.4 - camOverride.back) }
    : { elev: deg(42), target: new THREE.Vector3(BODY_CX, 0, BODY_CZ - 1.4) };
  const WIDE = { elev: deg(14), target: new THREE.Vector3(BODY_CX, 2.4, -4.2) };
  let camMode = 'wide';
  let endSide = null;
  let pickSide = null, pickFrame = null;
  let cam = null; // 目前的鏡頭參數，會慢慢追向目標

  // 找出剛好框住所有點的鏡頭距離：把點投影到畫面上檢查
  const fitCam = new THREE.PerspectiveCamera();
  const corner = new THREE.Vector3();
  let fitKey = '', fits = { play: 22, wide: 45 };
  let fitVersion = 0;
  function fitDist(points, elev, tgt, limX, limY) {
    fitCam.fov = camera.fov;
    fitCam.aspect = camera.aspect;
    fitCam.updateProjectionMatrix();
    for (let d = 8; d < 200; d *= 1.012) {
      fitCam.position.set(tgt.x, tgt.y + d * Math.sin(elev), tgt.z + d * Math.cos(elev));
      fitCam.lookAt(tgt);
      fitCam.updateMatrixWorld();
      let ok = true;
      for (const p of points) {
        corner.copy(p).project(fitCam);
        if (Math.abs(corner.x) > limX || corner.y > limY || corner.y < -limY) { ok = false; break; }
      }
      if (ok) return d;
    }
    return 200;
  }
  const boardCorners = [];
  for (const x of [BODY.x0, BODY.x1]) for (const z of [BODY.z0, BODY.z1]) for (const y of [-0.3, 0.5]) boardCorners.push(new THREE.Vector3(x, y, z));
  function getFits() {
    const key = `${width}x${height}:${fitVersion}`;
    if (key !== fitKey && characters && stage) {
      fitKey = key;
      // 下方要留給比數條，所以下緣多留一點
      fits = {
        play: fitDist([...boardCorners, ...characters.fitPoints(PLAY.elev, { feetOnly: staging.fit === 'board' }), ...(camOverride?.all ? stage.widePoints.slice(0, 4) : [])], PLAY.elev, PLAY.target, 0.94, 0.86),
        wide: fitDist([...boardCorners, ...stage.widePoints, ...characters.fitPoints(WIDE.elev)], WIDE.elev, WIDE.target, 0.97, 0.9),
      };
    }
    return fits;
  }

  function activeSide() {
    if (camMode === 'wide') return pickSide;
    return ui.thinking || (ui.legal.size ? ui.hintSide : null);
  }

  function cameraGoal() {
    if (camMode === 'wide' && pickFrame) {
      // 用兩個選角鍵的中心距離定鏡頭，並留出上方空間給動作和腳下倒影。
      const foot = characters.position('teto');
      const h = characters.focus('teto').h;
      const offset = Math.max(pickFrame.offset, Math.min(width * 0.32, pickFrame.room * 0.62));
      const scale = Math.min(offset / staging.offsetX, pickFrame.room / (h * 1.13));
      const dist = height / (2 * Math.tan(deg(camera.fov / 2)) * scale);
      const elev = WIDE.elev;
      const shift = ((pickFrame.room - height) / scale + h) * 0.5;
      return {
        elev, dist, tx: BODY_CX, ty: foot.y + shift * Math.cos(elev),
        tz: foot.z - shift * Math.sin(elev), yaw: 0,
      };
    }
    const f = getFits();
    if (camMode === 'play') {
      const side = activeSide();
      const lean = side === 'chifuyu' ? -1 : side === 'teto' ? 1 : 0;
      return { elev: PLAY.elev, dist: f.play, tx: PLAY.target.x + lean * 0.45, ty: PLAY.target.y, tz: PLAY.target.z, yaw: lean * 0.03 };
    }
    if (camMode === 'end' && endSide) {
      // 推近到勝方半身（大腿以上）；勝方放在自己那一側，畫面中間留給結果視窗
      const fc = characters.focus(endSide);
      const dir = endSide === 'chifuyu' ? -1 : 1;
      const dist = fc.h * 1.3;
      const viewW = 2 * dist * Math.tan(deg(camera.fov) / 2) * camera.aspect; // 那個距離畫面有多寬（窄螢幕就少偏一點，免得出框）
      const shift = Math.min(fc.h * 0.4, viewW * 0.26);
      return { elev: deg(8), dist, tx: fc.x - dir * shift, ty: fc.y + fc.h * 0.06, tz: fc.z, yaw: -dir * 0.12 };
    }
    return {
      elev: WIDE.elev, dist: camMode === 'end' ? f.wide * 0.85 : f.wide,
      tx: WIDE.target.x, ty: WIDE.target.y, tz: WIDE.target.z,
      yaw: reducedMotion ? 0 : Math.sin(clock * 0.15) * 0.07,
    };
  }

  function placeCamera(dt) {
    const g = cameraGoal();
    if (!cam || reducedMotion) cam = { ...g };
    else {
      const k = 1 - Math.exp(-dt * 1.9);
      for (const key of Object.keys(g)) cam[key] += (g[key] - cam[key]) * k;
    }
    // 滑鼠帶動的微微視差：最多左右約 6 度、上下約 3.5 度
    const steady = reducedMotion || camMode === 'wide';
    const yaw = cam.yaw + (steady ? 0 : pointer.sx * 0.1);
    const elev = cam.elev + (steady ? 0 : -pointer.sy * 0.06);
    camera.position.set(
      cam.tx + cam.dist * Math.cos(elev) * Math.sin(yaw),
      cam.ty + cam.dist * Math.sin(elev),
      cam.tz + cam.dist * Math.cos(elev) * Math.cos(yaw),
    );
    camera.lookAt(cam.tx, cam.ty, cam.tz);
  }

  // ---------------------------------------------------------------- 滑鼠 / 觸控

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const padMeshes = pads.map((p) => p.mesh);

  function pickAt(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(padMeshes, false)[0];
    return hit ? hit.object.userData.idx : -1;
  }

  function setHover(idx) {
    if (idx === ui.hover) return;
    ui.hover = idx;
    renderer.domElement.style.cursor = ui.legal.has(idx) ? 'pointer' : 'default';
    handlers.hover(idx);
  }

  const el = renderer.domElement;
  const mouse = { over: false, x: 0, y: 0 };

  // 視角跟著滑鼠：整個頁面都算，以視窗中心為原點；滑鼠離開視窗就慢慢回正
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    pointer.x = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth) * 2 - 1));
    pointer.y = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight) * 2 - 1));
  });
  document.documentElement.addEventListener('pointerleave', () => { pointer.x = pointer.y = 0; });
  window.addEventListener('blur', () => { pointer.x = pointer.y = 0; });

  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouse.over = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    setHover(pickAt(e.clientX, e.clientY));
  });
  el.addEventListener('pointerleave', () => {
    mouse.over = false;
    ui.pressed = -1;
    setHover(-1);
  });
  el.addEventListener('pointerdown', (e) => {
    const idx = pickAt(e.clientX, e.clientY);
    ui.pressed = ui.legal.has(idx) ? idx : -1;
    setHover(idx);
  });
  el.addEventListener('pointerup', (e) => {
    const idx = pickAt(e.clientX, e.clientY);
    const wasPressed = ui.pressed;
    ui.pressed = -1;
    if (idx >= 0 && idx === wasPressed) handlers.pick(idx);
    if (e.pointerType !== 'mouse') setHover(-1);
  });
  el.addEventListener('pointercancel', () => { ui.pressed = -1; });

  // ---------------------------------------------------------------- 每格的畫面更新

  const tmp = new THREE.Color();
  const tmp2 = new THREE.Color();
  let clock = 0;

  /** 這一軌現在有沒有在響：盤面開了這一軌，或主題曲正在唱（16 軌全開） */
  const trackOn = (side, k) => audioIn.themeOn || leds[side][k].level > 0;

  function updateAudio(dt) {
    for (const side of ['chifuyu', 'teto']) for (let k = 0; k < 8; k++) audioIn.hit[side][k] *= Math.exp(-dt * 9);
    const act = audioIn.activity ? audioIn.activity() : null;
    audioIn.live = !!act;
    const th = audioIn.theme ? audioIn.theme() : null;
    audioIn.themeOn = !!th && th.phase === 'playing';
    stage.setTheme(th);
    // LED 牆：主題曲前奏前的鋪陳就先打出歌名，唱完換回名字
    if (audioIn.lyrics && th && (th.phase === 'playing' || th.phase === 'build')) stage.setLyrics(lyricFrame(audioIn.lyrics, Math.max(0, th.pos)));
    else stage.setLyrics(null);
    if (act) {
      for (const side of ['chifuyu', 'teto']) {
        for (let k = 0; k < 8; k++) {
          const t = act[side][k];
          if (t < 0 || t === audioIn.fired[side][k]) continue;
          const since = act.now - t;
          if (since < 0) continue; // 已經排程、還沒出聲
          audioIn.fired[side][k] = t;
          if (since > 0.15 || !trackOn(side, k)) continue; // 太久以前（分頁剛切回來）或這軌沒開
          audioIn.hit[side][k] = 1;
          stage.hit(side, k);
          if (audioIn.pulse.some(([s, j]) => s === side && j === k)) { stage.pulse(); pools[side].beat = 1; }
          if (audioIn.vocal.some(([s, j]) => s === side && j === k)) characters.sing(side);
        }
      }
    }
    const an = audioIn.analyser ? audioIn.analyser() : null;
    let low = 0, level = 0, binHz = 0;
    if (an) {
      if (!audioIn.freq || audioIn.freq.length !== an.frequencyBinCount) audioIn.freq = new Uint8Array(an.frequencyBinCount);
      an.getByteFrequencyData(audioIn.freq);
      binHz = an.context.sampleRate / an.fftSize;
      const lowEnd = Math.max(2, Math.round(160 / binHz));
      const top = Math.min(400, audioIn.freq.length);
      let lo = 0, all = 0;
      for (let b = 1; b <= lowEnd; b++) lo += audioIn.freq[b];
      for (let b = 1; b < top; b++) all += audioIn.freq[b];
      low = lo / lowEnd / 255;
      level = all / (top - 1) / 255;
    }
    audioIn.low += (low - audioIn.low) * (1 - Math.exp(-dt * 10));
    audioIn.level += (level - audioIn.level) * (1 - Math.exp(-dt * 6));
    stage.setEnergy(audioIn.level, audioIn.low);
    stage.updateSpectrum(dt, an ? audioIn.freq : null, binHz);
  }

  function updatePads(dt) {
    const selected = ui.legal.has(ui.hover) ? ui.hover : -1;
    const hoverRow = selected >= 0 ? selected >> 3 : -1;
    const hoverCol = selected >= 0 ? selected & 7 : -1;
    const breathe = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 4.2);
    const hint = reducedMotion ? 0.20 : 0.20 + 0.028 * Math.sin(clock * 2.6);
    const nowMs = clock * 1000;

    for (let i = 0; i < 64; i++) {
      const p = pads[i];

      // 執行到時間的換色事件
      while (p.events.length && p.events[0].at <= nowMs) {
        const ev = p.events.shift();
        p.owner = ev.owner;
        p.flash = Math.max(p.flash, ev.flash);
        p.vel += ev.kick;
      }

      // 目標亮度與顏色
      let intensity = 0;
      const willFlip = p.owner && ui.flipPreview.has(i);
      if (willFlip) {
        // 預提子提示：在原本的顏色和玩家的顏色之間閃爍，表示這顆會被翻過來
        const m = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 9);
        tmp.copy(COLORS[p.owner]).lerp(COLORS[ui.hintSide], m);
        intensity = LIT * 0.85 + 0.25 * m;
      } else if (p.owner) {
        tmp.copy(COLORS[p.owner]);
        // 這顆 pad 所在的線（千冬看直行、テト看橫列）那一軌有開，就比較亮，而且跟著那一軌的音符跳
        const k8 = p.owner === 'chifuyu' ? (i & 7) : (i >> 3);
        const on = leds[p.owner][k8].level > 0;
        const pulse = on ? audioIn.hit[p.owner][k8] : 0;
        intensity = (on ? LIT : LIT * 0.72) + pulse * 0.3 + p.flash * 0.6 + (i === ui.last ? 0.12 + 0.15 * breathe : 0);
      } else if (ui.legal.has(i)) {
        // 提示沿用角色色背光，選中時加亮，仍低於最暗的實心棋子。
        tmp.copy(COLORS[ui.hintSide]);
        intensity = i === selected ? 0.39 : hint;
      } else if ((i >> 3) === hoverRow || (i & 7) === hoverCol) {
        tmp.copy(WHITE);
        intensity = 0.014;
      } else {
        tmp.setRGB(0, 0, 0);
      }
      if (p.flash > 0.01) tmp.lerp(WHITE, Math.min(0.45, p.flash * 0.35));
      tmp.multiplyScalar(intensity);

      // 平滑過渡
      const k = 1 - Math.exp(-dt * 14);
      p.emissive.lerp(tmp, k);
      p.mat.emissive.copy(p.emissive);
      tmp2.copy(PAD_BASE);
      if (p.owner) tmp2.lerp(COLORS[p.owner], 0.55);
      p.mat.color.lerp(tmp2, k);
      p.glow.material.color.copy(p.owner ? COLORS[p.owner] : (ui.legal.has(i) ? COLORS[ui.hintSide] : WHITE));
      p.glow.material.opacity = Math.min(0.95, (p.emissive.r + p.emissive.g + p.emissive.b) * (p.owner ? 0.16 : 0.35));

      p.flash *= Math.exp(-dt * 5);

      // 按壓彈簧：滑鼠按住時壓下去；事件給一個衝量
      // 會被翻的 pad 微微浮起來
      const hold = i === ui.pressed ? 0.075 : willFlip ? -0.028 : 0;
      const acc = -260 * (p.press - hold) - 18 * p.vel;
      p.vel += acc * dt;
      p.press += p.vel * dt;
      p.press = Math.max(-0.03, Math.min(0.12, p.press));
      p.mesh.position.y = PAD_Y - p.press;
    }
  }

  function updateLeds(dt) {
    const blink = reducedMotion ? 1 : (Math.sin(clock * 9) > 0 ? 1 : 0.25);
    const breathe = reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(clock * 5);
    for (const side of ['chifuyu', 'teto']) {
      leds[side].forEach((led, k) => {
        const hit = audioIn.hit[side][k];
        // 有音樂時照這一軌實際的音符閃；沒有時跟拍子
        let intensity = led.level > 0 ? (audioIn.live ? 0.75 + hit * 1.7 : 1.1 + led.beat * 1.1) : 0.06;
        if (led.preview === 'on') intensity = 0.3 + 0.6 * breathe;
        if (led.preview === 'off') intensity = 1.1 * blink;
        // AI 思考中：它那一排燈跑馬燈
        if (ui.thinking === side && !reducedMotion) {
          const pos = (clock * 10) % 10;
          const d = Math.abs(pos - k);
          intensity += Math.max(0, 1 - d) * 1.0;
        }
        tmp.copy(COLORS[side]).multiplyScalar(intensity);
        led.mat.emissive.lerp(tmp, 1 - Math.exp(-dt * 18));
        led.glow.material.opacity = Math.min(0.6, intensity * 0.18);
        const s = 1 + (audioIn.live ? hit * 0.3 : led.beat * 0.25);
        led.mesh.scale.set(1, s, 1);
        led.mesh.position.y = 0.11 + (s - 1) * 0.06;
        led.beat *= Math.exp(-dt * 7);
      });
    }
  }

  function updateAmbience(dt) {
    tmp.copy(COLORS.teto).lerp(COLORS.chifuyu, ui.balance);
    underglow.material.color.lerp(tmp, 1 - Math.exp(-dt * 2));
    underglow.material.opacity = 0.09 + audioIn.low * 0.1;
    const active = ui.thinking || (ui.legal.size ? ui.hintSide : null);
    for (const side of ['chifuyu', 'teto']) {
      const pool = pools[side];
      const goal = 0.12 + (side === active ? 0.12 : 0);
      pool.level += (goal - pool.level) * (1 - Math.exp(-dt * 3));
      pool.mesh.material.opacity = (pool.level + pool.beat * 0.07 + audioIn.low * 0.07) * theme.pool;
      pool.beat *= Math.exp(-dt * 6);
    }
    knob.rotation.y += dt * (ui.thinking ? 2.4 : 0.15);
  }

  // ---------------------------------------------------------------- 舞台與角色

  stage = createStage(scene, {
    center: { x: BODY_CX, z: BODY_CZ },
    colors: COLORS,
    isPlaying: trackOn,
    characterPos: (side) => characters.position(side),
    glowMap,
    reducedMotion,
    theme,
  });
  characters = createCharacters(scene, {
    center: { x: BODY_CX },
    colors: COLORS,
    glowMap,
    reducedMotion,
    onResize: () => { fitVersion++; },
    reflectionParent: stage.mirrorGroup,
    theme,
    staging,
  });
  resize();

  // 貼地的薄霧：被搖頭燈照亮；棋盤（機殼上表面四角）在畫面上的範圍外面留一圈不畫
  const haze = createHaze(scene, {
    cx: BODY_CX,
    floorY: -0.75,
    colors: COLORS,
    board: [[BODY.x0, BODY.z0], [BODY.x1, BODY.z0], [BODY.x1, BODY.z1], [BODY.x0, BODY.z1]].map(([x, z]) => new THREE.Vector3(x, 0.3, z)),
    reducedMotion,
  });

  // 畫質：一直量幀率。太慢先降解析度（每次 ×0.85，最低 0.6 倍），已經最低還是慢就關掉反光地板和灰塵、縮小陰影貼圖；
  // 很順的話慢慢升回去，但不會升回曾經太慢的那一級（免得來回跳）
  const perf = { sum: 0, n: 0, wait: 2.5 };
  function setLowQuality() {
    if (quality.low) return;
    quality.low = true;
    stage.setQuality('low');
    fx.setQuality('low');
    haze.setQuality('low');
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.map?.dispose();
    key.shadow.map = null;
  }
  function setScale(s) {
    quality.scale = Math.min(1, Math.max(quality.min, s));
    resize();
  }
  function trackQuality(raw) {
    if (forceLow || forceHigh || raw <= 0.002 || raw > 0.25) return; // 分頁切回來等長間隔不算
    perf.wait -= raw;
    if (perf.wait > 0) return; // 剛開始、剛改過畫質，先讓它穩定
    perf.sum += raw;
    perf.n++;
    if (perf.sum < 1) return; // 每量滿一秒判斷一次
    const avg = perf.sum / perf.n;
    perf.sum = 0;
    perf.n = 0;
    if (avg > 1 / 45) {
      if (quality.scale > quality.min + 0.01) {
        quality.ceiling = quality.scale;
        setScale(quality.scale * 0.85);
      } else setLowQuality();
      perf.wait = 1;
    } else if (avg < 1 / 90 && quality.scale < 1 && quality.scale / 0.85 < quality.ceiling - 0.01) {
      setScale(quality.scale / 0.85);
      perf.wait = 2;
    }
  }
  if (forceLow || softwareGL) {
    setLowQuality();
    setScale(quality.min);
  }
  if (softwareGL) console.warn(`[othello] 瀏覽器正在用軟體模擬 WebGL（${gpuName}），畫面會比較卡。請在瀏覽器設定開啟「使用硬體加速」。`);

  // ---------------------------------------------------------------- 主迴圈

  let last = performance.now();
  let raf = 0;
  let running = true;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const raw = (t - last) / 1000;
    const dt = Math.min(0.05, raw);
    last = t;
    clock += dt;
    trackQuality(raw);
    // 按住 pad 時視角先固定，放開才繼續跟著滑鼠
    if (ui.pressed < 0) {
      const follow = 1 - Math.exp(-dt * 3.5);
      pointer.sx += (pointer.x - pointer.sx) * follow;
      pointer.sy += (pointer.y - pointer.sy) * follow;
    }
    placeCamera(dt);
    // 鏡頭在動，滑鼠沒動也可能指到別顆 pad，所以每格重新判斷
    if (mouse.over) setHover(pickAt(mouse.x, mouse.y));
    updateAudio(dt);
    updatePads(dt);
    fx.update(dt);
    if (cornerFocus && fx.busyFor <= 0) { cornerFocus = false; stage.focus(null); }
    updateLeds(dt);
    updateAmbience(dt);
    const side = activeSide();
    stage.update(dt, clock, { activeSide: side, idle: camMode === 'wide', camera });
    haze.update(dt, camera, stage.spots, 0.9 + 0.5 * stage.themeLevel);
    characters.update(dt, clock, camera, { activeSide: side, spots: stage.spots, themeLevel: stage.themeLevel, selecting: camMode === 'wide', pointer });
    crowd.update(dt, clock, { energy: audioIn.low, idle: camMode === 'wide', chorus: stage.chorus });
    composer.render();
  }
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) { cancelAnimationFrame(raf); running = false; }
    else if (!document.hidden && !running) { last = performance.now(); running = true; raf = requestAnimationFrame(frame); }
  });

  // ---------------------------------------------------------------- 對外 API

  function updateBalance(board, sideOf) {
    let c = 0, t = 0;
    for (const v of board) {
      if (!v) continue;
      if (sideOf[v] === 'chifuyu') c++; else t++;
    }
    ui.balance = c + t ? c / (c + t) : 0.5;
  }

  return {
    kind: '3d',

    /** 直接同步整個棋盤（不播動畫）。 */
    setBoard(board, sideOf) {
      for (let i = 0; i < 64; i++) {
        const p = pads[i];
        p.events.length = 0;
        p.owner = board[i] ? sideOf[board[i]] : null;
        p.flash = 0;
      }
      ui.last = -1;
      updateBalance(board, sideOf);
      fx.clear();
      if (cornerFocus) { cornerFocus = false; stage.focus(null); }
    },

    /**
     * 落子動畫：該 pad 按下並閃光，翻子的光從落子點一圈圈往外擴散，衝擊波和火花（翻越多越多）。
     * 佔角另外有大光環、搖頭燈打向那一格、LED 牆打出 CORNER、沿兩條邊展開的五線譜（音符跟著佔角過門）。
     */
    playMove({ idx, side, flips, board, sideOf }) {
      const nowMs = clock * 1000;
      const p = pads[idx];
      p.events.length = 0;
      p.events.push({ at: nowMs, owner: side, flash: 1.4, kick: 2.4 });
      const row = idx >> 3, col = idx & 7;
      for (const f of flips) {
        const d = Math.max(Math.abs((f >> 3) - row), Math.abs((f & 7) - col));
        pads[f].events.push({ at: nowMs + 60 + d * 75, owner: side, flash: 1.0, kick: 1.3 });
        pads[f].events.sort((a, b) => a.at - b.at);
      }
      ui.last = idx;
      updateBalance(board, sideOf);
      characters.act(side);
      fx.place(idx, side, flips.length);
      if (CORNERS.includes(idx)) {
        // 引擎在 move 事件之後才排過門（game-core.play），所以五線譜下一格才去問音符表
        fx.corner(idx, side, () => (audioIn.corner ? audioIn.corner(side) : null));
        stage.focus(new THREE.Vector3(padX(idx), PAD_Y + PAD_H / 2, padZ(idx)), side);
        stage.flashWall(side, 1.8);
        cornerFocus = true;
      }
    },

    setLegal(moves, side) {
      ui.legal = new Set(moves);
      ui.hintSide = side;
      renderer.domElement.style.cursor = ui.legal.has(ui.hover) ? 'pointer' : 'default';
    },

    setLevels(levels) {
      for (const side of ['chifuyu', 'teto']) levels[side].forEach((v, k) => { leds[side][k].level = v; });
    },

    /** 預覽：哪些軌道燈會亮起（on）或熄滅（off）；傳 null 清除。 */
    previewLevels(next) {
      for (const side of ['chifuyu', 'teto']) {
        leds[side].forEach((led, k) => {
          if (!next) { led.preview = null; return; }
          const before = led.level > 0, after = next[side][k] > 0;
          led.preview = !before && after ? 'on' : before && !after ? 'off' : null;
        });
      }
    },

    /** 預提子提示：標出這步會翻掉的格子；傳 null 清除。 */
    previewFlips(flips) {
      ui.flipPreview = new Set(flips || []);
    },

    beat() {
      if (!audioIn.live) {
        for (const side of ['chifuyu', 'teto']) {
          leds[side].forEach((led) => { if (led.level > 0) led.beat = 1; });
          if (!reducedMotion && leds[side].some((led) => led.level > 0)) pools[side].beat = 1;
        }
      }
      // 有音樂時光柱照音符跳；搖頭燈只有在鼓都沒開的時候才跟拍子
      const drumsOn = audioIn.pulse.some(([s, k]) => leds[s][k].level > 0);
      stage.beat({ columns: !audioIn.live, heads: !audioIn.live || !drumsOn });
      characters.beat();
      crowd.beat();
    },

    /**
     * 接上音樂引擎：activity() → { now, chifuyu:[8], teto:[8] }（每一軌最後一個音的 AudioContext 時間），
     * analyser() → AnalyserNode；pulse：哪幾軌出聲時讓搖頭燈閃，例 [['teto', 1]]；
     * vocal：人聲軌，出聲時那一方的立繪對嘴，例 [['chifuyu', 0]]；
     * theme() → 主題曲狀態（StudioAudio.themeState），lyrics：主題曲歌詞，唱的時候顯示在 LED 牆上；
     * corner(side) → 佔角過門的音符表（StudioAudio.cornerPlan），佔角的五線譜照著排音符。
     */
    attachAudio({ activity, analyser, pulse = [], vocal = [], theme, lyrics, corner } = {}) {
      audioIn.activity = typeof activity === 'function' ? activity : null;
      audioIn.analyser = typeof analyser === 'function' ? analyser : null;
      audioIn.pulse = pulse;
      audioIn.vocal = vocal;
      audioIn.theme = typeof theme === 'function' ? theme : null;
      audioIn.lyrics = Array.isArray(lyrics) ? lyrics : null;
      audioIn.corner = typeof corner === 'function' ? corner : null;
    },

    setPickFrame(frame) { pickFrame = frame; },
    selectSide(side, pose = false) {
      pickSide = side;
      characters.select(pose ? side : null);
    },
    /** 鏡頭模式：'wide'（舞台遠景）或 'play'（下棋）；會清掉結束畫面的狀態。 */
    setCameraMode(mode) {
      camMode = mode;
      characters.select(null);
      endSide = null;
      stage.setEnding(undefined);
      characters.setEnding(undefined);
    },

    /** 遊戲結束：winner 為 'chifuyu' | 'teto' | null（平手）。鏡頭拉遠、燈光轉向勝方。 */
    setEnding(winner) {
      camMode = 'end';
      endSide = winner;
      stage.setEnding(winner);
      characters.setEnding(winner);
    },

    setThinking(side) { ui.thinking = side; },
    // 方向鍵接手時，停在原地的游標不應在下一幀又把選取位置改回去。
    setFocus(idx) { mouse.over = false; ui.hover = idx; },
    get hover() { return ui.hover; },
    /** 除錯用（console 可以看 renderer 狀態） */
    get debug() { return { renderer, scene, camera, stage, composer, characters, fx, haze, gpu: gpuName, softwareGL, quality: { ...quality, pixelRatio: renderer.getPixelRatio() } }; },
    onHover(fn) { handlers.hover = fn; },
    onPick(fn) { handlers.pick = fn; },

    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stage.dispose();
      fx.dispose();
      haze.dispose();
      characters.dispose();
      crowd.dispose();
      renderer.dispose();
      el.remove();
    },
  };
}
