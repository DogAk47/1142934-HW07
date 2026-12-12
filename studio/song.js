/*
 * 千冬 × テト 混音台（Claude 版）— 曲譜
 * 一般 <script> 載入，掛在 window.STUDIO_SONG。引擎與 MIDI 匯出工具共用這份資料。
 *
 * 調性 F 小調／A♭ 大調，124 BPM，4/4，8 小節一輪（128 個十六分音符格）。
 * 和弦：D♭maj7 | C7 | Fm7 | A♭7 | D♭maj7 | E♭(add9) | Cm7 | Fm9
 * 前四小節是「丸サ」型（IVmaj7–III7–vi7–I7），後四小節是王道進行（IVmaj7–V–iii7–vi7）。
 * 所有旋律、節奏與和弦配置都是本作原創，設計依據見 studio/DESIGN.md。
 */
(function () {
  'use strict';

  const BPM = 124;
  const BARS = 8;
  const STEPS = BARS * 16;

  const CHORDS = [
    { name: 'D♭maj7', root: 1, tones: [1, 5, 8, 0], color: [3] },
    { name: 'C7', root: 0, tones: [0, 4, 7, 10], color: [1] },
    { name: 'Fm7', root: 5, tones: [5, 8, 0, 3], color: [7] },
    { name: 'A♭7', root: 8, tones: [8, 0, 3, 6], color: [10] },
    { name: 'D♭maj7', root: 1, tones: [1, 5, 8, 0], color: [3] },
    { name: 'E♭(add9)', root: 3, tones: [3, 7, 10], color: [5, 0] },
    { name: 'Cm7', root: 0, tones: [0, 3, 7, 10], color: [5] },
    { name: 'Fm9', root: 5, tones: [5, 8, 0, 3], color: [7] },
  ];

  /** 事件：s 格（0–127）、n 音高（MIDI）或鼓件名稱、v 力度 0–1、l 長度（格） */
  const ev = (s, n, v = 0.8, l = 1, extra) => Object.assign({ s, n, v, l }, extra);

  /** 每小節套同一個節奏，pitchFn(bar, i) 給音高 */
  function perBar(rhythm, pitchFn, bars = [0, 1, 2, 3, 4, 5, 6, 7]) {
    const out = [];
    for (const b of bars) {
      rhythm.forEach(([s, v, l], i) => {
        const n = pitchFn(b, i, s);
        if (n == null) return;
        for (const note of [].concat(n)) out.push(ev(b * 16 + s, note, v, l));
      });
    }
    return out;
  }

  // ───────── Teto（橫列）：律動、中低音域 ─────────

  // 大鼓：每小節第 1、3 拍固定，偶數小節加反拍推進，最後一小節往回接（中度切分）
  const kick = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    kick.push(ev(o, 'kick', 1), ev(o + 8, 'kick', 0.92));
    if (b === 7) kick.push(ev(o + 11, 'kick', 0.62), ev(o + 14, 'kick', 0.74));
    else if (b % 2) kick.push(ev(o + 6, 'kick', 0.66), ev(o + 14, 'kick', 0.58));
    else kick.push(ev(o + 10, 'kick', 0.7));
  }

  // 軍鼓：第 2、4 拍；偶數拍後的鬼音；第 8 小節尾的過門
  const snare = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    snare.push(ev(o + 4, 'snare', 1), ev(o + 12, 'snare', 1));
    if (b % 2 === 1 && b !== 7) snare.push(ev(o + 7, 'snare-ghost', 0.34), ev(o + 15, 'snare-ghost', 0.28));
    if (b === 2 || b === 6) snare.push(ev(o + 10, 'snare-ghost', 0.3));
    if (b === 7) snare.push(ev(o + 13, 'snare-ghost', 0.4), ev(o + 14, 'snare-mid', 0.62), ev(o + 15, 'snare-mid', 0.78));
  }

  // 電貝斯：根音落在第 1、3 拍，八度跳音與鬼音填反拍，小節尾用半音接下一個根音
  const BASS_ROOT = [37, 36, 29, 32, 37, 39, 36, 29];
  const bass = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    const r = BASS_ROOT[b];
    const next = BASS_ROOT[(b + 1) % 8];
    const seventh = CHORDS[b].name.includes('maj') ? 11 : 10;
    const busy = b % 2 === 0;
    bass.push(ev(o, r, 1, 3));
    bass.push(ev(o + 3, r + 12, 0.5, 1));
    bass.push(ev(o + 6, r + 12, 0.78, 1));
    if (busy) bass.push(ev(o + 7, r + seventh, 0.6, 1));
    bass.push(ev(o + 8, r, 0.95, 2));
    bass.push(ev(o + 10, r + 7, 0.7, 1));
    if (busy) bass.push(ev(o + 11, r + 12, 0.55, 1));
    bass.push(ev(o + 13, r, 0.45, 1));
    // 往下一個根音接近：從上方或下方半音
    const approach = next > r ? next - 1 : next + 1;
    bass.push(ev(o + 14, approach, 0.8, 2));
  }

  // Rhodes 切分短和弦：三音的無根音配置（3、7、9 度），兩小節一組的節奏，
  // 和 Wurli（3、6、10、13 格）與吉他重音（2、6、10、14 格）錯開；第二小節最後一下提前彈下一個和弦
  const STABS = [
    [60, 65, 68], [58, 64, 67], [60, 63, 68], [60, 63, 66],
    [60, 65, 68], [58, 65, 67], [58, 63, 67], [60, 63, 67],
  ];
  const rstab = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    const hits = b % 2 === 0 ? [[1, 0.6], [7, 0.78], [11, 0.66]] : [[5, 0.62], [9, 0.7], [15, 0.82]];
    for (const [s, v] of hits) {
      const chord = s === 15 ? STABS[(b + 1) % 8] : STABS[b];
      for (const n of chord) rstab.push(ev(o + s, n, v, 0.8));
    }
  }

  // Wurlitzer 和弦切分：避開大鼓與軍鼓的格子，填在反拍
  const WURLI = [
    [53, 60, 63], [52, 58, 61], [56, 63, 67], [54, 60, 63],
    [53, 60, 63], [55, 58, 65], [51, 55, 58], [56, 63, 67],
  ];
  const wurli = perBar([[3, 0.62, 1], [6, 0.9, 1.5], [10, 0.76, 1], [13, 0.6, 1]], (b) => WURLI[b]);

  // 電吉他切音：十六分音符刷弦，重音在反拍的八分音符，其餘是悶音
  const GUITAR = [
    [60, 65, 68], [58, 64, 67], [60, 63, 68], [60, 66, 68],
    [60, 65, 68], [58, 63, 67], [58, 63, 67], [60, 63, 68],
  ];
  const GTR_ACCENT = [0.36, 0.26, 0.92, 0.28, 0.4, 0.26, 0.86, 0.32, 0.36, 0.26, 0.9, 0.28, 0.42, 0.3, 0.82, 0.48];
  const guitar = [];
  for (let b = 0; b < 8; b++) {
    for (let s = 0; s < 16; s++) {
      const v = GTR_ACCENT[s];
      if (b === 7 && s >= 12 && s !== 14) continue; // 讓出過門
      guitar.push(ev(b * 16 + s, GUITAR[b], v, v > 0.6 ? 1.2 : 0.35, { mute: v <= 0.6 }));
    }
  }

  // Teto 人聲切片（佔位：升八度的「あ」）：短促的節奏型，兩小節一組
  const CHOP_TONES = [
    [61, 65, 68, 72, 73], [60, 64, 67, 70, 72], [60, 63, 65, 68, 72], [60, 63, 66, 68, 72],
    [61, 65, 68, 72, 73], [63, 65, 67, 70, 75], [60, 63, 67, 70, 72], [63, 65, 67, 68, 72],
  ];
  const chopA = [[2, 2, 0.8], [3, 2, 0.6], [6, 3, 0.85], [9, 1, 0.6], [10, 2, 0.75], [14, 4, 0.8]];
  const chopB = [[2, 3, 0.8], [3, 3, 0.6], [7, 2, 0.75], [10, 4, 0.85], [12, 3, 0.6], [14, 2, 0.7]];
  const chops = [];
  for (let b = 0; b < 8; b++) {
    for (const [s, idx, v] of b % 2 ? chopB : chopA) chops.push(ev(b * 16 + s, CHOP_TONES[b][idx], v, 1));
  }

  // Teto 人聲 Hook（佔位）：每小節後半（第 3–4 拍）回應千冬的主旋律
  const HOOK = [
    [65, 68, 68, 65, 61], [64, 67, 67, 64, 60], [65, 68, 68, 63, 60], [66, 68, 72, 70, 68],
    [65, 68, 68, 65, 61], [67, 70, 70, 67, 63], [63, 67, 67, 63, 60], [68, 72, 70, 68, 65],
  ];
  const hookRhythm = [[8, 0.85, 1.6], [10, 0.7, 1], [11, 0.8, 1.6], [13, 0.65, 1], [14, 0.9, 2]];
  const hook = perBar(hookRhythm, (b, i) => HOOK[b][i]);

  // ───────── 千冬（直行）：明亮、清透、高音域 ─────────

  // 千冬人聲主旋律（佔位）：每小節前半（第 1–2 拍）唱，後半留給 Teto 回應
  const LEAD = [
    [[0, 72, 3], [3, 68, 1], [4, 65, 2], [6, 68, 2]],
    [[0, 67, 3], [3, 64, 1], [4, 67, 2], [6, 70, 3]],
    [[0, 68, 3], [3, 72, 1], [4, 75, 4]],
    [[0, 75, 2], [2, 72, 2], [4, 70, 2], [6, 68, 2]],
    [[0, 72, 3], [3, 68, 1], [4, 65, 2], [6, 75, 2]],
    [[0, 75, 3], [3, 70, 1], [4, 67, 2], [6, 65, 2]],
    [[0, 67, 3], [3, 70, 1], [4, 72, 2], [6, 75, 2]],
    [[0, 75, 2], [2, 72, 2], [4, 68, 4]],
  ];
  const lead = [];
  LEAD.forEach((notes, b) => notes.forEach(([s, n, l], i) => lead.push(ev(b * 16 + s, n, i === 0 ? 0.9 : 0.75, l))));

  // 千冬人聲和聲「あー」（佔位）：兩個長音鋪在主旋律下方
  const HARM = [[65, 68], [64, 67], [63, 68], [63, 66], [65, 68], [63, 67], [63, 67], [63, 68]];
  const harmony = perBar([[0, 0.7, 15.5]], (b) => HARM[b]);

  // 清音吉他琶音：八分音符的分解和弦，每個音讓它響過下一個音（城市流行常見的乾淨吉他），
  // 開放配置帶 9 度與 maj7 的色彩音；第 8 小節尾加十六分音符往上接回第 1 小節
  const ARP = [
    [68, 72, 75, 77], [67, 70, 73, 76], [68, 72, 75, 79], [66, 70, 72, 75],
    [65, 68, 72, 75], [67, 70, 75, 77], [63, 67, 70, 77], [68, 72, 75, 79],
  ];
  const ARP_ORDER = [0, 1, 2, 3, 2, 1, 2, 3];
  const ARP_VEL = [0.78, 0.55, 0.64, 0.56, 0.7, 0.52, 0.6, 0.54];
  const cgtr = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    ARP_ORDER.forEach((idx, i) => {
      if (b === 7 && i >= 6) return;
      cgtr.push(ev(o + i * 2, ARP[b][idx], ARP_VEL[i], 4));
    });
    if (b === 7) [72, 75, 77, 80].forEach((n, i) => cgtr.push(ev(o + 12 + i, n, 0.55 + i * 0.06, 2)));
  }

  // 鋼琴高音 riff：3+3+3+3+4 的分組（S0, S3, S6, S9, S12），第 4、8 小節尾換成上行快句
  const PIANO = [
    [68, 72, 77], [67, 70, 76], [68, 72, 75], [66, 72, 75],
    [68, 72, 77], [67, 70, 77], [67, 70, 75], [68, 72, 79],
  ];
  const PIANO_RUN = { 3: [75, 78, 80, 84], 7: [72, 75, 77, 79] };
  const piano = [];
  for (let b = 0; b < 8; b++) {
    const o = b * 16;
    [[0, 0.88], [3, 0.72], [6, 0.84], [9, 0.72]].forEach(([s, v]) => {
      for (const n of PIANO[b]) piano.push(ev(o + s, n, v, 1.6));
    });
    if (PIANO_RUN[b]) PIANO_RUN[b].forEach((n, i) => piano.push(ev(o + 12 + i, n, 0.66 + i * 0.06, 1)));
    else for (const n of PIANO[b]) piano.push(ev(o + 12, n, 0.84, 2.5));
  }

  // 撥奏弦樂：反拍八分音符，沿著和弦音往上走
  const PIZZ = [
    [77, 80, 84, 80], [76, 79, 82, 79], [80, 84, 87, 84], [78, 80, 84, 87],
    [77, 80, 84, 87], [79, 82, 87, 89], [75, 79, 82, 79], [80, 84, 87, 89],
  ];
  const pizz = perBar([[2, 0.75, 2], [6, 0.62, 2], [10, 0.72, 2], [14, 0.6, 2]], (b, i) => PIZZ[b][i]);

  // 弦樂長音：兩個聲部，一小節一個和弦
  const STRINGS = [[72, 77], [70, 76], [72, 75], [72, 78], [72, 77], [70, 77], [70, 75], [72, 79]];
  const strings = perBar([[0, 0.62, 16]], (b) => STRINGS[b]);

  // Rhodes 和弦：第 1 拍長音、第 2 拍反拍輕推、第 3 拍反拍再一次
  const RHODES = [
    [65, 68, 72, 75], [64, 67, 70, 73], [63, 67, 68, 72], [63, 66, 70, 72],
    [65, 68, 72, 75], [63, 65, 67, 70], [63, 67, 70, 72], [63, 67, 68, 72],
  ];
  const rhodes = perBar([[0, 0.72, 5.5], [6, 0.5, 1.5], [10, 0.62, 5.5]], (b) => RHODES[b]);

  // 808 滑音（取代踩鈸）：使用者要「ブレインロット」開頭那種「不太像樂器」的主旋律。
  // 量到的特徵：幾乎純正弦的低音、每兩小節同一句、重音打高八度再一路滑下來、音準常偏一點。
  // 這裡只學音色與手法，旋律是原創：跟著貝斯的根音走，A 句（雙數小節）跳動、B 句（單數小節）長音往上滑。
  const S808 = 60 / BPM / 4; // 一格幾秒
  const s808 = [];
  BASS_ROOT.forEach((r, b) => {
    const o = b * 16;
    const maj = CHORDS[b].name.includes('maj');
    const add = (s, n, v, l, extra) => s808.push(ev(o + s, n, v, l, extra));
    if (b % 2 === 0) {
      add(0, r + 12, 1, 2, { slide: -12, slideAt: 0.6 * S808, slideT: 1.8 * S808 }); // 打高八度、往下潛回根音
      add(3, r, 0.8, 2, { from: -3, glideT: 0.5 * S808 });
      add(6, r + 7, 0.85, 2);
      add(8, maj ? r + 12 : r + 10, 0.9, 3, { slide: maj ? -5 : -3, slideAt: 2 * S808 });
      add(12, r + 12, 0.85, 2, { from: -5, glideT: 0.7 * S808 });
      add(14, r + 7, 0.75, 2, { slide: -7, slideAt: 0.8 * S808, slideT: 1.1 * S808 });
    } else {
      const next = BASS_ROOT[(b + 1) % 8];
      add(0, r, 1, 5, { from: 5, glideT: 0.8 * S808 }); // 從上面滑進根音
      add(6, r + 12, 0.8, 1);
      add(7, r + 7, 0.7, 1);
      add(8, r + 7, 0.85, 4, { slide: 5, slideAt: 2.5 * S808, slideT: 1.4 * S808 }); // 長音往上滑
      add(14, next + 7, 0.7, 2, { slide: -7, slideAt: 0.6 * S808, slideT: 1.2 * S808 }); // 帶進下一小節的根音
    }
  });

  // ───────── 常駐底層：所有軌都關時也有和聲（只有 Rhodes 長音，不放鼓） ─────────
  const BED_PAD = [[49, 56, 60], [48, 52, 58], [53, 56, 60], [51, 54, 60], [49, 56, 60], [51, 55, 58], [48, 51, 58], [53, 56, 60]];
  const bed = perBar([[0, 0.34, 15]], (b) => BED_PAD[b]).map((e) => Object.assign(e, { inst: 'rhodes' }));

  /*
   * 16 軌的位置：中央的直行／橫列（index 3、4）在開局最常易手，放細的織體層，
   * 開關頻繁也不突兀；邊線（index 0、7）通常要到中後盤才拿得下來，放最顯眼的人聲當獎勵
   * （新聲部進場會吸引注意、提高律動感：Hurley, Martens & Janata 2014）。
   *
   * mix：gain（dB）、pan（−1…1）、hp/lp（Hz）、rev/dly（送出量）、duck（被大鼓壓縮的深度）
   */
  const TRACKS = {
    chifuyu: [
      { id: 'c-lead', name: '人聲主旋律', inst: 'voxl', events: lead, vocal: true,
        mix: { gain: -6, pan: 0, hp: 220, lp: 11000, eq: [[400, -2.5, 1], [3000, 1.5, 0.8], [10000, 2, 0.7]], rev: 0.26, dly: 0.16 } },
      { id: 'c-cgtr', name: '清音吉他琶音', inst: 'cgtr', events: cgtr,
        mix: { gain: -13, pan: -0.42, hp: 280, lp: 9500, eq: [[450, -2, 1], [2800, 1.5, 1]], rev: 0.24, dly: 0.24 } },
      { id: 'c-piano', name: '鋼琴 riff', inst: 'piano', events: piano,
        mix: { gain: -13, pan: -0.12, hp: 280, eq: [[450, -3, 1], [6000, 2, 0.7]], rev: 0.18, dly: 0.05 } },
      { id: 'c-808', name: '808 滑音', inst: 'slide808', events: s808,
        mix: { gain: -6.5, pan: 0, hp: 28, lp: 1500, rev: 0, duck: 0.35 } },
      { id: 'c-strings', name: '弦樂長音', inst: 'strings', events: strings,
        mix: { gain: -13, pan: 0, width: 0.55, hp: 350, eq: [[500, -2, 1]], rev: 0.4, duck: 0.35 } },
      { id: 'c-rhodes', name: 'Rhodes 和弦', inst: 'rhodes', events: rhodes,
        mix: { gain: -17, pan: 0, autopan: 0.45, hp: 260, lp: 7000, eq: [[400, -3, 1]], rev: 0.24, duck: 0.3 } },
      { id: 'c-pizz', name: '撥奏弦樂', inst: 'pizz', events: pizz,
        mix: { gain: -7, pan: -0.38, hp: 380, rev: 0.26, dly: 0.12 } },
      { id: 'c-harmony', name: '人聲和聲', inst: 'voxl', events: harmony, vocal: true,
        mix: { gain: -15, pan: 0, width: 0.7, hp: 250, lp: 8000, eq: [[450, -3, 1]], rev: 0.42, duck: 0.25 } },
    ],
    teto: [
      { id: 't-hook', name: '人聲 Hook', inst: 'voxl', events: hook, vocal: true,
        mix: { gain: -6.5, pan: 0, hp: 200, lp: 10000, eq: [[450, -2.5, 1], [3200, 1.5, 0.8]], rev: 0.2, dly: 0.12 } },
      { id: 't-kick', name: '大鼓', inst: 'drums', events: kick, bus: 'drums',
        mix: { gain: 1, pan: 0, eq: [[55, 2.5], [380, -4, 1.2], [3500, 3, 1.1]], rev: 0 }, sidechainSource: true },
      { id: 't-bass', name: '電貝斯', inst: 'bass', events: bass,
        mix: { gain: -6.5, pan: 0, lp: 2600, eq: [[100, 3], [550, -5, 0.9], [1500, 2, 1]], drive: 0.35, sub: -3.5, rev: 0, duck: 0.45 } },
      { id: 't-rstab', name: 'Rhodes 切分', inst: 'rhodes', events: rstab,
        mix: { gain: -13.5, pan: -0.32, hp: 200, lp: 6500, eq: [[420, -3, 1], [2200, 1.5, 1]], rev: 0.14, dly: 0.06, duck: 0.15 } },
      { id: 't-wurli', name: 'Wurli 切分', inst: 'wurli', events: wurli,
        mix: { gain: -15, pan: -0.1, hp: 220, lp: 6000, eq: [[420, -3, 1]], rev: 0.12, duck: 0.2 } },
      { id: 't-snare', name: '軍鼓', inst: 'drums', events: snare, bus: 'drums',
        mix: { gain: -1, pan: 0, eq: [[200, 2, 1], [5500, 3, 0.7]], rev: 0.14 } },
      { id: 't-guitar', name: '吉他切音', inst: 'gtr', events: guitar,
        mix: { gain: -8, pan: 0.36, hp: 300, lp: 7000, eq: [[2500, 2, 1]], rev: 0.08 } },
      { id: 't-chops', name: '人聲切片', inst: 'voxs', events: chops, vocal: true,
        mix: { gain: -13, pan: 0.18, hp: 320, lp: 10000, rev: 0.16, dly: 0.2 } },
    ],
  };

  const BED = { id: 'bed', name: '常駐底層', events: bed, mix: { gain: -14, pan: 0, hp: 40, lp: 1800, rev: 0.12, duck: 0.2 } };

  // ───────── 落子、佔角、結局 ─────────

  /** 第 bar 小節的和弦音，往上排成 lo..hi 範圍內的清單（落子音用，永遠和諧） */
  function chordTones(bar, lo, hi) {
    const ch = CHORDS[((bar % BARS) + BARS) % BARS];
    const pcs = [...ch.tones, ...ch.color];
    const out = [];
    for (let n = lo; n <= hi; n++) if (pcs.includes(n % 12)) out.push(n);
    return out;
  }

  /** 佔角過門（一小節，相對格數 0–15） */
  const CORNER = {
    chifuyu: (bar) => {
      return [
        ...chordTones(bar, 67, 91).slice(0, 12).map((n, i) => ev(i, n, 0.5 + i * 0.03, 3, { inst: 'cgtr' })),
        ...[0, 4, 8, 12].map((s, i) => ev(s, chordTones(bar, 76, 90)[i] ?? 84, 0.7, 2, { inst: 'pizz' })),
        ev(0, 'crash', 0.45, 1, { inst: 'drums' }),
      ];
    },
    teto: (bar) => {
      const t = chordTones(bar, 52, 70);
      return [
        ev(0, 'crash', 0.6, 1, { inst: 'drums' }),
        ...[8, 9, 10, 11, 12, 13, 14, 15].map((s, i) => ev(s, i < 4 ? 'tom-hi' : 'tom-lo', 0.55 + i * 0.05, 1, { inst: 'drums' })),
        ...[0, 3, 6].map((s, i) => ev(s, 'snare', 0.7 + i * 0.1, 1, { inst: 'drums' })),
        ...[0, 3, 6, 10].map((s, i) => ev(s, t.slice(i, i + 3), 0.85, 1, { inst: 'gtr' })).flatMap((e) => e.n.map((n) => ev(e.s, n, e.v, e.l, { inst: 'gtr' }))),
        ev(0, BASS_ROOT[((bar % 8) + 8) % 8], 1, 2, { inst: 'bass' }),
        ev(6, BASS_ROOT[((bar % 8) + 8) % 8] + 12, 0.85, 1, { inst: 'bass' }),
        ev(10, BASS_ROOT[((bar % 8) + 8) % 8] + 10, 0.8, 1, { inst: 'bass' }),
      ];
    },
  };

  /** 結局（兩小節 + 尾音），相對格數 0–31。全部收在 F 小調的 Fm9 或 D♭maj9 */
  const ENDING = {
    chifuyu: [
      // D♭maj9 → Fm9：鋼琴琶音往上，清音吉他與弦樂收尾
      ...[61, 65, 68, 72, 75, 77, 80, 84].map((n, i) => ev(i * 2, n, 0.62 + i * 0.03, 8, { inst: 'piano' })),
      ...[72, 77].map((n) => ev(0, n, 0.6, 16, { inst: 'strings' })),
      ...[68, 75, 79].map((n) => ev(16, n, 0.65, 24, { inst: 'strings' })),
      ...[53, 60, 63, 67, 68, 72].map((n) => ev(16, n, 0.7, 24, { inst: 'piano' })),
      ...[72, 75, 79, 84].map((n, i) => ev(16 + i * 3, n, 0.62, 12, { inst: 'cgtr' })),
      ev(16, 41, 0.9, 24, { inst: 'bass' }),
      ev(16, 'crash', 0.4, 1, { inst: 'drums' }),
    ],
    teto: [
      // 放克齊奏：1、2&、4 的齊擊，最後一擊落在 Fm9
      ...[[0, 1], [6, 0.9], [12, 0.95]].flatMap(([s, v]) => [
        ev(s, 'kick', v, 1, { inst: 'drums' }), ev(s, 'snare', v, 1, { inst: 'drums' }),
        ...[60, 65, 68].map((n) => ev(s, n, v, 1.5, { inst: 'gtr' })),
        ...[53, 60, 63].map((n) => ev(s, n, v * 0.9, 1.5, { inst: 'wurli' })),
      ]),
      ev(0, 37, 1, 2, { inst: 'bass' }), ev(6, 36, 0.9, 2, { inst: 'bass' }), ev(12, 32, 0.95, 2, { inst: 'bass' }),
      ...[14, 15].map((s) => ev(s, 'snare-mid', 0.7, 1, { inst: 'drums' })),
      ev(16, 'kick', 1, 1, { inst: 'drums' }), ev(16, 'crash', 0.7, 1, { inst: 'drums' }), ev(16, 'snare-rim', 0.9, 1, { inst: 'drums' }),
      ev(16, 29, 1, 20, { inst: 'bass' }),
      ...[56, 63, 67].map((n) => ev(16, n, 0.9, 20, { inst: 'wurli' })),
      ...[60, 63, 68].map((n) => ev(16, n, 0.95, 1.5, { inst: 'gtr' })),
    ],
    draw: [
      // 兩人交答：Rhodes 與鋼琴輪流，收在 D♭maj9（不分勝負的開放結尾）
      ...[65, 68, 72, 75].map((n) => ev(0, n, 0.6, 7, { inst: 'rhodes' })),
      ...[77, 80, 84].map((n, i) => ev(4 + i * 2, n, 0.6, 4, { inst: 'piano' })),
      ...[63, 67, 70].map((n) => ev(8, n, 0.55, 7, { inst: 'rhodes' })),
      ...[79, 82, 87].map((n, i) => ev(12 + i, n, 0.55, 4, { inst: 'piano' })),
      ...[61, 65, 68, 72, 75].map((n) => ev(16, n, 0.6, 24, { inst: 'rhodes' })),
      ...[80, 84, 87].map((n) => ev(16, n, 0.55, 24, { inst: 'strings' })),
      ev(16, 37, 0.8, 24, { inst: 'bass' }),
      ev(16, 'crash', 0.35, 1, { inst: 'drums' }),
    ],
  };

  // ───────── 主題曲（彩蛋）─────────
  /*
   * 對局中 16 軌任 5 軌同時響，比數條中間的按鈕就解鎖；按下去等到下一個 4 小節句頭前，
   * 用 2 小節鋪陳接進這首，播完再回到盤面控制的音樂（2026-12-05 和使用者討論定案）。
   *
   * 24 小節，約 46 秒：前奏 4｜主歌 8｜副歌 8｜尾奏 4。和弦沿用同一套：
   * 前奏＝前 4 小節、主歌與副歌＝整輪 8 小節、尾奏＝後 4 小節收在 Fm9。
   * - 前奏：鋼琴先彈副歌前半的旋律（預告），第 3 小節鼓和切分樂器才進來。
   * - 主歌：就是對局那 8 小節，16 軌全開（四條人聲用原本的音檔）。
   * - 副歌：新寫的旋律，千冬和テト齊唱；後 4 小節千冬加上方和聲。
   *   大鼓補上第 2、4 拍、弦樂加高八度、鋼琴 riff 降八度讓出人聲的音域。
   * - 尾奏：鋼琴彈副歌後半的旋律當回音，テト的人聲切片「パタンパタン／テトのばんだ」把話題帶回棋局。
   */
  const THEME_BARS = 24;
  const VOCAL_PRE = 0.25; // 副歌人聲音檔從第一拍前幾秒開始（「そ」的子音在拍子前面）
  const TB = { intro: 0, verse: 4, chorus: 12, outro: 20 };

  /** 拿對局 8 小節裡 [from, to) 小節的事件，搬到主題曲第 at 小節；fn 可以改事件，回傳 null 就丟掉 */
  function take(events, from, to, at, fn) {
    const out = [];
    for (const e of events) {
      const bar = Math.floor(e.s / 16);
      if (bar < from || bar >= to) continue;
      const c = Object.assign({}, e, { s: e.s + (at - from) * 16 });
      const r = fn ? fn(c, bar, e.s % 16) : c;
      if (r) out.push(r);
    }
    return out;
  }

  /*
   * 副歌（原創）。主歌兩人吵了一整輪，副歌發現合起來最好聽，但嘴上還是不認輸：
   *   そらいろと あかいろ    天空藍和紅色
   *   ふたりなら ひかるよ    兩個人一起就會發光
   *   けんかの つづきは      吵架的後續
   *   このうたの あとでね    等這首歌唱完再說喔
   * 「は」當助詞唱成「わ」。每兩小節一句，第 1、2、4 句同一個節奏（5＋4 個音），第 3 句拉長到最高音 F5。
   * [小節, 格, 音高, 長度, 歌詞]
   */
  const CHORUS_MEL = [
    [0, 0, 68, 2, 'そ'], [0, 2, 72, 2, 'ら'], [0, 4, 73, 1, 'い'], [0, 5, 72, 2, 'ろ'], [0, 7, 68, 5, 'と'],
    [0, 14, 65, 1, 'あ'], [0, 15, 67, 1, 'か'], [1, 0, 70, 2, 'い'], [1, 2, 72, 6, 'ろ'],
    [2, 0, 72, 2, 'ふ'], [2, 2, 75, 2, 'た'], [2, 4, 77, 1, 'り'], [2, 5, 75, 2, 'な'], [2, 7, 72, 5, 'ら'],
    [2, 14, 68, 1, 'ひ'], [2, 15, 70, 1, 'か'], [3, 0, 72, 2, 'る'], [3, 2, 75, 6, 'よ'],
    [4, 0, 73, 3, 'け'], [4, 3, 75, 1, 'ん'], [4, 4, 77, 2, 'か'], [4, 6, 75, 6, 'の'],
    [4, 14, 72, 1, 'つ'], [4, 15, 73, 1, 'づ'], [5, 0, 77, 2, 'き'], [5, 2, 75, 10, 'わ'],
    [6, 0, 75, 2, 'こ'], [6, 2, 75, 2, 'の'], [6, 4, 72, 1, 'う'], [6, 5, 70, 2, 'た'], [6, 7, 67, 5, 'の'],
    [6, 14, 68, 1, 'あ'], [6, 15, 70, 1, 'と'], [7, 0, 72, 2, 'で'], [7, 2, 68, 12, 'ね'],
  ];
  /** 千冬的上方和聲（副歌後 4 小節）：大多在三度上方；「き→わ」是 4–3 掛留（A♭→G）跟著主旋律 F→E♭ 走 */
  const CHORUS_HARM = [
    [4, 0, 77, 3, 'け'], [4, 3, 77, 1, 'ん'], [4, 4, 80, 2, 'か'], [4, 6, 80, 6, 'の'],
    [4, 14, 75, 1, 'つ'], [4, 15, 77, 1, 'づ'], [5, 0, 80, 2, 'き'], [5, 2, 79, 10, 'わ'],
    [6, 0, 79, 2, 'こ'], [6, 2, 79, 2, 'の'], [6, 4, 75, 1, 'う'], [6, 5, 75, 2, 'た'], [6, 7, 70, 5, 'の'],
    [6, 14, 72, 1, 'あ'], [6, 15, 75, 1, 'と'], [7, 0, 75, 2, 'で'], [7, 2, 72, 12, 'ね'],
  ];
  const melEvents = (rows, v = 0.82, shift = 0, inst) => rows.map(([b, s, n, l, lyric]) =>
    ev(b * 16 + s, n + shift, s === 0 || l >= 5 ? v : v * 0.9, l, inst ? { inst, lyric } : { lyric }));

  /** 片段：at 主題曲第幾格開始；loop 有音檔就播音檔（events 只拿來閃燈、對嘴），沒有就照 events 演奏；pre 音檔提早幾秒開始 */
  const seg = (at, events, extra) => Object.assign({ at, events }, extra);
  const at = (bar) => bar * 16;

  // 前奏：鋼琴雙八度彈副歌前兩句，第 4 小節尾接上行快句進主歌
  const introPiano = [
    ...melEvents(CHORUS_MEL.filter(([b]) => b < 4), 0.8),
    ...melEvents(CHORUS_MEL.filter(([b]) => b < 4), 0.62, -12),
    ...[75, 78, 80, 84].map((n, i) => ev(at(3) + 12 + i, n, 0.66 + i * 0.06, 1)),
  ];
  // 前奏第 4 小節的過門：拿掉原本的鬼音，換成主歌那種三連擊
  const introFill = (b) => b === 3
    ? [ev(at(3) + 10, 'snare-ghost', 0.32), ev(at(3) + 13, 'snare-ghost', 0.4), ev(at(3) + 14, 'snare-mid', 0.62), ev(at(3) + 15, 'snare-mid', 0.78)]
    : [];
  // 副歌：大鼓補上第 2、4 拍（原本沒有的才補）
  const chorusKick = () => {
    const out = take(kick, 0, 8, TB.chorus);
    for (let b = 0; b < 8; b++) for (const s of [4, 12]) {
      const step = at(TB.chorus + b) + s;
      if (!out.some((e) => e.s === step)) out.push(ev(step, 'kick', 0.72));
    }
    return out;
  };
  // 尾奏最後一小節（Fm9）：一下齊擊，讓它響完就接回對局
  const FINAL = at(TB.outro + 3);
  const fin = {
    strings: [68, 72, 75, 79].map((n) => ev(FINAL, n, 0.6, 14)),
    rhodes: [63, 67, 68, 72].map((n) => ev(FINAL, n, 0.7, 12)),
    cgtr: [72, 75, 79, 84].map((n, i) => ev(FINAL + i * 2, n, 0.6, 10)),
    bass: [ev(FINAL, 29, 1, 12)],
    s808: [ev(FINAL, 41, 0.95, 10, { slide: -12, slideAt: 6 * S808, slideT: 4 * S808 })],
    kick: [ev(FINAL, 'kick', 1)],
    snare: [ev(FINAL, 'crash', 0.6), ev(FINAL, 'snare-rim', 0.8)],
    wurli: [56, 63, 67].map((n) => ev(FINAL, n, 0.75, 10)),
  };
  // 尾奏的前三小節：照主歌後半，第 3 小節（Cm7）拿掉鼓、吉他切音，讓鋼琴的回音露出來
  const outro = (events, keepBar3 = true) => take(events, 4, 7, TB.outro, (e, bar) => (bar === 6 && !keepBar3 ? null : e));
  const outroPiano = melEvents(CHORUS_MEL.filter(([b]) => b >= 4), 0.74, 0).map((e) => Object.assign(e, { s: e.s - at(4) + at(TB.outro) }));
  const crash = (bar, v = 0.5) => ev(at(bar), 'crash', v);

  const THEME_TRACKS = {
    chifuyu: [
      // c-lead：主歌用原本的音檔；副歌的音檔還沒渲染時用佔位音色唱旋律（佔位的力度壓低，齊唱兩條疊起來才不會蓋過伴奏）
      [seg(at(TB.verse), lead, { loop: 'chifuyu-0' }), seg(at(TB.chorus), melEvents(CHORUS_MEL, 0.7), { loop: 'theme-chifuyu-0', pre: VOCAL_PRE })],
      // c-cgtr
      [seg(0, [...take(cgtr, 0, 4, TB.intro), ...take(cgtr, 0, 8, TB.verse), ...take(cgtr, 0, 8, TB.chorus), ...outro(cgtr), ...fin.cgtr])],
      // c-piano：前奏彈旋律、主歌 riff、副歌 riff 降八度、尾奏彈副歌後半的旋律
      [seg(0, [...introPiano, ...take(piano, 0, 8, TB.verse), ...take(piano, 0, 8, TB.chorus, (e) => Object.assign(e, { n: e.n - 12, v: e.v * 0.85 })), ...outroPiano])],
      // c-808
      [seg(0, [...take(s808, 0, 4, TB.intro), ...take(s808, 0, 8, TB.verse), ...take(s808, 0, 8, TB.chorus), ...outro(s808), ...fin.s808])],
      // c-strings：副歌加高八度
      [seg(0, [...take(strings, 0, 4, TB.intro), ...take(strings, 0, 8, TB.verse),
        ...take(strings, 0, 8, TB.chorus), ...take(strings, 0, 8, TB.chorus, (e) => Object.assign(e, { n: e.n + 12, v: 0.42 })),
        ...outro(strings), ...fin.strings])],
      // c-rhodes
      [seg(0, [...take(rhodes, 0, 4, TB.intro), ...take(rhodes, 0, 8, TB.verse), ...take(rhodes, 0, 8, TB.chorus), ...outro(rhodes), ...fin.rhodes])],
      // c-pizz：前奏不進
      [seg(0, [...take(pizz, 0, 8, TB.verse), ...take(pizz, 0, 8, TB.chorus), ...outro(pizz)])],
      // c-harmony：主歌原本的「あー」；副歌後 4 小節的上方和聲（音檔和主旋律一樣從副歌開頭算 8 小節）
      [seg(at(TB.verse), harmony, { loop: 'chifuyu-7' }), seg(at(TB.chorus), melEvents(CHORUS_HARM, 0.66), { loop: 'theme-chifuyu-7', pre: VOCAL_PRE })],
    ],
    teto: [
      // t-hook：主歌原本的回嘴；副歌和千冬齊唱同一條旋律。
      // 副歌拉大 3 dB（2026-12-06 使用者說テト太小聲）：兩人響度本來只差 0.6 LUFS，但千冬的聲音比較亮，齊唱時會把テト蓋掉。
      // 加在播放端（gain，dB），不改音檔：音檔峰值已經 −1.7 dBFS，再大打包時會被限幅
      [seg(at(TB.verse), hook, { loop: 'teto-0' }), seg(at(TB.chorus), melEvents(CHORUS_MEL, 0.62), { loop: 'theme-teto-0', pre: VOCAL_PRE, gain: 3 })],
      // t-kick：前奏第 4 小節尾加兩下推進
      [seg(0, [...take(kick, 0, 4, TB.intro), ev(at(3) + 11, 'kick', 0.62), ev(at(3) + 14, 'kick', 0.74),
        ...take(kick, 0, 8, TB.verse), ...chorusKick(), ...outro(kick, false), ...fin.kick])],
      // t-bass
      [seg(0, [...take(bass, 0, 4, TB.intro), ...take(bass, 0, 8, TB.verse), ...take(bass, 0, 8, TB.chorus), ...outro(bass), ...fin.bass])],
      // t-rstab：前奏第 3 小節才進
      [seg(0, [...take(rstab, 2, 4, 2), ...take(rstab, 0, 8, TB.verse), ...take(rstab, 0, 8, TB.chorus), ...outro(rstab)])],
      // t-wurli
      [seg(0, [...take(wurli, 2, 4, 2), ...take(wurli, 0, 8, TB.verse), ...take(wurli, 0, 8, TB.chorus), ...outro(wurli), ...fin.wurli])],
      // t-snare：前奏開頭一下鈸、第 3 小節軍鼓進；主歌、副歌開頭和副歌後半各一下鈸
      [seg(0, [crash(0, 0.55), ...take(snare, 2, 4, 2, (e, bar, s) => (bar === 3 && s >= 7 && e.n === 'snare-ghost' ? null : e)), ...introFill(3),
        crash(TB.verse), ...take(snare, 0, 8, TB.verse),
        crash(TB.chorus, 0.6), crash(TB.chorus + 4, 0.45), ...take(snare, 0, 8, TB.chorus),
        ...outro(snare, false), ...fin.snare])],
      // t-guitar
      [seg(0, [...take(guitar, 2, 4, 2), ...take(guitar, 0, 8, TB.verse), ...take(guitar, 0, 8, TB.chorus), ...outro(guitar, false)])],
      // t-chops：主歌原本的切片；尾奏放切片音檔的後 4 小節（パタンパタン／テトのばんだ ×2）
      [seg(at(TB.verse), chops, { loop: 'teto-7' }), seg(at(TB.outro), chops, { loop: 'teto-7', from: at(4), len: at(4) })],
    ],
  };

  /** 主題曲前的鋪陳（2 小節，相對格數 0–31）。bar：鋪陳開始時對局循環在第幾小節（和弦跟著它走） */
  function themeBuild(bar) {
    const b0 = ((bar % BARS) + BARS) % BARS;
    const a = chordTones(b0, 60, 84);
    const b = chordTones(b0 + 1, 67, 96);
    const pick = (list, i) => list[Math.min(i, list.length - 1)];
    return [
      // 清音吉他八分音符往上爬，第二小節換撥奏弦樂十六分音符，最後一拍留白
      ...[0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => ev(s, pick(a, i), 0.46 + i * 0.03, 3, { inst: 'cgtr' })),
      ...Array.from({ length: 12 }, (_, i) => ev(16 + i, pick(b, i), 0.55 + i * 0.03, 2, { inst: 'pizz' })),
      // 軍鼓輕輕滾奏：八分音符 → 十六分音符，越來越大聲
      ...[0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => ev(s, 'snare-mid', 0.26 + i * 0.02, 1, { inst: 'drums' })),
      ...Array.from({ length: 12 }, (_, i) => ev(16 + i, 'snare-mid', 0.4 + i * 0.045, 1, { inst: 'drums' })),
      // 808 從根音一路滑上去一個八度
      ev(0, BASS_ROOT[b0] + 12, 0.8, 28, { inst: 'slide808', slide: 12, slideAt: 0, slideT: 27 * S808 }),
    ];
  }

  /*
   * 主題曲歌詞（遊戲裡 LED 牆顯示用；整理好的歌詞表在 studio/THEME-LYRICS.md）。
   * 每一句 { side, slot, at, end, syl }：side 誰唱（chifuyu／teto／both）；slot 顯示的位置
   * （left 千冬名字的位置、right テト名字的位置、center 中間）；[at, end) 這句留在牆上的格數（主題曲的格）；
   * syl 每個音節 { s 出聲的格, t 字, sp 前面空一格 }。主歌的字和對局循環一樣（studio/lyrics.json），一個音節對一個音符。
   */
  const VERSE_WORDS = {
    lead: ['ね え テ ト', 'か て る の', 'み て て', 'か ど だ よ', 'ぱ た ぱ た', 'そ ら い ろ', 'つ ぎ の て', 'あ ら ら'],
    hook: ['ど う し た の', 'あ た り ま え', 'な に す る の', 'う そ で しょ ー', 'や め て よ ー', 'ま け な い よ', 'こ こ に お く', 'ぜ ん ぶ あ か'],
    chops: ['パ タ ン パ タ ン', 'テ ト の ば ん だ'],
  };
  // 副歌顯示的字（「は」唱成「わ」，顯示照寫法）
  const CHORUS_TEXT = ['そらいろと あかいろ', 'ふたりなら ひかるよ', 'けんかの つづきは', 'このうたの あとでね'];
  /** 對局循環第 loopBar 小節的音符配上 words，搬到主題曲第 themeBar 小節 */
  function verseSyl(events, loopBar, words, themeBar) {
    const steps = events.filter((e) => Math.floor(e.s / 16) === loopBar).map((e) => Math.round(e.s) % 16).sort((a, b) => a - b);
    const ws = words.split(' ');
    return steps.map((s, i) => ({ s: at(themeBar) + s, t: ws[i] || '' }));
  }
  const THEME_LYRICS = (() => {
    const out = [{ side: 'both', slot: 'center', at: 0, end: at(TB.verse) - 1, title: true, syl: [{ s: 0, t: 'パタパタ・リバーシ' }] }];
    for (let b = 0; b < 8; b++) {
      const tb = TB.verse + b;
      out.push({ side: 'chifuyu', slot: 'left', at: at(tb) - 1, end: at(tb + 1) - 1, syl: verseSyl(lead, b, VERSE_WORDS.lead[b], tb) });
      out.push({ side: 'teto', slot: 'right', at: at(tb) + 6, end: at(tb + 1) - 1, syl: verseSyl(hook, b, VERSE_WORDS.hook[b], tb) });
    }
    CHORUS_TEXT.forEach((text, k) => {
      const rows = CHORUS_MEL.filter(([b]) => Math.floor(b / 2) === k);
      const syl = [];
      let sp = false;
      for (const c of text) {
        if (c === ' ') { sp = true; continue; }
        const [b, s] = rows[syl.length];
        syl.push({ s: at(TB.chorus + b) + s, t: c, sp });
        sp = false;
      }
      const start = at(TB.chorus + 2 * k) - (k ? 4 : 1); // 提早一拍出現（第一句接在主歌最後一句後面，只提早一格）
      const end = k < 3 ? at(TB.chorus + 2 * k + 2) - 4 : at(TB.outro);
      out.push({ side: 'both', slot: 'center', at: start, end, syl });
    });
    // 尾奏：テト的切片「パタンパタン／テトのばんだ」×2（切片音檔的後 4 小節）
    for (let b = 0; b < 4; b++) {
      const tb = TB.outro + b;
      out.push({ side: 'teto', slot: 'right', at: at(tb) + 1, end: b < 3 ? at(tb + 1) + 1 : THEME_BARS * 16, syl: verseSyl(chops, 4 + b, VERSE_WORDS.chops[b % 2], tb) });
    }
    return out;
  })();

  /** 主題曲第 bar 小節用對局循環的哪一小節的和弦（落子音效、佔角過門要對上和聲） */
  const themeChordBar = (bar) => (bar < TB.verse ? bar
    : bar < TB.outro ? (bar - TB.verse) % BARS
      : bar < THEME_BARS - 1 ? bar - TB.outro + 4 : BARS - 1);

  const THEME = {
    title: 'パタパタ・リバーシ',
    bars: THEME_BARS,
    sections: [
      { name: '前奏', bar: TB.intro, bars: 4 }, { name: '主歌', bar: TB.verse, bars: 8 },
      { name: '副歌', bar: TB.chorus, bars: 8 }, { name: '尾奏', bar: TB.outro, bars: 4 },
    ],
    tracks: THEME_TRACKS,
    build: themeBuild,
    buildSteps: 32,
    chorus: { melody: CHORUS_MEL, harmony: CHORUS_HARM, bar: TB.chorus, bars: 8 },
    vocalPre: VOCAL_PRE,
    lyrics: THEME_LYRICS,
    chordBar: themeChordBar,
  };

  window.STUDIO_SONG = {
    title: '千冬 × テト（Claude 版）',
    bpm: BPM, bars: BARS, steps: STEPS, beatsPerBar: 4, stepsPerBeat: 4,
    key: 'F 小調（A♭ 大調）',
    swing: 0.54,
    chords: CHORDS,
    tracks: TRACKS,
    bed: BED,
    chordTones,
    corner: CORNER,
    ending: ENDING,
    endingSteps: 32,
    theme: THEME,
  };
})();
