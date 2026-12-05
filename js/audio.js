/* HW07 — sample sequencer, original score, and classic-script GameAudio API. */
(function () {
  'use strict';

  const BPM = 120;
  const MICROSECONDS_PER_BEAT = Math.round(60_000_000 / BPM);
  const BEAT = MICROSECONDS_PER_BEAT / 1_000_000;
  const STEP = BEAT / 4;
  const STEPS_PER_BAR = 16;
  const LOOP_BARS = 8;
  const LOOP_STEPS = LOOP_BARS * STEPS_PER_BAR;
  const LOOP_TIME = LOOP_STEPS * STEP;
  const KEY_SIGNATURE = { sharps: -1, minor: true };
  const SIDES = ['chifuyu', 'teto'];

  // Events: [sixteenth-note offset in the bar, MIDI key(s), length in steps, velocity].
  function phrase(...bars) {
    return bars.flatMap((bar, index) => bar.flatMap(([step, keys, length, velocity]) =>
      [].concat(keys).map(key => ({ step: index * STEPS_PER_BAR + step, key, length, velocity }))));
  }

  function loopPhrase(...bars) {
    return phrase(...Array.from({ length: LOOP_BARS }, (_, index) => bars[index % bars.length]));
  }

  const instruments = {
    piano: { program: 0, attack: .004, release: .17, sustain: .52 },
    rhodes: { program: 4, attack: .007, release: .14, sustain: .62 },
    pluck: { program: 4, bank: 'rhodes', attack: .016, release: .055, sustain: .24 },
    clean: { program: 27, attack: .009, release: .070, sustain: .38 },
    muted: { program: 28, attack: .003, release: .09, sustain: .29 },
    bass: { program: 33, attack: .008, release: .058, sustain: .88 },
    pizz: { program: 45, attack: .005, release: .10, sustain: .37 },
    strings: { program: 48, attack: .12, release: .22, sustain: .9 },
    flute: { program: 73, attack: .032, release: .095, sustain: .78 },
    fluteLead: { program: 73, bank: 'flute', offset: .028, attack: .01, release: .095, sustain: .78 },
    kit: { program: 0, attack: .0015, release: .06, sustain: .55, percussion: true },
    tightkit: { program: 0, attack: .0015, release: .04, sustain: .55, percussion: true },
  };

  // Electronic funk: Dm(add9) | Bbmaj7 | Gm7 | A7(b9).
  const tracks = {
    chifuyu: [
      { name: '柔音短句', instrument: 'pluck', gain: .19, pan: -.23, high: 290, low: 1900,
        notes: loopPhrase([[7, 76, 1, 79], [15, 74, 1, 64]], [[7, 74, 1, 77]],
          [[7, 77, 1, 78], [15, 74, 1, 66]], [[7, 76, 1, 77], [10, 73, 1, 68]]) },
      { name: '鋼琴跑句', instrument: 'piano', gain: .21, pan: -.26, high: 300, low: 4500,
        notes: loopPhrase(
          [[0, [65, 69], 1, 74], [4, [62, 65], 1, 67], [8, 74, 1, 88],
            [9, 77, 1, 75], [10, 81, 1, 77], [11, 76, 1, 72]],
          [[0, [62, 69], 1, 74], [4, [65, 70], 1, 68], [8, 77, 1, 86],
            [9, 81, 1, 74], [10, 82, 1, 77], [12, 86, 1, 93], [13, 84, 1, 73],
            [14, 81, 1, 74], [15, 77, 1, 69]],
          [[0, [67, 70], 1, 76], [4, [74, 77], 1, 69], [8, 82, 1, 90],
            [9, 79, 1, 76], [10, 77, 1, 74], [12, 74, 1, 86], [13, 70, 1, 73], [14, 67, 1, 71]],
          [[0, [64, 67], 1, 76], [5, 70, 1, 70], [6, 72, 1, 68],
            [7, 73, 1, 73], [8, 76, 1, 88], [9, 79, 1, 76], [10, 82, 1, 77], [12, [73, 85], 1, 91]]) },
      { name: '悶弦點拍', instrument: 'muted', gain: .11, pan: -.39, high: 320, low: 2700,
        notes: loopPhrase([[5, 62, 1, 64], [12, 57, 1, 57]], [[5, 58, 1, 65], [12, 62, 1, 56]],
          [[5, 62, 1, 64], [12, 58, 1, 58]], [[5, 61, 1, 65], [9, 57, 1, 58]]) },
      { name: '鋼琴低音部', instrument: 'piano', gain: .15, pan: .21, high: 160, low: 2700,
        notes: loopPhrase([[4, [53, 57], 2, 78], [12, [53, 57], 1, 70]],
          [[4, [53, 57], 2, 77], [12, [53, 57], 1, 70]],
          [[4, [50, 53], 2, 79], [12, [50, 53], 1, 72]],
          [[4, [52, 55], 2, 78], [12, [52, 55], 1, 70]]) },
      { name: '閉鈸與半開鈸', instrument: 'kit', gain: .15, pan: .23, high: 2900, low: 11000,
        notes: loopPhrase([[0, 42, 1, 52], [2, 42, 1, 79], [6, 42, 1, 75], [8, 42, 1, 52],
          [10, 42, 1, 77], [14, 46, 1, 67]],
        [[0, 42, 1, 53], [2, 42, 1, 79], [6, 46, 1, 65], [8, 42, 1, 51],
          [10, 42, 1, 80], [13, 42, 1, 47], [14, 42, 1, 77]],
        [[0, 42, 1, 52], [2, 42, 1, 81], [6, 42, 1, 76], [8, 42, 1, 53],
          [10, 42, 1, 78], [14, 46, 1, 67]],
        [[0, 42, 1, 52], [2, 42, 1, 78], [6, 42, 1, 77], [8, 42, 1, 53], [10, 42, 1, 75]]) },
      { name: '弦樂氛圍', gain: .11, pan: -.12, high: 285, low: 2700, parts: [
        { instrument: 'strings', notes: loopPhrase([[0, [65, 76], 13, 63]], [[0, [65, 69], 13, 61]],
          [[0, [65, 70], 13, 62]], [[0, [64, 70], 10, 65]]) },
        { instrument: 'pizz', notes: loopPhrase([[13, 69, 1, 63]], [[12, 74, 1, 62]],
          [[13, 70, 1, 63]], [[14, 67, 1, 60]]) },
      ] },
      { name: '人聲主旋律', instrument: 'fluteLead', vocal: 'chifuyu_vox_0', gain: .18, pan: -.04, high: 235, low: 3200,
        notes: loopPhrase([[0, 65, 2, 83], [6, 69, 2, 82], [14, 74, 1, 77]],
          [[0, 65, 2, 82], [6, 69, 2, 81], [14, 74, 1, 76]],
          [[0, 67, 2, 84], [6, 70, 2, 82], [14, 74, 1, 77]],
          [[0, 64, 2, 83], [6, 67, 2, 81], [14, 69, 1, 76]]) },
      { name: '人聲長和聲', instrument: 'rhodes', vocal: 'chifuyu_vox_1', gain: .11, pan: .12, high: 195, low: 2500,
        notes: loopPhrase([[0, 53, 6, 68], [8, 57, 7, 64]], [[0, 58, 6, 67], [8, 62, 7, 64]],
          [[0, 58, 6, 68], [8, 55, 7, 65]], [[0, 57, 6, 68], [8, 61, 7, 64]]) },
    ],
    teto: [
      { name: '切分大鼓', instrument: 'kit', gain: .42, pan: 0, high: 35, low: 3900,
        notes: loopPhrase([[0, 36, 1, 114], [6, 36, 1, 84], [8, 36, 1, 105]],
          [[0, 36, 1, 115], [7, 36, 1, 97], [10, 36, 1, 106], [14, 36, 1, 83]],
          [[0, 36, 1, 115], [6, 36, 1, 85], [8, 36, 1, 106]],
          [[0, 36, 1, 115], [7, 36, 1, 92], [10, 36, 1, 106]]) },
      { name: '背拍軍鼓', instrument: 'kit', gain: .34, pan: .04, high: 150, low: 8600,
        notes: loopPhrase([[4, 38, 1, 105], [12, 38, 1, 111]],
          [[4, 38, 1, 104], [11, 38, 1, 53], [12, 38, 1, 112]],
          [[4, 38, 1, 106], [12, 38, 1, 111]],
          [[4, 38, 1, 105], [12, 38, 1, 110]]) },
      { name: '電貝斯 Riff', instrument: 'bass', gain: .77, pan: 0, high: 29, low: 2450, bassDrive: true,
        notes: loopPhrase(
          [[0, 38, 2, 117], [3, 26, 1, 105], [7, 45, 1, 109], [13, 38, 1, 105], [14, 36, 1, 100]],
          [[0, 34, 2, 116], [3, 34, 1, 103], [7, 41, 1, 101], [8, 45, 1, 108]],
          [[0, 31, 2, 117], [3, 31, 1, 103], [5, 34, 1, 102], [7, 38, 1, 107], [15, 31, 1, 103]],
          [[0, 33, 2, 116], [3, 33, 1, 103], [12, 40, 1, 105], [13, 33, 1, 103], [15, 45, 1, 94]],
          [[0, 38, 2, 117], [3, 26, 1, 105], [7, 45, 1, 109], [13, 38, 1, 105], [14, 36, 1, 100]],
          [[0, 34, 2, 116], [3, 34, 1, 103], [7, 41, 1, 101], [8, 45, 1, 108]],
          [[0, 31, 2, 117], [3, 31, 1, 103], [5, 34, 1, 102], [7, 38, 1, 107], [15, 34, 1, 100]],
          [[0, 33, 2, 116], [3, 33, 1, 103], [12, 40, 1, 105], [13, 33, 1, 103], [15, 37, 1, 102]]) },
      { name: '電鋼琴短和弦', instrument: 'rhodes', gain: .16, pan: -.17, high: 205, low: 2650,
        notes: loopPhrase([[4, [53, 57, 64], 2, 73], [8, [57, 62, 65], 1, 61]],
          [[4, [53, 57, 62], 2, 72], [8, [53, 58, 62], 1, 61]],
          [[4, [53, 58, 62], 2, 73], [8, [55, 58, 65], 1, 62]],
          [[4, [55, 58, 61], 2, 75], [8, [52, 55, 61], 1, 64]]) },
      { name: '通鼓過門', instrument: 'kit', gain: .18, pan: -.15, high: 115, low: 4900,
        notes: loopPhrase([], [[11, 50, 1, 77], [13, 45, 1, 82]], [], [[14, 45, 1, 79]],
          [], [[11, 50, 1, 77], [13, 45, 1, 82]], [], []) },
      { name: '清音吉他切分', instrument: 'clean', gain: .21, pan: .29, high: 240, low: 3300,
        notes: loopPhrase([[2, [57, 62, 65], 1, 79], [6, [62, 65, 69], 1, 84], [11, [57, 62, 65], 1, 72]],
          [[2, [57, 62, 65], 1, 78], [6, [58, 62, 65], 1, 83], [13, [57, 62, 65], 1, 73]],
          [[2, [58, 62, 65], 1, 80], [6, [58, 62, 67], 1, 84], [11, [58, 62, 65], 1, 74]],
          [[2, [58, 61, 67], 1, 79], [6, [57, 61, 64], 1, 82], [9, [58, 61, 67], 1, 73]]) },
      { name: '人聲節奏短句', instrument: 'pizz', vocal: 'teto_vox_0', gain: .19, pan: .12, high: 235, low: 4100,
        notes: loopPhrase([[0, 57, 1, 87], [3, 62, 1, 85], [5, 65, 1, 93], [8, 64, 2, 77]],
          [[0, 58, 1, 89], [3, 62, 1, 86], [5, 65, 1, 92], [8, 57, 2, 76]],
          [[0, 55, 1, 90], [3, 58, 1, 86], [5, 62, 1, 94], [8, 65, 2, 77]],
          [[0, 57, 1, 89], [3, 61, 1, 86], [5, 67, 1, 93], [8, 58, 2, 78]]) },
      { name: '人聲 Hook', instrument: 'rhodes', vocal: 'teto_vox_1', gain: .22, pan: .09, high: 195, low: 3700,
        notes: loopPhrase([[1, 62, 2, 86], [4, 65, 1, 80], [7, 69, 2, 91], [10, 64, 3, 86]],
          [[1, 62, 2, 85], [4, 65, 1, 82], [7, 69, 2, 90], [10, 70, 3, 87]],
          [[1, 62, 2, 86], [4, 65, 1, 82], [7, 67, 2, 89], [10, 70, 3, 87]],
          [[1, 61, 2, 85], [4, 64, 1, 83], [7, 67, 2, 90], [10, 58, 2, 86]]) },
    ],
  };

  const alternatePianoNotes = {
    flourish: loopPhrase(
      [[0, 74, 2, 84], [4, 77, 1, 80], [6, 77, 1, 70], [7, 81, 1, 75], [8, 86, 1, 93],
        [9, 81, 1, 76], [10, 77, 1, 78], [11, 76, 1, 72], [12, 74, 1, 87]],
      [[0, 77, 2, 84], [4, 74, 1, 81], [7, 77, 1, 72], [8, 81, 1, 87],
        [9, 82, 1, 76], [10, 86, 1, 89], [11, 82, 1, 74], [12, [77, 89], 1, 92],
        [13, 86, 1, 77], [14, 82, 1, 74], [15, 77, 1, 69]],
      [[0, 79, 2, 84], [4, 82, 1, 81], [8, 86, 1, 91], [9, 82, 1, 76],
        [10, 79, 1, 78], [11, 77, 1, 72], [12, 74, 1, 87], [13, 77, 1, 74], [14, 79, 1, 75]],
      [[0, 76, 2, 84], [4, 79, 1, 80], [6, 81, 1, 72], [7, 82, 1, 74],
        [8, 85, 1, 89], [9, 88, 1, 79], [10, 85, 1, 76], [11, 82, 1, 72], [12, 81, 1, 86]],
      [[0, 74, 2, 84], [4, 77, 1, 81], [7, 76, 1, 72], [8, 77, 1, 89],
        [9, 81, 1, 77], [10, 86, 1, 90], [11, 88, 1, 75], [12, [74, 86], 1, 90]],
      [[0, 77, 2, 84], [4, 74, 1, 81], [7, 77, 1, 72], [8, 81, 1, 87],
        [9, 82, 1, 76], [10, 86, 1, 88], [11, 89, 1, 77], [12, 86, 1, 91],
        [13, 82, 1, 77], [14, 81, 1, 73]],
      [[0, 79, 2, 85], [4, 82, 1, 81], [7, 86, 1, 73], [8, 89, 1, 92],
        [9, 86, 1, 77], [10, 82, 1, 78], [11, 79, 1, 74], [12, 77, 1, 87],
        [13, 74, 1, 73], [14, 79, 1, 76]],
      [[0, 76, 2, 84], [4, 79, 1, 81], [6, 81, 1, 73], [7, 82, 1, 75],
        [8, 85, 1, 89], [9, 88, 1, 78], [10, 85, 1, 76], [11, 82, 1, 73], [12, [73, 85], 1, 92]]),
    chords: loopPhrase(
      [[4, [65, 69, 74], 1, 75], [8, [65, 69, 76], 1, 81], [14, [62, 69], 1, 66]],
      [[4, [62, 65, 69], 1, 75], [8, [62, 65, 74], 1, 81], [14, [65, 70], 1, 66]],
      [[4, [58, 62, 67], 1, 75], [8, [58, 62, 74], 1, 81], [14, [62, 67], 1, 66]],
      [[4, [61, 64, 67], 1, 75], [8, [57, 61, 64], 1, 81], [12, [61, 67], 1, 68]]),
    reply: loopPhrase(
      [[4, [62, 65], 1, 71], [8, 77, 1, 86], [10, 76, 1, 76], [12, 74, 1, 81]],
      [[4, [62, 65], 1, 71], [8, 74, 1, 86], [10, 77, 1, 76], [12, 74, 1, 81]],
      [[4, [58, 62], 1, 71], [8, 67, 1, 86], [10, 74, 1, 76], [12, 70, 1, 81]],
      [[4, [61, 64], 1, 71], [8, 69, 1, 86], [10, 76, 1, 76], [12, 73, 1, 81]]),
  };

  const bed = [
    { instrument: 'rhodes', gain: .16, notes: loopPhrase([[0, [50, 57], 4, 69], [8, [53, 57], 2, 57]],
      [[0, [46, 53], 4, 66], [8, [50, 57], 2, 55]], [[0, [43, 50], 4, 69], [8, [53, 58], 2, 56]],
      [[0, [45, 52], 4, 69], [8, [49, 55], 2, 58]]) },
    { instrument: 'kit', gain: .14, notes: loopPhrase(
      [[0, 36, 1, 57], [4, 37, 1, 66], [8, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 64], [10, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 66], [8, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 65], [10, 36, 1, 55], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 66], [8, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 64], [10, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 66], [8, 36, 1, 53], [12, 37, 1, 68]],
      [[0, 36, 1, 57], [4, 37, 1, 65], [10, 36, 1, 55], [12, 37, 1, 68], [14, 42, 1, 56]]) },
  ];

  const corners = {
    chifuyu: { bars: 1, vocal: 'chifuyu_bonus', parts: [
      { instrument: 'flute', gain: .24, notes: phrase([[0, 81, 3, 88], [4, 82, 2, 92], [8, 81, 5, 87]]) },
      { instrument: 'pluck', gain: .17, notes: phrase([[2, 69, 1, 73], [6, 70, 1, 77], [11, 69, 1, 69]]) },
    ] },
    teto: { bars: 1, vocal: 'teto_bonus', parts: [
      { instrument: 'rhodes', gain: .25, notes: phrase([[0, 57, 2, 97], [3, 58, 1, 93], [5, 69, 2, 97], [9, 57, 4, 86]]) },
      { instrument: 'kit', gain: .27, notes: phrase([[2, 50, 2, 92], [6, 45, 2, 89], [10, 50, 1, 83], [12, 45, 3, 97]]) },
      { instrument: 'clean', gain: .12, notes: phrase([[2, [57, 61, 64], 1, 73], [7, [58, 61, 67], 1, 70],
        [12, [57, 61, 64], 1, 78]]) },
    ] },
  };

  const endings = {
    chifuyu: { bars: 2, vocal: 'chifuyu_ending', parts: [
      { instrument: 'flute', gain: .28, notes: phrase([[0, 70, 4, 87], [5, 74, 3, 82], [9, 77, 5, 89]],
        [[0, 76, 5, 92], [7, 77, 3, 82], [11, 74, 4, 80]]) },
      { instrument: 'piano', gain: .23, notes: phrase([[0, [55, 58, 62, 65], 8, 76], [10, 70, 4, 65]],
        [[0, [50, 57, 65, 76], 14, 80]]) },
      { instrument: 'pluck', gain: .15, notes: phrase([[3, 70, 1, 73], [12, 77, 1, 74]], [[3, 69, 1, 74], [10, 74, 2, 67]]) },
    ] },
    teto: { bars: 2, vocal: 'teto_ending', parts: [
      { instrument: 'rhodes', gain: .26, notes: phrase([[0, 57, 2, 94], [3, 61, 2, 91], [7, 64, 2, 97], [11, 67, 3, 93]],
        [[0, 65, 4, 96], [5, 64, 3, 89], [10, 62, 5, 90]]) },
      { instrument: 'bass', gain: .58, notes: phrase([[0, 33, 2, 112], [3, 33, 1, 102], [6, 37, 1, 104],
        [8, 40, 1, 106], [10, 33, 2, 111]], [[0, 26, 3, 115], [5, 38, 1, 101], [8, 26, 4, 109]]) },
      { instrument: 'clean', gain: .15, notes: phrase([[2, [58, 61, 67], 1, 76], [6, [57, 61, 64], 1, 80]],
        [[2, [57, 62, 65], 1, 81], [6, [62, 65, 69], 1, 74]]) },
      { instrument: 'kit', gain: .33, notes: phrase([[0, 36, 2, 114], [4, 38, 2, 106], [7, 38, 1, 58],
        [10, 36, 2, 108], [12, 38, 2, 109], [14, 50, 1, 85], [15, 45, 1, 89]],
        [[0, 36, 1, 109], [4, 38, 1, 96], [8, 36, 1, 100]]) },
    ] },
    draw: { bars: 2, parts: [
      { instrument: 'piano', gain: .22, notes: phrase([[0, [46, 53, 58, 62], 9, 73], [10, 69, 4, 65]],
        [[0, [50, 57, 64, 65], 14, 76]]) },
      { instrument: 'rhodes', gain: .17, notes: phrase([[2, 74, 3, 75], [7, 77, 5, 74]],
        [[0, 76, 4, 73], [5, 69, 3, 69], [10, 74, 4, 77]]) },
      { instrument: 'flute', gain: .18, notes: phrase([[0, 70, 6, 71], [8, 74, 5, 70]], [[0, 69, 7, 73], [9, 65, 5, 69]]) },
    ] },
  };

  // The offline tool exports these very events to MIDI. The site always loads this as a classic script.
  if (typeof window === 'undefined' && typeof module !== 'undefined') {
    module.exports = {
      BPM, MICROSECONDS_PER_BEAT, STEPS_PER_BAR, LOOP_BARS, KEY_SIGNATURE,
      instruments, tracks, alternatePianoNotes, corners, endings,
    };
    return;
  }

  const SCHEDULER_MS = 20;
  const LOOKAHEAD = .175;
  const MIN_LEAD = .004;
  const MOVE_LIMIT_PER_STEP = 3;
  const levels = { chifuyu: Array(8).fill(0), teto: Array(8).fill(0) };
  const subscribers = new Set();
  const banks = new Map();
  const voices = new Map();
  const overrides = { chifuyu: Array(8).fill(null), teto: Array(8).fill(null) };
  const sources = { chifuyu: Array(8).fill('pattern'), teto: Array(8).fill('pattern') };
  const buckets = notes => {
    const byStep = Array.from({ length: LOOP_STEPS }, () => []);
    for (const note of notes) byStep[note.step].push(note);
    return byStep;
  };
  for (const part of bed) part.byStep = buckets(part.notes);
  for (const track of [...tracks.chifuyu, ...tracks.teto]) {
    track.patterns = (track.parts ?? [track]).map(({ instrument, notes }) => ({
      instrument,
      byStep: buckets(notes),
    }));
  }
  const pianoPatterns = {
    original: tracks.chifuyu[1].patterns[0].byStep,
    ...Object.fromEntries(Object.entries(alternatePianoNotes).map(([name, notes]) => [name, buckets(notes)])),
  };

  let context;
  let master;
  let compressor;
  let session;
  let ready = false;
  let decoding;
  let progress = 0;
  let volume = .85;
  let pianoVariant = 'original';
  let drumKit = 'kit';
  const progressListeners = new Set();

  function clampLevel(value) {
    return Math.max(0, Math.min(1, value));
  }

  function gainNode(value, destination) {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(destination);
    return node;
  }

  function createContext() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('目前瀏覽器不支援 Web Audio API。');
    context = new Context({ latencyHint: 'interactive' });
    master = gainNode(volume, context.destination);
    const limiter = context.createWaveShaper();
    limiter.curve = Float32Array.from({ length: 4097 }, (_, index) => {
      const x = index / 2048 - 1;
      const peak = Math.abs(x);
      return peak <= .65 ? x : Math.sign(x) * (.65 + .27 * Math.tanh((peak - .65) / .27));
    });
    limiter.connect(master);
    compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -17;
    compressor.knee.value = 12;
    compressor.ratio.value = 5;
    compressor.attack.value = .004;
    compressor.release.value = .12;
    compressor.connect(limiter);
  }

  function reportProgress(value) {
    progress = value;
    for (const callback of progressListeners) callback(value);
  }

  function decode(base64) {
    const binary = window.atob(base64);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return context.decodeAudioData(bytes.buffer);
  }

  function fitAudio(buffer, seconds, label) {
    const frameCount = Math.round(seconds * buffer.sampleRate);
    if (Math.abs(buffer.length - frameCount) > 1) {
      console.warn(`[GameAudio] ${label}：${buffer.duration.toFixed(3)} 秒，已${buffer.length > frameCount ? '裁切' : '補靜音'}至 ${seconds.toFixed(3)} 秒。`);
    }
    const result = context.createBuffer(buffer.numberOfChannels, frameCount, buffer.sampleRate);
    const copyLength = Math.min(frameCount, buffer.length);
    const fadeIn = Math.min(copyLength, Math.round(buffer.sampleRate * .002));
    const fadeOut = Math.min(copyLength, Math.round(buffer.sampleRate * .006));
    for (let channel = 0; channel < result.numberOfChannels; channel++) {
      const target = result.getChannelData(channel);
      target.set(buffer.getChannelData(channel).subarray(0, copyLength));
      for (let i = 0; i < fadeIn; i++) target[i] *= i / fadeIn;
      for (let i = 0; i < fadeOut; i++) target[copyLength - 1 - i] *= i / fadeOut;
    }
    return result;
  }

  async function loadAssets() {
    const data = window.GameAudioSamples;
    if (!data?.samples || Object.keys(data.samples).length === 0) {
      throw new Error('請先載入 js/samples-data.js，或重新執行取樣打包。');
    }
    const jobs = ['samples', 'vocals', 'loops'].flatMap(kind =>
      Object.entries(data[kind] || {}).map(([key, encoded]) => ({ kind, key, encoded })));
    const decoded = { samples: new Map(), vocals: new Map(), loops: new Map() };
    let cursor = 0;
    let done = 0;
    let failure;
    reportProgress(0);
    async function worker() {
      while (cursor < jobs.length) {
        const { kind, key, encoded } = jobs[cursor++];
        try {
          decoded[kind].set(key, await decode(encoded));
        } catch (error) {
          if (kind === 'samples') failure ||= new Error(`無法解碼必要取樣 ${key}。`, { cause: error });
          else console.warn(`[GameAudio] 無法解碼 ${kind}/${key}，改用下一順位的音源。`);
        }
        reportProgress(++done / jobs.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(jobs.length, 4) }, worker));
    if (failure) throw failure;

    banks.clear();
    for (const [key, buffer] of decoded.samples) {
      const match = /^([a-z]+)-(\d+)$/.exec(key);
      if (!match || !Object.hasOwn(instruments, match[1])) continue;
      const [, instrument, root] = match;
      if (!banks.has(instrument)) banks.set(instrument, []);
      banks.get(instrument).push({ root: Number(root), buffer });
    }
    for (const [instrument, patch] of Object.entries(instruments)) {
      const bank = patch.bank || instrument;
      if (!banks.has(bank)) throw new Error(`缺少樂器取樣 ${bank}。`);
    }
    for (const bank of banks.values()) bank.sort((a, b) => a.root - b.root);
    for (const side of SIDES) {
      tracks[side].forEach((track, index) => {
        const key = `${side}_${index}`;
        const loop = decoded.loops.get(key);
        const vocal = decoded.vocals.get(track.vocal);
        sources[side][index] = loop ? 'loop' : vocal ? 'vocal' : 'pattern';
        overrides[side][index] = loop || vocal
          ? fitAudio(loop || vocal, LOOP_TIME, loop ? `loops/${key}` : `vocals/${track.vocal}`)
          : null;
      });
    }
    voices.clear();
    for (const cue of [...Object.values(corners), ...Object.values(endings)]) {
      const vocal = decoded.vocals.get(cue.vocal);
      if (vocal) voices.set(cue.vocal, fitAudio(vocal, cue.bars * STEPS_PER_BAR * STEP, `vocals/${cue.vocal}`));
    }
    ready = true;
  }

  async function init(onProgress) {
    const callback = typeof onProgress === 'function' ? value => {
      try { onProgress(value); } catch (error) { console.warn('[GameAudio] 載入進度回呼發生錯誤。', error); }
    } : null;
    if (callback) {
      progressListeners.add(callback);
      callback(progress);
    }
    try {
      if (!context) createContext();
      // Call resume on the gesture stack, before starting asynchronous decoding.
      const resume = context.state === 'running' ? Promise.resolve() : context.resume();
      if (!ready && !decoding) {
        decoding = loadAssets().finally(() => { decoding = undefined; });
      }
      await Promise.all([resume, decoding]);
    } finally {
      if (callback) progressListeners.delete(callback);
    }
  }

  function filterNode(type, frequency, previous) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = .707;
    previous.connect(node);
    return node;
  }

  function warmBass(input) {
    const output = context.createGain();
    input.connect(output);

    const mid = filterNode('highpass', 160, input);
    const drive = context.createWaveShaper();
    drive.oversample = '2x';
    drive.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 2.6));
    mid.connect(drive);
    filterNode('lowpass', 950, drive).connect(gainNode(.32, output));
    return output;
  }

  function trackBus(track, value, destination, now, replacement) {
    const input = context.createGain();
    const signal = track.bassDrive && !replacement ? warmBass(input) : input;
    let output = filterNode('highpass', track.high, signal);
    output = filterNode('lowpass', track.low, output);
    if (context.createStereoPanner) {
      const pan = context.createStereoPanner();
      pan.pan.value = track.pan;
      output.connect(pan);
      output = pan;
    }
    const level = gainNode(value, destination);
    level.gain.setValueAtTime(value, now);
    const trim = gainNode(track.gain, level);
    output.connect(trim);
    return { input, gain: level.gain, from: value, to: value, begin: now, end: now };
  }

  function holdAndRamp(bus, value, begin, duration) {
    const held = begin >= bus.end ? bus.to : begin <= bus.begin ? bus.from
      : bus.from + (bus.to - bus.from) * (begin - bus.begin) / (bus.end - bus.begin);
    const gain = bus.gain;
    gain.cancelScheduledValues(begin);
    gain.linearRampToValueAtTime(held, begin);
    gain.linearRampToValueAtTime(value, begin + duration);
    Object.assign(bus, { from: held, to: value, begin, end: begin + duration });
  }

  function nearestSample(instrument, key) {
    const bank = banks.get(instrument);
    return bank.reduce((best, sample) =>
      Math.abs(sample.root - key) < Math.abs(best.root - key) ? sample : best);
  }

  function bufferSource(active, buffer, destination) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    active.nodes.add(source);
    return source;
  }

  function sampleNote(active, instrument, note, time, destination, trim = 1) {
    const patchName = instrument === 'kit' && (note.key === 36 || note.key === 38) ? drumKit : instrument;
    const patch = instruments[patchName];
    const { root, buffer } = nearestSample(patch.bank || patchName, note.key);
    const rate = patch.percussion ? 1 : 2 ** ((note.key - root) / 12);
    const offset = patch.offset ?? 0;
    const sampleTime = (buffer.duration - offset) / rate;
    const duration = Math.min(sampleTime, note.length * STEP + patch.release);
    if (duration < .006) return;
    const attack = Math.min(patch.attack, duration * .3);
    const release = Math.min(patch.release, duration * .45);
    const peak = (note.velocity / 127) ** 1.33 * trim;
    const envelope = gainNode(0, destination);
    const source = bufferSource(active, buffer, envelope);
    source.playbackRate.value = rate;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(peak, time + attack);
    envelope.gain.linearRampToValueAtTime(peak * patch.sustain, time + duration - release);
    envelope.gain.linearRampToValueAtTime(0, time + duration);
    source.onended = () => {
      active.nodes.delete(source);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(time, offset);
    source.stop(time + duration);
  }

  function playBuffer(active, buffer, start, destination, gain, loop = false) {
    const envelope = gainNode(0, destination);
    const source = bufferSource(active, buffer, envelope);
    source.loop = loop;
    source.loopEnd = buffer.duration;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + .008);
    if (!loop) {
      envelope.gain.setValueAtTime(gain, start + buffer.duration - .016);
      envelope.gain.linearRampToValueAtTime(0, start + buffer.duration);
    }
    source.onended = () => {
      active.nodes.delete(source);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(start);
  }

  function timeAt(active, step) {
    return active.origin + step * STEP;
  }

  function nextGrid(active, spacing) {
    const position = (context.currentTime + MIN_LEAD - active.origin) / (STEP * spacing);
    return Math.max(0, Math.floor(position) + 1) * spacing;
  }

  function setPianoVariant(variant) {
    if (!Object.hasOwn(pianoPatterns, variant)) return null;
    pianoVariant = variant;
    const active = session;
    if (!active || active.ending || overrides.chifuyu[1]) return null;

    // A lookahead tick can already have queued the upcoming downbeat.
    const step = Math.max(nextGrid(active, STEPS_PER_BAR), Math.ceil(active.step / STEPS_PER_BAR) * STEPS_PER_BAR);
    active.pianoSwitch = { step, pattern: pianoPatterns[variant] };
    return (step % LOOP_STEPS) / STEPS_PER_BAR + 1;
  }

  function setDrumKit(variant) {
    if (variant === 'kit' || variant === 'tightkit') drumKit = variant;
  }

  function scheduleStep(active, step) {
    const position = step % LOOP_STEPS;
    const time = timeAt(active, step);
    if (active.pianoSwitch && step >= active.pianoSwitch.step) {
      active.pianoPattern = active.pianoSwitch.pattern;
      active.pianoSwitch = null;
    }
    for (const part of bed) {
      for (const note of part.byStep[position]) sampleNote(active, part.instrument, note, time, active.live, part.gain);
    }
    for (const side of SIDES) {
      tracks[side].forEach((track, index) => {
        if (overrides[side][index]) return;
        const bus = active.buses[side][index];
        for (const part of track.patterns) {
          const pattern = side === 'chifuyu' && index === 1 ? active.pianoPattern : part.byStep;
          for (const note of pattern[position]) {
            sampleNote(active, part.instrument, note, time, bus.input);
          }
        }
      });
    }
  }

  function audibleTime() {
    const stamp = context.getOutputTimestamp?.();
    if (stamp?.performanceTime > 0) {
      return Math.min(context.currentTime, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
    }
    return context.currentTime - (context.outputLatency || context.baseLatency || 0);
  }

  function pump() {
    const active = session;
    if (!active || context.state !== 'running') return;
    const now = context.currentTime;
    const firstPossibleStep = Math.ceil((now - active.origin) / STEP);
    active.step = Math.max(active.step, firstPossibleStep);
    while (timeAt(active, active.step) <= now + LOOKAHEAD && active.step < (active.ending?.step ?? Infinity)) {
      scheduleStep(active, active.step++);
    }
    // DynamicsCompressorNode has about 6 ms of lookahead in its signal path.
    const heard = audibleTime() - .006;
    if (active.ending && heard >= active.ending.end) {
      stop();
      return;
    }
    const beatIndex = Math.floor((heard - active.origin) / BEAT);
    if (beatIndex <= active.lastBeat) return;
    active.lastBeat = beatIndex;
    const event = { beat: beatIndex % 4 + 1, bar: Math.floor(beatIndex / 4) + 1, time: active.origin + beatIndex * BEAT };
    for (const callback of subscribers) {
      try { callback(event); } catch (error) { console.warn('[GameAudio] 跟拍回呼發生錯誤。', error); }
      if (session !== active) break;
    }
  }

  function start() {
    if (!ready || session) return;
    const now = context.currentTime;
    const origin = now + .075;
    const output = gainNode(1, compressor);
    const live = gainNode(1, output);
    const active = {
      origin, output, live, step: 0, lastBeat: -1, nodes: new Set(), buses: {},
      moveStep: -1, moveCount: 0, cornerStep: {}, ending: null, timer: null,
      pianoPattern: pianoPatterns[pianoVariant], pianoSwitch: null,
    };
    session = active;
    for (const side of SIDES) {
      active.buses[side] = tracks[side].map((track, index) => {
        const replacement = overrides[side][index];
        const bus = trackBus(track, levels[side][index], live, now, replacement);
        if (replacement) playBuffer(active, replacement, origin, bus.input, .85, true);
        return bus;
      });
    }
    active.timer = window.setInterval(pump, SCHEDULER_MS);
    if (context.state === 'running') pump();
    else if (!document.hidden) context.resume().then(pump, () => {});
  }

  function stop() {
    if (!session) return;
    const active = session;
    session = undefined;
    window.clearInterval(active.timer);
    const now = context.currentTime;
    const end = now + .03;
    active.output.gain.setValueAtTime(1, now);
    active.output.gain.linearRampToValueAtTime(0, end);
    for (const node of active.nodes) node.stop(end);
    window.setTimeout(() => active.output.disconnect(), 85);
    active.ending?.resolve();
  }

  function changeLevel(side, index, value, active, begin) {
    if (!SIDES.includes(side) || !Number.isInteger(index) || index < 0 || index > 7 || !Number.isFinite(value)) return;
    const level = clampLevel(value);
    if (levels[side][index] === level) return;
    levels[side][index] = level;
    if (active && !active.ending) {
      holdAndRamp(active.buses[side][index], level, begin, level === 0 ? BEAT : .085);
    }
  }

  function setTrackLevel(side, index, value) {
    const active = session;
    const begin = active ? timeAt(active, nextGrid(active, 1)) : 0;
    changeLevel(side, index, value, active, begin);
  }

  function setAllLevels(values) {
    if (!values) return;
    const active = session;
    const begin = active ? timeAt(active, nextGrid(active, 1)) : 0;
    for (const side of SIDES) {
      for (let index = 0; index < 8; index++) changeLevel(side, index, values[side]?.[index], active, begin);
    }
  }

  const diatonic = [0, 2, 3, 5, 7, 8, 10];
  const chordNotes = [[74, 77, 81, 88], [70, 74, 77, 81], [67, 70, 74, 77], [69, 73, 76, 79]];

  function onMove({ side, row, col, flips } = {}) {
    const active = session;
    if (!active || active.ending || !SIDES.includes(side) || ![row, col].every(n => Number.isInteger(n) && n >= 0 && n < 8)) return;
    const step = nextGrid(active, 1);
    if (step !== active.moveStep) {
      active.moveStep = step;
      active.moveCount = 0;
    }
    if (active.moveCount >= MOVE_LIMIT_PER_STEP) return;

    const start = timeAt(active, step);
    const count = Math.min(12, Math.max(0, Math.trunc(flips) || 0));
    const chifuyu = side === 'chifuyu';
    const instrument = chifuyu ? 'pluck' : 'muted';
    const gain = (chifuyu ? .21 : .26) / Math.sqrt(++active.moveCount);
    const chordIndex = Math.floor(step / STEPS_PER_BAR) % chordNotes.length;
    const degree = (row + col * 2) % diatonic.length;
    const seventh = chordIndex === chordNotes.length - 1 && degree === 6 ? 1 : 0;
    const key = 62 + diatonic[degree] + seventh;
    sampleNote(active, instrument, { key, length: 1.5, velocity: 106 }, start, active.live, gain);

    const tones = chordNotes[chordIndex];
    const spacing = Math.min(.057, .34 / Math.max(1, count));
    for (let i = 0; i < count; i++) {
      const pitch = tones[(i + row + col) % tones.length] - 12;
      sampleNote(active, instrument, { key: pitch, length: .75, velocity: 80 - i * 2 },
        start + spacing * (i + 1), active.live, gain * .70 / Math.sqrt(Math.max(1, count / 3)));
    }
  }

  function playCue(active, cue, start, destination) {
    const vocal = voices.get(cue.vocal);
    if (vocal) playBuffer(active, vocal, start, destination, cue.parts[0].gain);
    for (const part of vocal ? cue.parts.slice(1) : cue.parts) {
      for (const note of part.notes) {
        sampleNote(active, part.instrument, note, start + note.step * STEP, destination, part.gain);
      }
    }
  }

  function onCorner(side) {
    const active = session;
    if (!active || active.ending || !SIDES.includes(side)) return;
    const step = nextGrid(active, STEPS_PER_BAR);
    if (step === active.cornerStep[side]) return;
    active.cornerStep[side] = step;
    playCue(active, corners[side], timeAt(active, step), active.live);
  }

  function playEnding(winner) {
    if (!ready || !Object.hasOwn(endings, winner)) return Promise.resolve();
    if (session?.ending) return session.ending.promise;
    const wasPlaying = Boolean(session);
    if (!wasPlaying) start();
    const active = session;
    const cue = endings[winner];
    const step = wasPlaying ? nextGrid(active, STEPS_PER_BAR) : 0;
    const time = timeAt(active, step);
    const end = time + cue.bars * STEPS_PER_BAR * STEP;
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    active.ending = { step, end, promise, resolve };
    active.live.gain.setValueAtTime(1, Math.max(context.currentTime, time - .15));
    active.live.gain.linearRampToValueAtTime(0, time);
    const outro = gainNode(1, active.output);
    outro.gain.setValueAtTime(1, end - .11);
    outro.gain.linearRampToValueAtTime(0, end);
    playCue(active, cue, time, outro);
    return promise;
  }

  function onBeat(callback) {
    if (typeof callback === 'function') subscribers.add(callback);
    return () => subscribers.delete(callback);
  }

  function nextBeatTime() {
    const now = context?.currentTime ?? 0;
    if (!session) return { audioTime: now, msFromNow: 0 };
    const audioTime = timeAt(session, nextGrid(session, 4));
    return { audioTime, msFromNow: Math.max(0, (audioTime - now) * 1000) };
  }

  function setMasterVolume(value) {
    if (!Number.isFinite(value)) return;
    const next = clampLevel(value);
    if (next === volume) return;
    volume = next;
    master?.gain.setTargetAtTime(volume, context.currentTime, .018);
  }

  function getState() {
    const beatIndex = Math.max(0, session?.lastBeat ?? 0);
    const bar = Math.floor(beatIndex / 4) + 1;
    return {
      bpm: BPM, bar, beat: beatIndex % 4 + 1, loopBar: (bar - 1) % LOOP_BARS + 1, loopBars: LOOP_BARS,
      playing: Boolean(session), ending: Boolean(session?.ending), ready, masterVolume: volume,
      levels: { chifuyu: [...levels.chifuyu], teto: [...levels.teto] },
      sources: { chifuyu: [...sources.chifuyu], teto: [...sources.teto] },
      tracks: Object.fromEntries(SIDES.map(side => [side, tracks[side].map(({ name, vocal }) => ({ name, vocal: Boolean(vocal) }))])),
    };
  }

  document.addEventListener('visibilitychange', () => {
    if (!context) return;
    if (document.hidden && session) context.suspend().catch(() => {});
    else if (!document.hidden && session) context.resume().then(pump, () => {});
  });

  window.GameAudio = { init, start, stop, setTrackLevel, setAllLevels, onMove, onCorner, playEnding,
    onBeat, nextBeatTime, setMasterVolume, getState };
  window.GameAudioPreview = { setPianoVariant, setDrumKit };
})();
