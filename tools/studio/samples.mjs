/*
 * Claude 版試聽頁的取樣清單與處理流程（獨立於 Codex 的 tools/build-samples.js）。
 *
 *   node tools/studio/samples.mjs list     列出要下載的檔案與大小（只讀 GitHub API）
 *   node tools/studio/samples.mjs fetch    下載原始取樣到 tools/studio/cache/（不進交付）
 *   node tools/studio/samples.mjs build    裁切、正規化、轉 Ogg，輸出 studio/samples/ 與 studio/samples-data.js
 *
 * 來源都是 CC0 或 CC BY，版本鎖在 commit，作者與授權寫在 studio/CREDITS.md。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = path.join(ROOT, 'tools/studio/cache');
const OUT_DIR = path.join(ROOT, 'studio/samples');
const DATA_JS = path.join(ROOT, 'studio/samples-data.js');

const NAMES = { c: 0, db: 1, cs: 1, d: 2, eb: 3, ds: 3, e: 4, f: 5, gb: 6, fs: 6, g: 7, ab: 8, gs: 8, a: 9, bb: 10, as: 10, b: 11 };
/** 'Ab3' / 'f#3' / 'A-1' → MIDI 編號（C4 = 60） */
export function noteToMidi(name) {
  const m = String(name).toLowerCase().replace('#', 's').match(/^([a-g][bs]?)(-?\d)$/);
  if (!m) throw new Error(`bad note ${name}`);
  return 12 * (Number(m[2]) + 1) + NAMES[m[1]];
}

/** NakedDrums 取樣對照：[輸出 key, 疊層名稱（空字串 = 不疊）, 檔名] */
const ND_FILES = [
  ["kick-v1-r1", "in", "-Bottom_Black_D2_30_one-NLNF.flac"],
  ["kick-v1-r1", "sub", "-TopOne_Black_D2_30_one-IULU.flac"],
  ["kick-v1-r1", "room", "-CloseRoom_Black_D2_30_one-SWH3.flac"],
  ["kick-v1-r2", "in", "-Bottom_Black_D2_30_two-VYTH.flac"],
  ["kick-v1-r2", "sub", "-TopOne_Black_D2_30_two-F9P6.flac"],
  ["kick-v1-r2", "room", "-CloseRoom_Black_D2_30_two-EY4G.flac"],
  ["kick-v2-r1", "in", "-Bottom_Black_D2_50_one-V4WI.flac"],
  ["kick-v2-r1", "sub", "-TopOne_Black_D2_50_one-6FQE.flac"],
  ["kick-v2-r1", "room", "-CloseRoom_Black_D2_50_one-5AX8.flac"],
  ["kick-v2-r2", "in", "-Bottom_Black_D2_50_two-LN2C.flac"],
  ["kick-v2-r2", "sub", "-TopOne_Black_D2_50_two-R6DM.flac"],
  ["kick-v2-r2", "room", "-CloseRoom_Black_D2_50_two-2V3Q.flac"],
  ["snare-v1-r1", "top", "-TopOne_Black_D2_40_one-J3ZS.flac"],
  ["snare-v1-r1", "bot", "-Bottom_Black_D2_40_one-T3PW.flac"],
  ["snare-v1-r1", "room", "-CloseRoom_Black_D2_40_one-0M73.flac"],
  ["snare-v1-r2", "top", "-TopOne_Black_D2_40_two-R0CX.flac"],
  ["snare-v1-r2", "bot", "-Bottom_Black_D2_40_two-29CD.flac"],
  ["snare-v1-r2", "room", "-CloseRoom_Black_D2_40_two-TGQP.flac"],
  ["snare-v2-r1", "top", "-TopOne_Black_D2_50_one-TPAQ.flac"],
  ["snare-v2-r1", "bot", "-Bottom_Black_D2_50_one-S0K8.flac"],
  ["snare-v2-r1", "room", "-CloseRoom_Black_D2_50_one-8FHS.flac"],
  ["snare-v2-r2", "top", "-TopOne_Black_D2_50_two-JA3U.flac"],
  ["snare-v2-r2", "bot", "-Bottom_Black_D2_50_two-KPMM.flac"],
  ["snare-v2-r2", "room", "-CloseRoom_Black_D2_50_two-DLMC.flac"],
  ["snare-ghost-r1", "top", "-TopOne_Black_D2_20_one-9XTQ.flac"],
  ["snare-ghost-r1", "bot", "-Bottom_Black_D2_20_one-9PUL.flac"],
  ["snare-ghost-r1", "room", "-CloseRoom_Black_D2_20_one-QNTW.flac"],
  ["crash-r1", "", "OH_D3_30_one-W5TF.flac"],
  ["tom-hi-v1-r1", "", "-TopOne_D3_20_one-P2LC.flac"],
  ["tom-lo-v1-r1", "", "-TopOne_D3_20_one-N5ZE.flac"],
  ["tom-hi-v2-r1", "", "-TopOne_D3_30_one-LMST.flac"],
  ["tom-lo-v2-r1", "", "-TopOne_D3_30_one-A4DQ.flac"],
];

/**
 * 每個樂器：repo、授權、要哪些檔。
 * pick(path) 回傳 { key, root, vel } 或 null；key 是輸出檔名（不含副檔名）。
 */
export const LIBS = [
  {
    id: 'piano', repo: 'sfzinstruments/Osiris_Piano', license: 'CC0-1.0',
    commit: '18c6afccb60cff458edbf7c394571783e074e1e9',
    author: 'Versilian Studios & Karoryfer Samples (Osiris Piano)',
    // 原聲鋼琴：C3–A6 每隔大三度左右取一顆，兩層力度
    pick(p) {
      const m = p.match(/^UC\/A\/Piano_UC_MicA_([A-G])(\d)_vl([12])\.flac$/);
      if (!m) return null;
      const note = `${m[1]}${m[2]}`;
      // 這套的檔名比實際音高低一個八度（實測），C3 標籤 = 中央 C（MIDI 60）
      if (!['C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5', 'G5'].includes(note)) return null;
      const real = noteToMidi(note) + 12;
      return { key: `piano-${real}-v${m[3]}`, root: real, vel: Number(m[3]) };
    },
    maxSeconds: 3.2,
  },
  {
    id: 'rhodes', repo: 'sfzinstruments/jlearman.jRhodes3c', license: 'CC-BY-4.0',
    commit: 'a61459a0cbf9c8f20d269b68693c656ff352de78',
    author: 'Jeff Learman (jRhodes3c, 1977 Rhodes Mark I Stage 73)',
    pick(p) {
      // 檔名：As_062__D4_1123-mono.flac，數字尾碼代表力度層，各音的尾碼不同，用排序後的名次判斷
      const m = p.match(/As_(\d{3})__([A-G]s?\d)_(\d+)-mono\.flac$/);
      if (!m) return null;
      const midi = Number(m[1]);
      if (midi < 43 || midi > 86) return null;
      return { key: `rhodes-${midi}`, root: midi, layerCode: Number(m[3]) };
    },
    // 每個音只留兩層：第 2 弱與最強（排序後再挑）
    layers: [1, 4],
    maxSeconds: 3.0,
  },
  {
    id: 'wurli', repo: 'sfzinstruments/GregSullivan.E-Pianos', license: 'CC-BY-3.0',
    commit: '8c3e581acda3594b553948ff0222d4f84a698376',
    author: 'Greg Sullivan (Wurlitzer EP200)',
    pick(p) {
      const m = p.match(/^Wurlitzer EP200\/.*?([a-g]b?\d)(mp|f)\.flac$/i);
      if (!m) return null;
      const midi = noteToMidi(m[1]);
      if (midi < 50 || midi > 80) return null;
      return { key: `wurli-${midi}-${m[2]}`, root: midi, vel: m[2] === 'f' ? 2 : 1 };
    },
    maxSeconds: 2.4,
  },
  {
    id: 'bass', repo: 'sfzinstruments/karoryfer.fashionbass', license: 'CC0-1.0',
    commit: '0703973b300a6bacb837602be9b588ab64732a72',
    author: 'D. Smolken / Karoryfer Samples (Fashionbass)',
    sfz: 'fashionbass_clean.sfz', // 音高依 sfz 的 pitch_keycenter
    pick(p) {
      const m = p.match(/^notes\/([a-g]b?\d)_(mf|f)_rr1\.wav$/);
      if (!m || !['d1', 'f1', 'ab1', 'b1', 'd2', 'f2', 'ab2', 'b2', 'd3'].includes(m[1])) return null;
      return { key: `bass-${m[1]}-${m[2]}`, sfzSample: p, vel: m[2] === 'f' ? 2 : 1 };
    },
    maxSeconds: 1.8,
  },
  {
    id: 'guitar', repo: 'sfzinstruments/karoryfer.black-and-green-guitars', license: 'CC0-1.0',
    commit: 'b3b3249d37dc977a1a297bd2dc053e6d9b6b805c',
    author: 'Karoryfer Samples (Black And Green Guitars, Gretsch Anniversary)',
    pick(p) {
      // 這套的檔名比實際音高高一個八度（C3 記法），實測後換算成真正的 MIDI
      let m = p.match(/^Samples\/green\/stac\/staccato_([a-g]b?\d)_rr([12])\.wav$/);
      if (m) {
        const real = noteToMidi(m[1]) - 12;
        if (![52, 55, 58, 61, 64, 67, 70, 73, 76, 79].includes(real)) return null;
        return { key: `gtr-${real}-r${m[2]}`, root: real };
      }
      // 清音長音（ord，mf 力度）：千冬那一側的第二把吉他，彈高音域的分解和弦
      m = p.match(/^Samples\/green\/ord\/twang_([a-g]b?\d)_mf_rr1\.wav$/);
      if (m) {
        const real = noteToMidi(m[1]) - 12;
        if (![57, 60, 63, 66, 69, 72, 75, 78, 81, 84].includes(real)) return null;
        return { key: `cgtr-${real}`, root: real, maxSeconds: 2.4 };
      }
      return null;
    },
    maxSeconds: 0.9,
  },
  {
    id: 'drums', repo: 'sfzinstruments/WilkinsonAudio.NakedDrums', license: 'CC-BY-4.0',
    commit: '407732a548606ac715ad8f3fbac63d9f4df77c0d',
    author: 'Wilkinson Audio (Naked Drums, Yamaha Recording Custom), SFZ by kinwie',
    /*
     * 這套的檔名經過編碼（看不出鼓件與麥克風），對照表是從它的 sfz include 檔解出來的。
     * 大鼓與軍鼓是多支麥克風同時收音的錄音，打包時疊成一個取樣（layer 與 LAYER_DB）：
     *   大鼓 = 鼓內麥克風 + 次低頻麥克風 + 近距離房間；軍鼓 = 上方 + 下方（響弦）+ 近距離房間。
     * 軍鼓用第 1 顆（14×5 Ayotte）：實測 1–4 kHz 的響度比第 2 顆多 4.5 dB、衰減短 0.03 秒，比較脆。
     * key：<鼓件>-v<力度層>-r<輪替>，引擎依力度與輪替挑檔。
     */
    pick(p) {
      const name = p.replace('Wilkinson Audio/Naked Drums/Samples/', '');
      const hit = ND_FILES.find((r) => r[2] === name);
      return hit ? { key: hit[0], perc: true, ...(hit[1] ? { layer: hit[1] } : {}) } : null;
    },
    maxSeconds: 1.4,
  },
  {
    id: 'vsco', repo: 'sgossner/VSCO-2-CE', license: 'CC0-1.0',
    commit: '440300901dfe9275fd84e0b7763af1f8443ae62e',
    author: 'Versilian Studios (VSCO 2 Community Edition)',
    // VSCO 的檔名比實際音高低一個八度（實測）
    pick(p) {
      const up = (n) => noteToMidi(n) + 12;
      let m = p.match(/Violin Section\/Pizz\/VlnEns_Pizz_([A-G]#?\d)_v2_rr1\.wav$/);
      if (m && ['A3', 'C4', 'E4', 'B4', 'D5', 'F#5', 'A5'].includes(m[1])) return { key: `pizz-${up(m[1])}`, root: up(m[1]), maxSeconds: 1.0 };
      m = p.match(/Violin Section\/susVib\/VlnEns_susVib_([A-G]#?\d)_v1\.wav$/);
      if (m && ['A3', 'C4', 'E4', 'G4', 'B4', 'D5'].includes(m[1])) return { key: `strings-${up(m[1])}`, root: up(m[1]), maxSeconds: 4.2 };
      return null;
    },
  },
  {
    id: 'vox', repo: 'sfzinstruments/legato_vocal_tutorial', license: 'CC0-1.0',
    commit: 'fac6461ee4c7f498b23246eced644616fa58d2ec',
    author: 'Karoryfer Samples (Legato Vocal Tutorial, vowel "a")',
    pick(p) {
      let m = p.match(/^Samples\/vowel_short\/a\/vowel_a_([a-g]b?\d)_short_rr([12])\.wav$/);
      if (m) {
        // 低音男聲：檔名比實際高一個八度（實測）。打包時再整體升高（見 build-samples.mjs）
        const midi = noteToMidi(m[1]);
        if (![48, 51, 54, 57, 60, 63, 66, 69].includes(midi)) return null;
        return { key: `voxs-src-${midi - 12}-r${m[2]}`, root: midi - 12, maxSeconds: 0.7, vox: 'short' };
      }
      m = p.match(/^Samples\/vowel_sustain\/a\/vowel_a_([a-g]b?\d)\.wav$/);
      if (m) {
        const midi = noteToMidi(m[1]);
        if (![48, 52, 55, 58, 61, 64, 67, 70].includes(midi)) return null;
        return { key: `voxl-src-${midi - 12}`, root: midi - 12, maxSeconds: 3.4, vox: 'long' };
      }
      return null;
    },
  },
];

function gh(args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
}

function treeOf(lib) {
  const sha = lib.commit || gh([`repos/${lib.repo}/commits/HEAD`, '--jq', '.sha']).trim();
  const tree = JSON.parse(gh([`repos/${lib.repo}/git/trees/${sha}?recursive=1`]));
  return { sha, files: tree.tree.filter((t) => t.type === 'blob') };
}

function selection() {
  const out = [];
  for (const lib of LIBS) {
    const { sha, files } = treeOf(lib);
    let picks = files.map((f) => ({ f, info: lib.pick(f.path) })).filter((x) => x.info);
    if (lib.layers) {
      // 依每個音的力度層名次挑選
      const byNote = {};
      for (const x of picks) (byNote[x.info.root] ||= []).push(x);
      picks = Object.values(byNote).flatMap((arr) => {
        arr.sort((a, b) => a.info.layerCode - b.info.layerCode);
        return lib.layers.map((i, n) => arr[Math.min(i, arr.length - 1)] && { ...arr[Math.min(i, arr.length - 1)], info: { ...arr[Math.min(i, arr.length - 1)].info, key: `${arr[0].info.key}-v${n + 1}`, vel: n + 1 } });
      }).filter(Boolean);
    }
    const sfzFiles = lib.sfz ? files.filter((f) => f.path === lib.sfz) : [];
    out.push({ lib, sha, picks, sfzFiles });
  }
  return out;
}

function list() {
  let total = 0, count = 0;
  for (const { lib, sha, picks, sfzFiles } of selection()) {
    const bytes = picks.reduce((s, x) => s + x.f.size, 0) + sfzFiles.reduce((s, f) => s + f.size, 0);
    total += bytes;
    count += picks.length + sfzFiles.length;
    console.log(`${lib.id.padEnd(7)} ${String(picks.length + sfzFiles.length).padStart(3)} files ${(bytes / 1e6).toFixed(1).padStart(6)} MB  ${lib.license.padEnd(10)} ${lib.repo}@${sha.slice(0, 7)}`);
  }
  console.log(`total   ${String(count).padStart(3)} files ${(total / 1e6).toFixed(1).padStart(6)} MB`);
}

async function fetchAll() {
  fs.mkdirSync(CACHE, { recursive: true });
  const manifest = [];
  for (const { lib, sha, picks, sfzFiles } of selection()) {
    const items = [...sfzFiles.map((f) => ({ f, info: { key: '_sfz' } })), ...picks];
    for (const { f, info } of items) {
      const url = `https://raw.githubusercontent.com/${lib.repo}/${sha}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
      const dest = path.join(CACHE, lib.id, f.path);
      if (!fs.existsSync(dest) || fs.statSync(dest).size !== f.size) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      }
      const sha256 = createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
      manifest.push({ lib: lib.id, repo: lib.repo, commit: sha, path: f.path, url, size: f.size, sha256, ...info });
    }
    console.log(`${lib.id}: ${items.length} files`);
  }
  fs.writeFileSync(path.join(CACHE, 'manifest.json'), JSON.stringify(manifest, null, 1));
}

const cmd = process.argv[2];
if (cmd === 'list') list();
else if (cmd === 'fetch') await fetchAll();
else if (cmd === 'build') (await import('./build-samples.mjs')).build({ CACHE, OUT_DIR, DATA_JS, LIBS, noteToMidi });
else console.log('usage: node tools/studio/samples.mjs list|fetch|build');
