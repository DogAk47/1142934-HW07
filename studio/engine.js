/*
 * 千冬 × テト 混音台（Claude 版）— 音訊引擎
 * 一般 <script> 載入（file:// 可用），依序：samples-data.js → song.js → engine.js。
 * 掛在 window.StudioAudio；介面和 CODEX_BRIEF.md 的 GameAudio 規格相同，可以直接替換。
 * 若頁面上還沒有 window.GameAudio，也會掛一份過去。
 *
 * 訊號流程：取樣 voice → 音軌（高通、低通、飽和、聲像、推桿、側鏈壓縮）
 *          → 鼓組匯流排（壓縮）／音樂匯流排 → 主輸出（膠水壓縮、限幅、軟削波）
 *          另有殘響（程式產生的脈衝響應）與附點八分音符的乒乓延遲兩條送出。
 */
(function () {
  'use strict';

  const SONG = window.STUDIO_SONG;
  const SAMPLES = window.STUDIO_SAMPLES;
  if (!SONG || !SAMPLES) throw new Error('StudioAudio：請先載入 samples-data.js 與 song.js');

  const SIDES = ['chifuyu', 'teto'];
  const STEP = 60 / SONG.bpm / 4;          // 十六分音符長度（秒）
  const BEAT = STEP * 4;
  const LOOP = SONG.steps;                  // 128 格
  const LOOKAHEAD = 0.16;                   // 往前排程的時間
  const SWEEP_LO = 10;                      // 主題曲鋪陳的高通掃頻：平常的位置（Hz）
  const SWEEP_HI = 700;                     // 鋪陳最後一拍前掃到這裡
  const TICK_MS = 25;

  const db = (x) => 10 ** (x / 20);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  /** 力度 → 增益：v=1 為 0 dB，v=0.5 約 −10 dB，v=0.3 約 −16 dB */
  const velGain = (v) => db(-26 * (1 - clamp(v, 0, 1)) ** 1.3);
  /** 推桿：0–1 的 level 轉成增益（平方曲線，接近聽感的音量變化） */
  const levelCurve = (l) => (l <= 0 ? 0 : clamp(l, 0, 1) ** 2);

  // ───────── 取樣表 ─────────

  const PITCHED = ['piano', 'rhodes', 'wurli', 'bass', 'gtr', 'cgtr', 'pizz', 'strings', 'voxs', 'voxl'];
  /** 每種樂器的發聲參數：release 釋音秒數、attack 起音、layer 力度分層門檻 */
  const INST = {
    piano: { release: 0.28, layerAt: 0.62 },
    rhodes: { release: 0.32, layerAt: 0.6 },
    wurli: { release: 0.12, layerAt: 0.7, layers: ['mp', 'f'] },
    bass: { release: 0.05, layerAt: 0.7, hold: 0.92 },
    gtr: { release: 0.03, rr: true },
    cgtr: { release: 0.35 },
    pizz: { release: 0.2, ring: true },
    strings: { attack: 0.02, release: 0.55 },
    voxs: { attack: 0.004, release: 0.05, rr: true, ring: true },
    voxl: { attack: 0.035, release: 0.14 },
    drums: { ring: true },
  };

  function buildZones() {
    const zones = {};
    for (const [key, m] of Object.entries(SAMPLES.meta)) {
      const inst = key.split('-')[0];
      if (!PITCHED.includes(inst)) continue;
      const layer = /-(v2|f|r2)$/.test(key) ? 2 : 1;
      (zones[inst] ||= []).push({ key, root: m.root, tune: m.tune || 0, layer });
    }
    return zones;
  }
  const ZONES = buildZones();

  /** 找最接近的取樣；同距離時選根音較高的（往下移調比較自然） */
  function pickZone(inst, note, vel, rrCount) {
    const spec = INST[inst] || {};
    let list = ZONES[inst];
    if (!list) return null;
    if (spec.rr) {
      const want = (rrCount % 2) + 1;
      const sub = list.filter((z) => z.layer === want);
      if (sub.length) list = sub;
    } else if (spec.layerAt != null) {
      const want = vel >= spec.layerAt ? 2 : 1;
      const sub = list.filter((z) => z.layer === want);
      if (sub.length) list = sub;
    }
    let best = null;
    let bestD = Infinity;
    for (const z of list) {
      const d = Math.abs(note - z.root) - (z.root >= note ? 0.1 : 0);
      if (d < bestD) { bestD = d; best = z; }
    }
    return best;
  }

  /**
   * 鼓件：取樣 key 是 <鼓件>-v<力度層>-r<輪替> 或 <鼓件>-r<輪替>。
   * 力度 ≥ 0.62 用強的那層；同一層內輪流換不同的錄音（round robin），連打才不會像機關槍。
   * 別名把曲譜裡的輕重寫法對到同一組取樣，[鼓件, 挑層用的力度]。
   */
  const DRUM_ALIAS = { 'kick-soft': ['kick', 0.4], 'snare-mid': ['snare', 0.4], 'snare-rim': ['snare', 1] };
  function buildDrums() {
    const out = {};
    for (const key of Object.keys(SAMPLES.meta)) {
      const m = key.match(/^([a-z]+(?:-[a-z]+)*)-(?:v([12])-)?r\d+$/);
      if (!m) continue;
      (out[m[1]] ||= { 1: [], 2: [] })[m[2] || 1].push(key);
    }
    return out;
  }
  const DRUMS = buildDrums();
  function drumKey(name, vel, rr) {
    const [base, layerVel] = DRUM_ALIAS[name] || [name, vel];
    const d = DRUMS[base];
    if (!d) return name;
    const want = layerVel >= 0.62 ? 2 : 1;
    const list = d[want].length ? d[want] : d[3 - want];
    return list[rr % list.length];
  }

  async function decodeAll(ctx, onProgress) {
    const keys = Object.keys(SAMPLES.data);
    const loops = SAMPLES.loops || {};
    const loopKeys = Object.keys(loops);
    const total = keys.length + loopKeys.length;
    let done = 0;
    const toBuf = (b64) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    };
    const out = { samples: {}, loops: {} };
    const tick = () => onProgress && onProgress(++done / total);
    await Promise.all(keys.map(async (k) => {
      out.samples[k] = await ctx.decodeAudioData(toBuf(SAMPLES.data[k]));
      tick();
    }));
    await Promise.all(loopKeys.map(async (k) => {
      const buf = await ctx.decodeAudioData(toBuf(loops[k]));
      out.loops[k] = k.startsWith('theme-') ? buf : fitLoop(ctx, buf, k); // 主題曲的人聲只播一次，照原長
      tick();
    }));
    return out;
  }

  /** 方案 B 的整段音檔：長度不對就裁切或補靜音（印警告，不中斷） */
  function fitLoop(ctx, buf, name) {
    const want = Math.round(LOOP * STEP * buf.sampleRate);
    if (Math.abs(buf.length - want) <= buf.sampleRate * 0.01) return buf;
    console.warn(`StudioAudio：${name} 長度 ${(buf.length / buf.sampleRate).toFixed(2)} s，應為 ${(want / buf.sampleRate).toFixed(2)} s，已自動${buf.length > want ? '裁切' : '補靜音'}`);
    const out = ctx.createBuffer(buf.numberOfChannels, want, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(0, want), c);
    return out;
  }

  // ───────── 效果 ─────────

  /** 程式產生的殘響脈衝響應：去相關的雜訊 × 指數衰減，越後面高頻越暗（模擬空氣吸收） */
  function makeImpulse(ctx, seconds = 2.3, rt60 = 1.8) {
    const sr = ctx.sampleRate;
    const len = Math.round(seconds * sr);
    const pre = Math.round(0.016 * sr);
    const ir = ctx.createBuffer(2, len, sr);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / sr;
        const env = 10 ** ((-3 * t) / rt60);
        const k = 0.55 - 0.45 * Math.min(1, t / seconds); // 低通係數隨時間變小
        lp += k * (rnd() - lp);
        d[i] = lp * env;
      }
      // 早期反射
      [0.011, 0.019, 0.027, 0.036, 0.047].forEach((tap, j) => {
        const i = pre + Math.round((tap + c * 0.0023) * sr);
        if (i < len) d[i] += (j % 2 ? -0.5 : 0.6) * (1 - j * 0.12);
      });
    }
    return ir;
  }

  function softClipCurve(n = 2048, drive = 1.15) {
    const c = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = (Math.tanh(drive * x) / norm) * 0.96;
    }
    return c;
  }

  /** 808 的輕微不對稱飽和：參數依「ブレインロット」開頭量到的泛音擬合（第 2 泛音 −21 dB、第 3 泛音 −34 dB） */
  function curve808(n = 2048) {
    const c = new Float32Array(n);
    const k = 0.6, b = 0.58, off = Math.tanh(k * b);
    const top = Math.max(Math.abs(Math.tanh(k * (1 + b)) - off), Math.abs(Math.tanh(k * (b - 1)) - off));
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = (Math.tanh(k * (x + b)) - off) / top;
    }
    return c;
  }

  function driveCurve(amount, n = 1024) {
    const c = new Float32Array(n);
    const k = 1 + amount * 6;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    return c;
  }

  // ───────── 混音台（可接即時或離線的 AudioContext） ─────────

  function createRig(ctx, bufs) {
    const lfos = [];
    const master = ctx.createGain();
    // 主輸出等化：對照參考曲的頻譜，收一點 350 Hz 的悶、補一點 3 kHz 臨場感和 9 kHz 以上的空氣感
    const mEq = [[350, -2.5, 0.8, 'peaking'], [2500, -1.5, 0.8, 'peaking'], [9000, 2.5, 0.7, 'highshelf']].map(([f, g, q, type]) => {
      const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = q; return b;
    });
    // 膠水壓縮放輕一點，保留鼓的起音（參考曲的峰均比約 10–13 dB）
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -15; glue.ratio.value = 1.8; glue.knee.value = 10;
    glue.attack.value = 0.02; glue.release.value = 0.25;
    const makeup = ctx.createGain();
    makeup.gain.value = db(1.5);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.2; limiter.ratio.value = 20; limiter.knee.value = 0;
    limiter.attack.value = 0.001; limiter.release.value = 0.06;
    const clip = ctx.createWaveShaper();
    clip.curve = softClipCurve();
    clip.oversample = '2x';
    const volume = ctx.createGain();
    volume.gain.value = 0.85;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    master.connect(mEq[0]).connect(mEq[1]).connect(mEq[2]).connect(glue).connect(makeup).connect(limiter).connect(clip).connect(volume).connect(analyser).connect(ctx.destination);

    const music = ctx.createGain();
    music.connect(master);
    const drums = ctx.createGain();
    const drumComp = ctx.createDynamicsCompressor();
    drumComp.threshold.value = -14; drumComp.ratio.value = 3; drumComp.knee.value = 6;
    drumComp.attack.value = 0.006; drumComp.release.value = 0.12;
    drums.connect(drumComp).connect(master);
    // 主題曲鋪陳用的高通掃頻：只接 16 軌和底層（落子音效、過門、鋪陳音效不經過），平常停在 10 Hz 等於沒作用
    const sweepOf = (dest) => {
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = SWEEP_LO; f.Q.value = 0.8;
      f.connect(dest); return f;
    };
    const sweepM = sweepOf(music);
    const sweepD = sweepOf(drums);

    // 殘響
    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx);
    const revIn = ctx.createGain();
    const revHp = ctx.createBiquadFilter();
    revHp.type = 'highpass'; revHp.frequency.value = 280;
    const revOut = ctx.createGain();
    revOut.gain.value = db(-4);
    revIn.connect(revHp).connect(reverb).connect(revOut).connect(master);

    // 乒乓延遲（附點八分音符）
    const dlyIn = ctx.createGain();
    const dHp = ctx.createBiquadFilter(); dHp.type = 'highpass'; dHp.frequency.value = 350;
    const dLp = ctx.createBiquadFilter(); dLp.type = 'lowpass'; dLp.frequency.value = 3800;
    const dA = ctx.createDelay(2); dA.delayTime.value = STEP * 3;
    const dB = ctx.createDelay(2); dB.delayTime.value = STEP * 3;
    const fbA = ctx.createGain(); fbA.gain.value = 0.34;
    const fbB = ctx.createGain(); fbB.gain.value = 0.34;
    const panA = ctx.createStereoPanner(); panA.pan.value = -0.7;
    const panB = ctx.createStereoPanner(); panB.pan.value = 0.7;
    const dlyOut = ctx.createGain(); dlyOut.gain.value = db(-6);
    dlyIn.connect(dHp).connect(dLp).connect(dA);
    dA.connect(panA).connect(dlyOut);
    dA.connect(fbA).connect(dB);
    dB.connect(panB).connect(dlyOut);
    dB.connect(fbB).connect(dA);
    dlyOut.connect(master);
    dlyOut.connect(revIn);

    function channel(mix = {}, busName, viaSweep = false) {
      const input = ctx.createGain();
      let node = input;
      if (mix.hp) {
        const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = mix.hp; f.Q.value = 0.6;
        node = node.connect(f);
      }
      if (mix.lp) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = mix.lp; f.Q.value = 0.5;
        node = node.connect(f);
      }
      // 等化：[頻率, 增益 dB, Q]；低於 150 Hz 用低架、高於 5 kHz 用高架，其餘用峰值
      for (const [freq, gain, q] of mix.eq || []) {
        const f = ctx.createBiquadFilter();
        f.type = freq <= 150 ? 'lowshelf' : freq >= 5000 ? 'highshelf' : 'peaking';
        f.frequency.value = freq; f.gain.value = gain; f.Q.value = q || 0.9;
        node = node.connect(f);
      }
      if (mix.drive) {
        const ws = ctx.createWaveShaper(); ws.curve = driveCurve(mix.drive); ws.oversample = '2x';
        const pre = ctx.createGain(); pre.gain.value = 0.9;
        const post = ctx.createGain(); post.gain.value = 0.85;
        node = node.connect(pre).connect(ws).connect(post);
      }
      const pan = ctx.createStereoPanner();
      pan.pan.value = mix.pan || 0;
      node = node.connect(pan);
      if (mix.autopan) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 1 / (BEAT * 2);
        const depth = ctx.createGain(); depth.gain.value = mix.autopan;
        lfo.connect(depth).connect(pan.pan);
        lfo.start();
        lfos.push(lfo);
      }
      const fader = ctx.createGain();
      fader.gain.value = 0;
      const duck = ctx.createGain();
      node.connect(fader).connect(duck).connect(busName === 'drums' ? (viaSweep ? sweepD : drums) : (viaSweep ? sweepM : music));
      // 低頻補強層走另一條：只過 120 Hz 低通，不經過音軌的高通與飽和
      let subIn = null;
      if (mix.sub) {
        subIn = ctx.createGain(); subIn.gain.value = db(mix.sub);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 120; lp.Q.value = 0.7;
        subIn.connect(lp).connect(fader);
      }
      const rev = ctx.createGain(); rev.gain.value = mix.rev || 0;
      const dly = ctx.createGain(); dly.gain.value = mix.dly || 0;
      if (mix.rev) duck.connect(rev).connect(revIn);
      if (mix.dly) duck.connect(dly).connect(dlyIn);
      return { input, subIn, fader, duck, mix, base: db(mix.gain || 0), level: 0, lastNote: -1, rr: 0, voices: 0 };
    }

    const chans = {};
    for (const side of SIDES) {
      chans[side] = SONG.tracks[side].map((t) => Object.assign(channel(t.mix, t.bus, true), { track: t }));
    }
    const bed = channel(SONG.bed.mix, undefined, true);
    bed.fader.gain.value = bed.base;
    const bedDrums = channel({ gain: -12, hp: 30, rev: 0.08 }, 'drums', true);
    bedDrums.fader.gain.value = bedDrums.base;
    const sfx = { chifuyu: channel({ gain: -7, pan: 0.15, hp: 200, rev: 0.3, dly: 0.18 }), teto: channel({ gain: -7, pan: -0.15, hp: 120, rev: 0.18, dly: 0.1 }) };
    const fx = channel({ gain: -4, rev: 0.25, sub: -4 });
    const fxDrums = channel({ gain: -6, rev: 0.12 }, 'drums');
    for (const c of [sfx.chifuyu, sfx.teto, fx, fxDrums]) c.fader.gain.value = c.base;
    const duckers = [...SIDES.flatMap((s) => chans[s]), bed].filter((c) => c.mix.duck);

    /** 播一個音。inst 為 'drums' 時 n 是鼓件名稱，否則是 MIDI 音高 */
    function play(ch, inst, e, t, opts = {}) {
      const spec = INST[inst] || {};
      let buf;
      let rate = 1;
      if (inst === 'drums') {
        buf = bufs.samples[drumKey(e.n, e.v, ch.rr++)];
      } else {
        const z = pickZone(inst, e.n, e.v, ch.rr++);
        if (!z) return null;
        buf = bufs.samples[z.key];
        const jitter = (Math.random() - 0.5) * 6; // ±3 cents，避免每顆都一模一樣
        rate = 2 ** ((e.n - z.root) / 12 - (z.tune - jitter) / 1200);
      }
      if (!buf) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      if (e.slide) {
        // 滑音：slideAt 秒後開始，slideT 秒內滑 slide 個半音（取樣播放速度一起變，人聲會帶出「卡通感」）
        const t0 = t + (e.slideAt || 0);
        src.playbackRate.setValueAtTime(rate, t0);
        src.playbackRate.exponentialRampToValueAtTime(rate * 2 ** (e.slide / 12), t0 + (e.slideT || 0.12));
      }
      const env = ctx.createGain();
      const peak = velGain(e.v) * (opts.gain ?? 1) * db((Math.random() - 0.5) * 0.8);
      const attack = opts.attack ?? spec.attack ?? 0.002;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(peak, t + attack);
      let out = env;
      if (opts.lowpass) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.lowpass;
        env.connect(f); out = f;
      }
      if (opts.pan != null) {
        const p = ctx.createStereoPanner(); p.pan.value = opts.pan;
        out.connect(p); out = p;
      }
      src.connect(env);
      out.connect(ch.input);
      const natural = buf.duration / rate;
      let end;
      if (spec.ring && opts.hold == null) {
        end = t + natural;
      } else {
        const hold = opts.hold ?? Math.max(0.03, e.l * STEP * (spec.hold ?? 1));
        const rel = opts.release ?? spec.release ?? 0.1;
        const offAt = Math.min(t + hold, t + natural);
        env.gain.setValueAtTime(peak, Math.max(t + attack, offAt));
        env.gain.setTargetAtTime(0, Math.max(t + attack, offAt), rel / 4);
        end = Math.min(t + natural, offAt + rel * 1.5);
      }
      src.start(t);
      src.stop(end + 0.02);
      ch.lastNote = t;
      src.onended = () => { src.disconnect(); env.disconnect(); out.disconnect(); };
      return { src, env, t };
    }

    /**
     * 貝斯的低頻補強（輔助層，疊在取樣下面）：實測這組 DI 貝斯幾乎沒有 60 Hz 以下的基頻，
     * 等化補不出來，所以另外疊一個跟著音高的正弦波。大鼓不用：NakedDrums 有次低頻麥克風。
     */
    function sub(ch, e, t) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      const peak = velGain(e.v) * 0.55;
      o.frequency.value = 440 * 2 ** ((e.n - 69) / 12);
      const hold = Math.max(0.05, e.l * STEP * 0.9);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.setValueAtTime(peak, t + hold);
      g.gain.setTargetAtTime(0, t + hold, 0.02);
      const end = t + hold + 0.15;
      o.connect(g).connect(ch.subIn || ch.input);
      o.start(t);
      o.stop(end);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    }

    /**
     * 808 滑音低音：使用者要的是「ブレインロット」開頭那種「不太像樂器」的主旋律。
     * 實測那是幾乎純正弦的低音，音高一直在滑、常偏 20–40 cents；取樣做不出這種連續滑音，
     * 所以這一軌是合成的（正弦＋輕微飽和），是全曲唯一的合成主音色。
     * e.from：開頭從幾個半音外滑進來（glideT 秒）；e.slide：slideAt 秒後在 slideT 秒內滑走。
     */
    const C808 = curve808();
    function slide808(ch, e, t) {
      const hz = (n) => 440 * 2 ** ((n - 69) / 12);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.detune.value = (Math.random() - 0.5) * 30; // 每顆音隨機偏 ±15 cents，像參考曲那樣有點「醉」
      o.frequency.setValueAtTime(hz(e.n + (e.from || 0)), t);
      if (e.from) o.frequency.exponentialRampToValueAtTime(hz(e.n), t + (e.glideT || 0.08));
      if (e.slide) {
        const t0 = t + (e.slideAt ?? e.l * STEP * 0.5);
        o.frequency.setValueAtTime(hz(e.n), t0);
        o.frequency.exponentialRampToValueAtTime(hz(e.n + e.slide), t0 + (e.slideT || 0.15));
      }
      const sh = ctx.createWaveShaper();
      sh.curve = C808;
      const g = ctx.createGain();
      const peak = velGain(e.v);
      const hold = Math.max(0.05, e.l * STEP);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      g.gain.setTargetAtTime(peak * 0.3, t + 0.005, 0.25); // 參考曲：0.25 秒後約 −5 dB
      g.gain.setTargetAtTime(0, t + hold, 0.03);
      o.connect(sh).connect(g).connect(ch.input);
      o.start(t);
      o.stop(t + hold + 0.25);
      ch.lastNote = t;
      o.onended = () => { o.disconnect(); sh.disconnect(); g.disconnect(); };
    }

    function duckAt(t, strength) {
      for (const c of duckers) {
        const depth = c.mix.duck * strength;
        c.duck.gain.setTargetAtTime(1 - depth, t, 0.004);
        c.duck.gain.setTargetAtTime(1, t + 0.05, 0.07);
      }
    }

    /** 推桿：開啟時在 when 起 ~60 ms 淡入；關閉時約一拍淡出 */
    function setFader(c, level, when) {
      c.level = level;
      const g = c.fader.gain;
      const target = c.base * levelCurve(level);
      g.cancelScheduledValues(when);
      g.setValueAtTime(g.value, when);
      g.setTargetAtTime(target, when, target > g.value ? 0.02 : BEAT / 4);
    }

    function dispose() {
      for (const o of lfos) { try { o.stop(); } catch (_) { /* 已停止 */ } }
      try { master.disconnect(); } catch (_) { /* noop */ }
    }

    return { ctx, chans, bed, bedDrums, sfx, fx, fxDrums, sweeps: [sweepM, sweepD], play, sub, slide808, duckAt, setFader, analyser, volume, master, dispose };
  }

  // ───────── 排程：把某一格的事件排進混音台 ─────────

  function eventsByStep(events) {
    const idx = Array.from({ length: LOOP }, () => []);
    for (const e of events) idx[((Math.round(e.s) % LOOP) + LOOP) % LOOP].push(e);
    return idx;
  }
  const INDEX = {
    chifuyu: SONG.tracks.chifuyu.map((t) => eventsByStep(t.events)),
    teto: SONG.tracks.teto.map((t) => eventsByStep(t.events)),
    bed: eventsByStep(SONG.bed.events),
  };

  /** 吉他：重音是刷弦（下刷由低到高、上刷由高到低，弦間隔 7 ms），弱拍是悶音 */
  function playGuitar(rig, ch, e, t, step) {
    const notes = [].concat(e.n);
    const down = step % 2 === 0;
    const order = down ? notes : [...notes].reverse();
    order.forEach((n, i) => {
      const one = { n, v: e.v, l: e.l };
      if (e.mute) {
        if (i > 1) return;
        rig.play(ch, 'gtr', one, t + i * 0.004, { hold: 0.028, release: 0.015, lowpass: 2200, gain: 0.85 });
      } else {
        rig.play(ch, 'gtr', one, t + i * 0.007, { hold: 0.11 + e.l * STEP * 0.4, release: 0.04 });
      }
    });
  }

  function playEvent(rig, ch, inst, e, t, step) {
    if (inst === 'gtr') return playGuitar(rig, ch, e, t, step);
    if (inst === 'slide808') return rig.slide808(ch, e, t);
    if (ch.subIn && inst === 'bass') rig.sub(ch, e, t);
    const notes = [].concat(e.n);
    notes.forEach((n, i) => {
      const one = { n, v: e.v, l: e.l, slide: e.slide, slideT: e.slideT, slideAt: e.slideAt };
      const opts = {};
      if (ch.mix && ch.mix.width && notes.length > 1) opts.pan = (i % 2 ? 1 : -1) * ch.mix.width;
      rig.play(ch, inst, one, t, opts);
    });
  }

  function stepTime(origin, i, swing) {
    return origin + i * STEP + (i % 2 ? (swing - 0.5) * 2 * STEP : 0);
  }

  /**
   * 排一格。i 是從開始播放起算的絕對格數。
   * mode.skipMuted：推桿為 0 的短音軌不排（省 CPU；長音軌照排，開啟時可以從中間接上）
   */
  function scheduleStep(rig, i, origin, swing, mode = {}) {
    const loopStep = i % LOOP;
    const t = stepTime(origin, i, swing);
    if (mode.ending) return;
    for (const side of SIDES) {
      rig.chans[side].forEach((ch, k) => {
        const loopBuf = mode.loops && mode.loops[`${side}-${k}`];
        if (loopBuf) {
          if (loopStep === 0) {
            const src = rig.ctx.createBufferSource();
            src.buffer = loopBuf;
            src.connect(ch.input);
            src.start(t);
            src.onended = () => src.disconnect();
            ch.loopSrc = src; // 主題曲開始時要把對局的人聲音檔停掉
            ch.lastNote = t;
          }
          // 給畫面閃燈：loop 是照這些音符渲染的，所以音符的時間點就是 loop 裡出聲的時間點
          if (INDEX[side][k][loopStep].length) ch.lastNote = t;
          return;
        }
        const evs = INDEX[side][k][loopStep];
        if (!evs.length) return;
        const muted = ch.level <= 0;
        for (const e of evs) {
          if (muted && mode.skipMuted && e.l * STEP < 0.5) continue;
          if (ch.track.sidechainSource && ch.level > 0) rig.duckAt(t, ch.level * e.v);
          playEvent(rig, ch, e.inst || ch.track.inst, e, t, loopStep); // 單一事件可以換樂器（例：滑音人聲的長短音）
        }
      });
    }
    if (!mode.noBed) {
      for (const e of INDEX.bed[loopStep]) {
        if (e.inst === 'drums') {
          if (String(e.n).startsWith('kick')) rig.duckAt(t, 0.35 * e.v);
          playEvent(rig, rig.bedDrums, 'drums', e, t, loopStep);
        } else {
          playEvent(rig, rig.bed, e.inst, e, t, loopStep);
        }
      }
    }
  }

  // ───────── 主題曲（彩蛋）─────────

  const THEME = SONG.theme || null;
  const TSTEPS = THEME ? THEME.bars * 16 : 0;

  /**
   * 主題曲每一軌、每一格要做的事：play 演奏的事件、mark 只閃燈和對嘴（音檔裡已經有這個音）、
   * loops 這一格開始播的人聲音檔 { key, from, len（格數）, gain（dB）}。曲譜指定的音檔不存在時改成照事件演奏。
   */
  const THEME_INDEX = THEME ? (() => {
    const loops = SAMPLES.loops || {};
    const out = {};
    for (const side of SIDES) {
      out[side] = THEME.tracks[side].map((segs) => {
        const idx = Array.from({ length: TSTEPS }, () => ({ play: [], mark: [], loops: [] }));
        for (const g of segs || []) {
          const from = g.from || 0;
          const len = g.len ?? Infinity;
          const useLoop = !!(g.loop && loops[g.loop]);
          // pre：音檔在第一拍前就有聲音（子音），提早 ahead 格排程，在第一拍前 pre 秒開始播
          const pre = g.pre || 0;
          const ahead = pre ? Math.ceil((pre + 0.05) / STEP) : 0;
          if (useLoop && g.at - ahead >= 0 && g.at < TSTEPS) idx[g.at - ahead].loops.push({ key: g.loop, from, len, pre, ahead, gain: g.gain || 0 });
          for (const e of g.events) {
            const s = Math.round(e.s);
            if (s < from || s >= from + len) continue;
            const pos = g.at + s - from;
            if (pos >= 0 && pos < TSTEPS) idx[pos][useLoop ? 'mark' : 'play'].push(e);
          }
        }
        return idx;
      });
    }
    return out;
  })() : null;

  /**
   * 主題曲的排程，即時引擎和離線輸出共用。每一格呼叫一次（主題曲期間不呼叫 scheduleStep）。
   * th = { buildStep, startStep, endStep, build: 鋪陳事件, toEnding }；timeOf(i) = 第 i 格的時間。
   * 鋪陳：對局音樂照常，疊上鋪陳音效，16 軌和底層的高通慢慢往上掃；最後一拍對局音軌全部收掉。
   * 主題曲：16 軌推桿全開，不看盤面；結束時推桿回到盤面的狀態，人聲音檔從循環中間接回去。
   */
  function themeStep(rig, i, timeOf, th, loopBufs) {
    const t = timeOf(i);
    const gapStep = th.startStep - 4;
    const board = [...SIDES.flatMap((s) => rig.chans[s]), rig.bed, rig.bedDrums];
    if (i === th.buildStep) {
      for (const f of rig.sweeps) {
        f.frequency.cancelScheduledValues(t);
        f.frequency.setValueAtTime(SWEEP_LO, t);
        f.frequency.exponentialRampToValueAtTime(SWEEP_HI, timeOf(gapStep));
        f.frequency.setValueAtTime(SWEEP_LO, timeOf(th.startStep));
      }
    }
    if (i >= th.buildStep && i < th.startStep) {
      const rel = i - th.buildStep;
      for (const e of th.build) {
        if (Math.round(e.s) === rel) playEvent(rig, e.inst === 'drums' ? rig.fxDrums : rig.fx, e.inst, e, t, i);
      }
    }
    if (i === gapStep) {
      th.locked = true; // 從這裡到主題曲結束，盤面的變化只記下來、不動推桿
      for (const c of board) {
        c.fader.gain.cancelScheduledValues(t);
        c.fader.gain.setValueAtTime(c.fader.gain.value, t);
        c.fader.gain.setTargetAtTime(0, t, 0.03);
      }
    }
    const rel = i - th.startStep;
    if (rel === 0) {
      for (const side of SIDES) {
        for (const c of rig.chans[side]) {
          if (c.loopSrc) { try { c.loopSrc.stop(t); } catch (_) { /* 已停止 */ } c.loopSrc = null; }
          c.fader.gain.cancelScheduledValues(t);
          c.fader.gain.setValueAtTime(c.base, t);
        }
      }
    }
    if (rel >= 0 && rel < TSTEPS) {
      for (const side of SIDES) {
        rig.chans[side].forEach((ch, k) => {
          const cell = THEME_INDEX[side][k][rel];
          for (const L of cell.loops) {
            const buf = loopBufs && loopBufs[L.key];
            if (!buf) continue;
            const src = rig.ctx.createBufferSource();
            src.buffer = buf;
            // 片段指定的音量（song.js 的 gain，dB）：只加在這一段音檔上，不動這一軌的推桿
            let amp = null;
            if (L.gain) {
              amp = rig.ctx.createGain();
              amp.gain.value = 10 ** (L.gain / 20);
              amp.connect(ch.input);
            }
            src.connect(amp || ch.input);
            const when = L.ahead ? timeOf(i + L.ahead) - L.pre : t;
            if (Number.isFinite(L.len)) src.start(when, L.from * STEP, L.len * STEP);
            else src.start(when, L.from * STEP);
            src.onended = () => { src.disconnect(); if (amp) amp.disconnect(); };
            ch.loopSrc = src;
            if (!L.ahead) ch.lastNote = t; // 提早開始播的音檔，第一個音在 ahead 格後才出聲（那一格的 mark 會閃燈）
          }
          if (cell.mark.length) ch.lastNote = t;
          for (const e of cell.play) {
            if (ch.track.sidechainSource) rig.duckAt(t, e.v);
            playEvent(rig, ch, e.inst || ch.track.inst, e, t, rel);
          }
        });
      }
    }
    if (i === th.endStep) {
      th.locked = false;
      if (th.toEnding) {
        for (const c of board) { c.fader.gain.cancelScheduledValues(t); c.fader.gain.setTargetAtTime(0, t, 0.05); }
        return;
      }
      const loopStep = i % LOOP;
      for (const side of SIDES) {
        rig.chans[side].forEach((c, k) => {
          c.fader.gain.cancelScheduledValues(t);
          c.fader.gain.setValueAtTime(c.base, t);
          c.fader.gain.setTargetAtTime(c.base * levelCurve(c.level), t, 0.05);
          const buf = loopBufs && loopBufs[`${side}-${k}`];
          if (buf && loopStep !== 0) { // 循環開頭由 scheduleStep 自己接
            const src = rig.ctx.createBufferSource();
            src.buffer = buf;
            src.connect(c.input);
            src.start(t, loopStep * STEP);
            src.onended = () => src.disconnect();
            c.loopSrc = src;
          }
        });
      }
      for (const c of [rig.bed, rig.bedDrums]) {
        c.fader.gain.cancelScheduledValues(t);
        c.fader.gain.setTargetAtTime(c.base, t, 0.3);
      }
    }
  }

  /** 從第 fromStep 格算起，下一個能接主題曲的位置：主題曲落在 4 小節句頭，前面要留 2 小節鋪陳 */
  function themeSlot(fromStep) {
    const lead = THEME ? THEME.buildSteps : 32;
    const startStep = Math.ceil((fromStep + lead) / 64) * 64;
    return { buildStep: startStep - lead, startStep, endStep: startStep + TSTEPS };
  }

  // ───────── 即時引擎 ─────────

  let ctx = null;
  let rig = null;
  let bufs = null;
  let initPromise = null;
  let playing = false;
  let origin = 0;
  let nextStep = 0;
  let timer = null;
  let swing = SONG.swing;
  let masterVolume = 0.85;
  // 落子音效的音量倍率（乘在 sfx 軌原本的 −7 dB 上）。預設 0.56 ≈ −5 dB：使用者說落子太大聲（2026-12-05）
  let sfxVolume = 0.56;
  let ending = null;      // { startStep, resolve, done }
  // 主題曲：theme 是排程用的狀態（themeSlot + build、locked、toEnding），排完結束那一格就清掉；
  // themeTimes 是給畫面的時間 { build, start, end }（AudioContext 時間），留到下一次 playTheme 或 stop
  let theme = null;
  let themeTimes = null;
  const pending = [];     // 佔角過門 { startStep, side, events }
  const levels = { chifuyu: new Array(8).fill(0), teto: new Array(8).fill(0) };
  const beatListeners = new Set();
  const beatTimers = new Set();
  let moveCount = { step: -1, n: 0 };

  function sources() {
    const loops = SAMPLES.loops || {};
    const out = {};
    for (const side of SIDES) {
      out[side] = SONG.tracks[side].map((t, k) => (loops[`${side}-${k}`] ? (t.vocal ? 'vocal' : 'loop') : 'pattern'));
    }
    return out;
  }

  function emitBeat(t, absStep) {
    if (!beatListeners.size) return;
    const bar = Math.floor(absStep / 16) + 1;
    const beat = Math.floor((absStep % 16) / 4) + 1;
    let delay;
    const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime) delay = ts.performanceTime + (t - ts.contextTime) * 1000 - performance.now();
    else delay = (t - ctx.currentTime + (ctx.outputLatency || ctx.baseLatency || 0)) * 1000;
    const id = setTimeout(() => {
      beatTimers.delete(id);
      for (const cb of beatListeners) {
        try { cb({ beat, bar, time: t }); } catch (err) { console.error(err); }
      }
    }, Math.max(0, delay));
    beatTimers.add(id);
  }

  function tick() {
    if (!playing || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // 被系統拖慢太久：跳過已過期的格子，沿用同一個時間原點
    if (stepTime(origin, nextStep, swing) < now - 0.08) nextStep = Math.ceil((now - origin) / STEP);
    const horizon = now + LOOKAHEAD;
    const timeOf = (j) => stepTime(origin, j, swing);
    while (stepTime(origin, nextStep, swing) < horizon) {
      const i = nextStep++;
      const t = stepTime(origin, i, swing);
      const inEnding = ending && i >= ending.startStep;
      const inTheme = theme && i >= theme.startStep && i < theme.endStep;
      if (!inTheme) scheduleStep(rig, i, origin, swing, { skipMuted: true, loops: bufs.loops, ending: inEnding, noBed: inEnding });
      if (theme) {
        themeStep(rig, i, timeOf, theme, bufs.loops);
        if (i >= theme.endStep) theme = null;
      }
      for (const p of pending) {
        const rel = i - p.startStep;
        if (rel < 0 || rel >= 16) continue;
        for (const e of p.events) {
          if (Math.round(e.s) !== rel) continue;
          const drums = e.inst === 'drums';
          playEvent(rig, drums ? rig.fxDrums : rig.fx, e.inst, e, t, i);
        }
      }
      for (let j = pending.length - 1; j >= 0; j--) if (i >= pending[j].startStep + 16) pending.splice(j, 1);
      if (ending && i >= ending.startStep) {
        const rel = i - ending.startStep;
        for (const e of ending.events) {
          if (Math.round(e.s) !== rel) continue;
          playEvent(rig, e.inst === 'drums' ? rig.fxDrums : rig.fx, e.inst, e, t, i);
        }
        if (rel === SONG.endingSteps && !ending.done) {
          ending.done = true;
          const fin = ending;
          // 期間如果已經手動 stop() 又開始新的一局，就不要把新一局停掉
          setTimeout(() => { if (ending === fin) stop(); fin.resolve(); }, (t - ctx.currentTime + 2.2) * 1000);
        }
      }
      if (i % 4 === 0 && !(ending && i >= ending.startStep + SONG.endingSteps)) emitBeat(t, i);
    }
  }

  function onVisibility() {
    if (!ctx || !playing) return;
    if (document.hidden) {
      for (const id of beatTimers) clearTimeout(id);
      beatTimers.clear();
      ctx.suspend();
    } else {
      ctx.resume().then(tick);
    }
  }

  function init(onProgress) {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') await ctx.resume();
      bufs = await decodeAll(ctx, onProgress);
      rig = createRig(ctx, bufs);
      rig.volume.gain.value = masterVolume;
      applySfxVolume(0);
      for (const side of SIDES) levels[side].forEach((l, k) => rig.setFader(rig.chans[side][k], l, ctx.currentTime));
      document.addEventListener('visibilitychange', onVisibility);
    })();
    initPromise.catch(() => { initPromise = null; });
    return initPromise;
  }

  function start() {
    if (!rig) throw new Error('StudioAudio：請先 await init()');
    if (playing) return;
    if (ctx.state === 'suspended') ctx.resume();
    playing = true;
    ending = null;
    theme = null;
    themeTimes = null;
    pending.length = 0;
    origin = ctx.currentTime + 0.08;
    nextStep = 0;
    rig.bed.fader.gain.cancelScheduledValues(0);
    rig.bed.fader.gain.setValueAtTime(rig.bed.base, ctx.currentTime);
    rig.bedDrums.fader.gain.setValueAtTime(rig.bedDrums.base, ctx.currentTime);
    for (const side of SIDES) levels[side].forEach((l, k) => rig.setFader(rig.chans[side][k], l, ctx.currentTime));
    tick();
    timer = setInterval(tick, TICK_MS);
  }

  function stop() {
    if (!playing) return;
    playing = false;
    clearInterval(timer);
    timer = null;
    for (const id of beatTimers) clearTimeout(id);
    beatTimers.clear();
    const now = ctx.currentTime;
    // 舊混音台約 60 ms 淡出後整組拆掉，已排程但還沒響的音也就不會出聲；換一組新的給下次 start
    const old = rig;
    old.master.gain.cancelScheduledValues(now);
    old.master.gain.setValueAtTime(old.master.gain.value, now);
    old.master.gain.setTargetAtTime(0, now, 0.02);
    setTimeout(() => old.dispose(), 250);
    rig = createRig(ctx, bufs);
    rig.volume.gain.value = masterVolume;
    applySfxVolume(0);
    if (ending && !ending.done) { ending.done = true; ending.resolve(); }
    ending = null;
    theme = null;
    themeTimes = null;
    pending.length = 0;
  }

  function setTrackLevel(side, index, level) {
    if (!levels[side] || index < 0 || index > 7) return;
    const l = clamp(Number(level) || 0, 0, 1);
    if (levels[side][index] === l) return;
    levels[side][index] = l;
    if (!rig) return;
    const ch = rig.chans[side][index];
    // 主題曲期間推桿不看盤面：只記下來，主題曲結束時推桿回到這個狀態（themeStep 讀 ch.level）
    if (theme && theme.locked) { ch.level = l; return; }
    const now = ctx.currentTime;
    // 開啟時從下一個十六分音符格開始淡入
    const when = playing && l > ch.level ? Math.max(now, stepTime(origin, Math.ceil((now - origin) / STEP), swing)) : now;
    rig.setFader(ch, l, when);
  }

  function setAllLevels(all) {
    for (const side of SIDES) (all[side] || []).forEach((l, k) => setTrackLevel(side, k, l));
  }

  function nextStepAfter(t, gap = 0.015) {
    return Math.max(nextStep, Math.ceil((t + gap - origin) / STEP));
  }

  function onMove({ side, row = 0, col = 0, flips = 0 } = {}) {
    if (!playing || ending || !SIDES.includes(side)) return;
    const i = nextStepAfter(ctx.currentTime);
    if (moveCount.step === i && moveCount.n >= 3) return; // 同一格最多三次，避免疊太大聲
    moveCount = moveCount.step === i ? { step: i, n: moveCount.n + 1 } : { step: i, n: 1 };
    const t = stepTime(origin, i, swing);
    const bar = chordBarAt(i);
    const ch = rig.sfx[side];
    if (side === 'chifuyu') {
      const tones = SONG.chordTones(bar, 72, 88);
      const n = tones[(col + (7 - row)) % tones.length];
      rig.play(ch, 'cgtr', { n, v: 0.8, l: 4 }, t);
      rig.play(ch, 'piano', { n: n + 12, v: 0.5, l: 2 }, t, { gain: 0.5 });
      const arp = SONG.chordTones(bar, 72, 98);
      const count = Math.min(12, flips);
      const gap = count > 6 ? STEP / 2 : STEP;
      for (let k = 0; k < count; k++) rig.play(ch, 'pizz', { n: arp[(k + col) % arp.length], v: 0.55 + k * 0.02, l: 1 }, t + (k + 1) * gap);
    } else {
      const tones = SONG.chordTones(bar, 55, 72);
      const n = tones[(row + col) % tones.length];
      rig.play(ch, 'wurli', { n, v: 0.85, l: 2 }, t);
      rig.play(ch, 'bass', { n: SONG.chordTones(bar, 36, 48)[0], v: 0.6, l: 1 }, t, { gain: 0.5 });
      const arp = SONG.chordTones(bar, 55, 79);
      const count = Math.min(12, flips);
      const gap = count > 6 ? STEP / 2 : STEP;
      for (let k = 0; k < count; k++) rig.play(ch, 'gtr', { n: arp[(k + row) % arp.length], v: 0.6 + k * 0.02, l: 1 }, t + (k + 1) * gap, { hold: 0.09, release: 0.03 });
    }
  }

  /** 第 i 格是哪個和弦（對局循環的第幾小節）：主題曲期間照主題曲的段落 */
  function chordBarAt(i) {
    if (theme && THEME.chordBar && i >= theme.startStep && i < theme.endStep) return THEME.chordBar(Math.floor((i - theme.startStep) / 16));
    return Math.floor((i % LOOP) / 16);
  }

  function onCorner(side) {
    if (!playing || ending || !SONG.corner[side]) return;
    const startStep = Math.ceil(nextStepAfter(ctx.currentTime) / 16) * 16;
    // 主題曲（含進場前一拍的留白）期間不插過門，免得蓋過歌
    if (theme && startStep + 16 > theme.startStep - 4 && startStep < theme.endStep) return;
    if (pending.some((p) => p.side === side && p.startStep === startStep)) return;
    pending.push({ side, startStep, events: SONG.corner[side](chordBarAt(startStep)) });
  }

  /**
   * 佔角過門的音符表（給畫面的五線譜特效）：最近一次 onCorner 排的那段，每個音幾秒後「聽得到」。
   * 主題曲期間過門被擋掉時，照同樣的時間算一份不出聲的（silent: true），畫面一樣有音符可排。
   * 回傳 { silent, step（一格幾秒）, notes: [{ s, n, l, inst, v, in }] }；沒在播放回傳 null。
   */
  function cornerPlan(side) {
    if (!playing || !SONG.corner[side]) return null;
    const heard = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    let p = null;
    for (const q of pending) if (q.side === side && (!p || q.startStep > p.startStep)) p = q;
    const silent = !p;
    if (silent) {
      const startStep = Math.ceil(nextStepAfter(ctx.currentTime) / 16) * 16;
      p = { startStep, events: SONG.corner[side](chordBarAt(startStep)) };
    }
    return {
      silent,
      step: STEP,
      notes: p.events.map((e) => ({ s: e.s, n: e.n, l: e.l, inst: e.inst, v: e.v, in: stepTime(origin, p.startStep + e.s, swing) - heard })),
    };
  }

  function playEnding(winner) {
    if (!playing) return Promise.resolve();
    if (ending) return ending.promise;
    const key = SONG.ending[winner] ? winner : 'draw';
    let startStep;
    if (theme) {
      // 主題曲已經排了（鋪陳中或正在唱）：唱完才接結尾短句，推桿由 themeStep 在結束那一格收掉
      theme.toEnding = true;
      startStep = theme.endStep;
    } else {
      startStep = Math.ceil(nextStepAfter(ctx.currentTime + 0.05) / 16) * 16;
      const tStart = stepTime(origin, startStep, swing);
      // 主循環在切點前一拍淡出
      const fadeAt = Math.max(ctx.currentTime, tStart - BEAT);
      for (const side of SIDES) for (const ch of rig.chans[side]) {
        ch.fader.gain.cancelScheduledValues(fadeAt);
        ch.fader.gain.setValueAtTime(ch.fader.gain.value, fadeAt);
        ch.fader.gain.setTargetAtTime(0, fadeAt, BEAT / 3);
      }
      for (const ch of [rig.bed, rig.bedDrums]) {
        ch.fader.gain.setValueAtTime(ch.fader.gain.value, fadeAt);
        ch.fader.gain.setTargetAtTime(0, fadeAt, BEAT / 3);
      }
    }
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    ending = { startStep, events: SONG.ending[key], resolve, promise, done: false, winner: key };
    return promise;
  }

  /**
   * 彩蛋：接主題曲。等到下一個 4 小節句頭（前面留 2 小節鋪陳）開始，唱完推桿回到盤面的狀態。
   * 已經排了、結尾短句已經開始、或沒在播時不會重排。回傳 themeState()。
   */
  function playTheme() {
    if (!THEME || !playing || ending || theme || ctx.state !== 'running') return themeState();
    const th = themeSlot(nextStepAfter(ctx.currentTime + 0.05));
    th.build = THEME.build(Math.floor(th.buildStep / 16));
    theme = th;
    themeTimes = {
      build: stepTime(origin, th.buildStep, swing),
      start: stepTime(origin, th.startStep, swing),
      end: stepTime(origin, th.endStep, swing),
    };
    return themeState();
  }

  /**
   * 主題曲的狀態（給按鈕、LED 牆歌詞）。時間都扣掉輸出延遲，是「聽到」的時間：
   * phase 'idle' | 'queued'（等句頭）| 'build'（鋪陳中）| 'playing'；startsIn 幾秒後開始；
   * pos 主題曲的第幾格（小數，歌詞用）；progress 0–1；steps 總格數；barSec 一小節幾秒。
   */
  function themeState() {
    if (!THEME) return null;
    const out = { phase: 'idle', startsIn: 0, pos: -1, progress: 0, steps: TSTEPS, barSec: STEP * 16, toEnding: !!(theme && theme.toEnding) };
    if (!ctx || !playing || !themeTimes) return out;
    const heard = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    const { build, start, end } = themeTimes;
    if (heard >= end) return out;
    out.phase = heard < build ? 'queued' : heard < start ? 'build' : 'playing';
    out.startsIn = Math.max(0, start - heard);
    out.pos = (heard - start) / STEP;
    out.progress = clamp((heard - start) / (end - start), 0, 1);
    return out;
  }

  function onBeat(cb) {
    beatListeners.add(cb);
    return () => beatListeners.delete(cb);
  }

  function nextBeatTime() {
    if (!ctx || !playing) return { audioTime: ctx ? ctx.currentTime : 0, msFromNow: 0 };
    const now = ctx.currentTime;
    const k = Math.ceil((now - origin) / BEAT);
    const audioTime = origin + k * BEAT;
    return { audioTime, msFromNow: (audioTime - now) * 1000 };
  }

  function setMasterVolume(v) {
    masterVolume = clamp(Number(v) || 0, 0, 1);
    if (rig) rig.volume.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.03);
  }

  /** 落子音效音量 0–1（倍率，1 = 原本的 −7 dB）。init 之前呼叫也可以，會記住。 */
  function setSfxVolume(v) {
    sfxVolume = clamp(Number(v) || 0, 0, 1);
    applySfxVolume(0.03);
  }

  function applySfxVolume(tc) {
    if (!rig) return;
    for (const side of SIDES) {
      const c = rig.sfx[side], g = c.base * sfxVolume;
      if (tc) c.fader.gain.setTargetAtTime(g, ctx.currentTime, tc); else c.fader.gain.value = g;
    }
  }

  function setSwing(v) { swing = clamp(Number(v) || 0.5, 0.5, 0.66); }

  function getState() {
    let bar = 1, beat = 1;
    if (ctx && playing) {
      const s = Math.max(0, Math.floor((ctx.currentTime - origin) / STEP));
      bar = Math.floor(s / 16) + 1;
      beat = Math.floor((s % 16) / 4) + 1;
    }
    return {
      bpm: SONG.bpm, key: SONG.key, loopBars: SONG.bars, swing,
      bar, beat, loopBar: ((bar - 1) % SONG.bars) + 1,
      chord: SONG.chords[(bar - 1) % SONG.bars].name,
      playing, ending: !!ending, masterVolume, sfxVolume,
      levels: { chifuyu: [...levels.chifuyu], teto: [...levels.teto] },
      sources: sources(),
      tracks: Object.fromEntries(SIDES.map((s) => [s, SONG.tracks[s].map((t) => ({ name: t.name, inst: t.inst, vocal: !!t.vocal }))])),
    };
  }

  /** 給試聽頁：每軌最後一次出聲的時間，用來閃燈 */
  function activity() {
    if (!rig) return null;
    const out = { now: ctx.currentTime };
    for (const side of SIDES) out[side] = rig.chans[side].map((c) => c.lastNote);
    return out;
  }

  /**
   * 離線算出一段音訊（測試與混音量測用，不影響即時播放）。
   * levels：{ chifuyu:[8], teto:[8] }；bed：要不要底層；extra(rig, origin)：額外排程
   */
  async function renderOffline({ seconds = LOOP * STEP, levels: lv, bed = true, sampleRate = 44100, swing: sw = swing, extra, theme: themeAt } = {}) {
    const len = Math.ceil((seconds + 2.5) * sampleRate);
    const octx = new OfflineAudioContext(2, len, sampleRate);
    const obufs = await decodeAll(octx);
    const orig = createRig(octx, obufs);
    const org = 0.05;
    for (const side of SIDES) orig.chans[side].forEach((c, k) => {
      c.level = (lv && lv[side] && lv[side][k]) || 0;
      c.fader.gain.value = c.base * levelCurve(c.level);
    });
    if (!bed) { orig.bed.fader.gain.value = 0; orig.bedDrums.fader.gain.value = 0; }
    const steps = Math.floor(seconds / STEP);
    // theme：{ fromStep }，從這一格按下主題曲按鈕（鋪陳和主題曲照即時引擎的規則排）
    let th = null;
    if (themeAt && THEME) {
      th = themeSlot(themeAt.fromStep || 0);
      th.build = THEME.build(Math.floor(th.buildStep / 16));
    }
    const timeOf = (i) => stepTime(org, i, sw);
    for (let i = 0; i < steps; i++) {
      const inTheme = th && i >= th.startStep && i < th.endStep;
      if (!inTheme) scheduleStep(orig, i, org, sw, { noBed: !bed, loops: obufs.loops }); // 有方案 B 的整段音檔就播它
      if (th) themeStep(orig, i, timeOf, th, obufs.loops);
    }
    if (extra) extra(orig, org, { STEP, playEvent, stepTime });
    return octx.startRendering();
  }

  const api = {
    init, start, stop, setTrackLevel, setAllLevels, onMove, onCorner, cornerPlan, playEnding, onBeat, nextBeatTime,
    setMasterVolume, setSfxVolume, getState,
    // 彩蛋：主題曲
    playTheme, themeState,
    // 試聽頁與測試用的延伸功能
    setSwing, activity, renderOffline,
    getAnalyser: () => (rig ? rig.analyser : null),
    get context() { return ctx; },
    song: SONG,
  };
  window.StudioAudio = api;
  if (!window.GameAudio) window.GameAudio = api;
})();
