/*
 * 舞台煙霧：貼著地板的一層薄霧。
 *
 * 做法：幾片直立的半透明板子（前後錯開，鏡頭一動就有視差），用雜訊畫出慢慢飄的霧，越靠地板越濃、往上淡掉。
 * 平常只是很淡的藍（左）→ 紫 → 紅（右），把畫面裡「全黑」和「霓虹」之間的中間調補起來；
 * 搖頭燈、追蹤燈打在地上的地方附近，霧會被照亮成燈的顏色，光束才像是穿過煙霧打下來。
 *
 * 界線：霧一定要比棋盤暗、比棋盤糊。棋盤在畫面上的範圍再往外留一圈完全不畫（每格把棋盤四角投影到畫面上算），
 * 側邊的兩片在控制器左右兩邊也空出來，只在角色那一帶。
 */
import * as THREE from 'three';

const MAX_LIGHTS = 14;

const hazeShader = {
  vertexShader: /* glsl */ `
    varying vec3 vW;
    varying vec2 vUv;
    varying vec4 vClip;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz;
      vClip = projectionMatrix * viewMatrix * wp;
      gl_Position = vClip;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uLevel;      // 整體亮度（主題曲時變亮）
    uniform float uFloor;
    uniform float uHeight;     // 霧多高
    uniform float uCx;         // 控制器中心 x
    uniform float uGap;        // 側邊的板子：離中心這麼近的地方不畫（< 0 = 不空）
    uniform float uSeed;
    uniform float uFlat;       // 1 = 平鋪在地上的那一層（雜訊用 x、z）
    uniform float uAspect;
    uniform float uPad;        // 棋盤外面留多寬的乾淨暗區（畫面高度的比例 × 2）
    uniform vec3 uLeft;
    uniform vec3 uRight;
    uniform vec3 uLightPos[${MAX_LIGHTS}];
    uniform vec3 uLightCol[${MAX_LIGHTS}];
    uniform vec2 uBoard[4];    // 棋盤四角在畫面上的位置（x 已乘上寬高比），逆時針
    varying vec3 vW;
    varying vec2 vUv;
    varying vec4 vClip;

    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z);
    }
    float fbm(vec3 p) {
      float s = 0.5 * noise(p);
      s += 0.3 * noise(p * 2.03 + 7.1);
      s += 0.2 * noise(p * 4.11 + 3.7);
      return s;
    }
    // 到棋盤四邊形的距離（裡面是負的）
    float edgeD(vec2 p, vec2 a, vec2 b) {
      vec2 e = b - a;
      return dot(p - a, normalize(vec2(e.y, -e.x)));
    }
    float boardD(vec2 p) {
      float d = edgeD(p, uBoard[0], uBoard[1]);
      d = max(d, edgeD(p, uBoard[1], uBoard[2]));
      d = max(d, edgeD(p, uBoard[2], uBoard[3]));
      d = max(d, edgeD(p, uBoard[3], uBoard[0]));
      return d;
    }

    void main() {
      bool isFlat = uFlat > 0.5;
      float h = isFlat ? 0.0 : (vW.y - uFloor) / uHeight;
      if (h > 1.0) discard;
      vec2 ndc = vClip.xy / vClip.w;
      float clear = smoothstep(uPad, uPad + 0.16, boardD(vec2(ndc.x * uAspect, ndc.y)));
      float gap = uGap < 0.0 ? 1.0 : smoothstep(uGap, uGap + 2.2, abs(vW.x - uCx));
      float ends = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
      if (isFlat) ends *= smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
      float mask = clear * gap * ends;
      if (mask < 0.003) discard;

      // 霧：往右飄、慢慢往上翻；越靠地板越濃（貼地那一點點淡進來，看不出板子插在地上）
      // 橫向拉長（一層一層貼地的霧），再用一層雜訊把它扭成一絲一絲
      vec3 q = vec3(vW.x * 0.3 + uSeed - uTime * 0.05, (isFlat ? vW.z * 0.6 : vW.y * 1.1) - uTime * 0.04, uTime * 0.035 + uSeed);
      vec3 warp = vec3(fbm(q * 0.6 + 4.0), fbm(q * 0.6 + 9.0), 0.0) - 0.5;
      float n = fbm(q + warp * 1.6);
      // 直立的板子：貼地那段慢慢淡進來（不然看得出板子插在地上的那條線）、往上淡掉
      float vert = isFlat ? 1.0 : smoothstep(0.0, 0.22, h) * pow(1.0 - h, 1.5);
      float dens = vert * (0.25 + smoothstep(0.3, 0.75, n));

      // 底色：左藍右紅，中間偏紫，很淡，飽和度壓低（不跟棋子的藍紅搶）；再墊一點點中性的灰紫，補中間調
      vec3 side = mix(uLeft, uRight, smoothstep(uCx - 10.0, uCx + 10.0, vW.x));
      vec3 col = mix(side, vec3(dot(side, vec3(0.3, 0.45, 0.25))) * vec3(0.9, 0.9, 1.15), 0.38) * 0.07 + vec3(0.022, 0.02, 0.031);
      // 燈打在地上的地方照亮旁邊的霧（越高越少）
      float lift = exp(-max(vW.y - uFloor, 0.0) * 0.7);
      for (int i = 0; i < ${MAX_LIGHTS}; i++) {
        vec3 L = uLightPos[i];
        vec2 dd = vec2(vW.x - L.x, (vW.z - L.z) * 0.8);
        col += uLightCol[i] * exp(-dot(dd, dd) / 7.0) * lift;
      }
      col = mix(col, vec3(dot(col, vec3(0.3, 0.45, 0.25))), 0.22);
      gl_FragColor = vec4(col * dens * mask * uLevel, 1.0);
    }`,
};

/**
 * @param {THREE.Scene} scene
 * @param {object} o
 * @param {number} o.cx        控制器中心 x
 * @param {number} o.floorY
 * @param {{chifuyu: THREE.Color, teto: THREE.Color}} o.colors
 * @param {THREE.Vector3[]} o.board   棋盤上表面四角（世界座標，繞一圈的順序）
 * @param {boolean} o.reducedMotion
 */
export function createHaze(scene, { cx, floorY, colors, board, reducedMotion }) {
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  const lightPos = Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3(0, -100, 0));
  const lightCol = Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0, 0, 0));
  const boardNdc = Array.from({ length: 4 }, () => new THREE.Vector2());
  const shared = {
    uTime: { value: 0 },
    uLevel: { value: 1 },
    uFloor: { value: floorY },
    uCx: { value: cx },
    uAspect: { value: 1 },
    uPad: { value: 0.07 },
    uLeft: { value: colors.chifuyu.clone() },
    uRight: { value: colors.teto.clone() },
    uLightPos: { value: lightPos },
    uLightCol: { value: lightCol },
    uBoard: { value: boardNdc },
  };

  // 直立的三片：牆下台座前一片（整條），角色後面、角色前面各一片（控制器兩旁空出來）；
  // 再加一層平鋪在地上的（從上往下看的鏡頭，地板才會整片罩著一層霧，不只是一條一條）
  const SHEETS = [
    { z: -6.25, half: 22, height: 3.2, gap: -1, seed: 0.0, level: 1.0 },
    { z: -2.0, half: 21, height: 2.7, gap: 6.4, seed: 3.3, level: 0.9 },
    { z: 2.9, half: 21, height: 2.1, gap: 7.0, seed: 7.7, level: 0.7 },
    { flat: true, z0: -6.4, z1: 6.6, half: 21, height: 1, gap: 6.2, seed: 5.1, level: 0.55 },
  ];
  const group = new THREE.Group();
  const mats = SHEETS.map((s) => {
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uHeight: { value: s.height },
        uGap: { value: s.gap },
        uSeed: { value: s.seed },
        uFlat: { value: s.flat ? 1 : 0 },
        uLevel: { value: s.level },
      },
      vertexShader: hazeShader.vertexShader,
      fragmentShader: hazeShader.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    let mesh;
    if (s.flat) {
      const geo = keep(new THREE.PlaneGeometry(s.half * 2, s.z1 - s.z0, 1, 1));
      geo.rotateX(-Math.PI / 2); // uv.y 從前面（靠鏡頭）往後
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, floorY + 0.03, (s.z0 + s.z1) / 2);
    } else {
      const geo = keep(new THREE.PlaneGeometry(s.half * 2, s.height, 1, 1));
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, floorY + s.height / 2, s.z);
    }
    mesh.renderOrder = 2; // 在地板光斑之後、光束之前
    group.add(mesh);
    return { mat, base: s.level };
  });
  scene.add(group);

  const tmp = new THREE.Vector3();
  let t = 0;

  /**
   * @param {number} dt
   * @param {THREE.Camera} camera
   * @param {{pos: THREE.Vector3, color: THREE.Color, k: number}[]} lights  燈打在地上的位置、顏色、強度
   * @param {number} level  整體亮度倍率（主題曲時 > 1）
   */
  function update(dt, camera, lights, level = 1) {
    if (!group.visible) return;
    t += reducedMotion ? 0 : dt;
    shared.uTime.value = t;
    shared.uAspect.value = camera.aspect;
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const L = lights[i];
      if (L && L.k > 0) { lightPos[i].copy(L.pos); lightCol[i].copy(L.color).multiplyScalar(L.k); }
      else lightCol[i].setRGB(0, 0, 0);
    }
    // 棋盤四角投影到畫面上；繞的方向要是逆時針（裡面才是負的）
    camera.updateMatrixWorld();
    board.forEach((p, i) => {
      tmp.copy(p).project(camera);
      boardNdc[i].set(tmp.x * camera.aspect, tmp.y);
    });
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const a = boardNdc[i], b = boardNdc[(i + 1) % 4];
      area += a.x * b.y - b.x * a.y;
    }
    if (area < 0) boardNdc.reverse();
    for (const m of mats) m.mat.uniforms.uLevel.value = m.base * level;
  }

  return {
    update,
    setQuality(q) { group.visible = q !== 'low'; },
    debug: { group },
    dispose() {
      scene.remove(group);
      disposables.forEach((d) => d.dispose && d.dispose());
    },
  };
}
