"""
分析參考曲的風格特徵（只取統計數據，不抄旋律）：
速度、調性、和弦詞彙、鼓型位置、搖擺比例、頻段平衡、動態。
用法：.venv/Scripts/python analyze.py <mp3...>  → 輸出 JSON 到 stdout
"""
import json
import sys
from collections import Counter

import librosa
import numpy as np
import scipy.signal as sps

SR = 22050
HOP = 256
NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

# Krumhansl–Kessler 調性輪廓
KK_MAJ = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KK_MIN = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

CHORD_TYPES = {
    'maj': [0, 4, 7], 'min': [0, 3, 7], '7': [0, 4, 7, 10], 'maj7': [0, 4, 7, 11],
    'm7': [0, 3, 7, 10], 'dim': [0, 3, 6], 'sus4': [0, 5, 7], 'add9': [0, 2, 4, 7],
}


def key_estimate(chroma_mean):
    best = []
    for tonic in range(12):
        for name, prof in (('major', KK_MAJ), ('minor', KK_MIN)):
            r = np.corrcoef(np.roll(prof, tonic), chroma_mean)[0, 1]
            best.append((r, f'{NOTE[tonic]} {name}'))
    best.sort(reverse=True)
    return [(k, round(float(r), 3)) for r, k in best[:3]]


def chord_templates():
    temps = []
    for root in range(12):
        for name, ivs in CHORD_TYPES.items():
            v = np.zeros(12)
            for i, iv in enumerate(ivs):
                v[(root + iv) % 12] = 1.0 if i < 3 else 0.7
            temps.append((f'{NOTE[root]}{"" if name == "maj" else name}', root, name, v / np.linalg.norm(v)))
    return temps


def band_db(y, sr):
    f, pxx = sps.welch(y, sr, nperseg=4096)
    bands = {'sub<60': (20, 60), 'low60-250': (60, 250), 'lowmid250-1k': (250, 1000),
             'mid1-4k': (1000, 4000), 'presence4-8k': (4000, 8000), 'air8k+': (8000, sr / 2)}
    tot = pxx.sum()
    return {k: round(10 * np.log10(pxx[(f >= a) & (f < b)].sum() / tot), 1) for k, (a, b) in bands.items()}


def grid_profile(onset_env, beat_frames, sub=4):
    """每拍切成 sub 格，取每格附近的起音強度（依小節 16 格平均）。"""
    vals = np.zeros(sub * 4)
    cnt = np.zeros(sub * 4)
    for bi in range(len(beat_frames) - 1):
        a, b = beat_frames[bi], beat_frames[bi + 1]
        for s in range(sub):
            pos = int(round(a + (b - a) * s / sub))
            w = onset_env[max(0, pos - 2): pos + 3]
            if len(w):
                idx = (bi % 4) * sub + s
                vals[idx] += w.max()
                cnt[idx] += 1
    prof = vals / np.maximum(cnt, 1)
    return [round(float(v / (prof.max() or 1)), 2) for v in prof]


def swing_ratio(onset_env, beat_frames):
    """在每拍中間 35%–75% 範圍找最強的起音位置：0.5 = 直、0.667 = 三連音搖擺。"""
    pos = []
    for bi in range(len(beat_frames) - 1):
        a, b = beat_frames[bi], beat_frames[bi + 1]
        lo, hi = int(a + 0.35 * (b - a)), int(a + 0.75 * (b - a))
        if hi <= lo:
            continue
        seg = onset_env[lo:hi]
        if seg.max() > np.median(onset_env) * 2:
            pos.append((lo + seg.argmax() - a) / (b - a))
    pos = np.array(pos)
    return {'median_8th_pos': round(float(np.median(pos)), 3) if len(pos) else None,
            'iqr': [round(float(np.percentile(pos, 25)), 3), round(float(np.percentile(pos, 75)), 3)] if len(pos) else None}


def sixteenth_swing(onset_env, beat_frames):
    """第 2 個十六分音符落點（直 = 0.25，搖擺 ≈ 0.29–0.33）。"""
    pos = []
    for bi in range(len(beat_frames) - 1):
        a, b = beat_frames[bi], beat_frames[bi + 1]
        lo, hi = int(a + 0.17 * (b - a)), int(a + 0.38 * (b - a))
        if hi <= lo:
            continue
        seg = onset_env[lo:hi]
        if seg.max() > np.median(onset_env) * 2:
            pos.append((lo + seg.argmax() - a) / (b - a))
    return round(float(np.median(pos)), 3) if pos else None


def analyze(path):
    y, sr = librosa.load(path, sr=SR, mono=True)
    dur = len(y) / sr
    rms = librosa.feature.rms(y=y, hop_length=2048)[0]
    peak = np.abs(y).max()

    y_h, y_p = librosa.effects.hpss(y)
    tempo, beats = librosa.beat.beat_track(y=y_p, sr=sr, hop_length=HOP, tightness=120)
    tempo = float(np.atleast_1d(tempo)[0])

    # 依頻段分開的起音：大鼓（<120 Hz）、軍鼓（150–500 Hz + 雜訊 2–5 kHz）、踩鈸（>7 kHz）
    S = np.abs(librosa.stft(y_p, n_fft=2048, hop_length=HOP))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)

    def band_onset(lo, hi):
        band = S[(freqs >= lo) & (freqs < hi)]
        return librosa.onset.onset_strength(S=librosa.amplitude_to_db(band, ref=np.max), sr=sr, hop_length=HOP)

    kick = band_onset(30, 120)
    snare = band_onset(1500, 5000)
    hat = band_onset(7000, 11000)
    full = librosa.onset.onset_strength(y=y, sr=sr, hop_length=HOP)

    # 找第一拍：大鼓最強的相位
    phase_scores = [kick[beats[p::4]].mean() if len(beats[p::4]) else 0 for p in range(4)]
    downbeat = int(np.argmax(phase_scores))
    b = beats[downbeat:]

    # 和弦：每拍的色度，取兩拍一格配對樣板
    chroma = librosa.feature.chroma_cqt(y=y_h, sr=sr, hop_length=HOP, bins_per_octave=36)
    key = key_estimate(chroma.mean(axis=1))
    sync = librosa.util.sync(chroma, b, aggregate=np.median)
    temps = chord_templates()
    labels = []
    for i in range(0, sync.shape[1] - 1, 2):
        v = sync[:, i:i + 2].mean(axis=1)
        v = v / (np.linalg.norm(v) or 1)
        scores = [(float(v @ t[3]), t) for t in temps]
        s, t = max(scores, key=lambda z: z[0])
        labels.append(t[0])
    # 合併相鄰相同和弦
    seq = [labels[0]] if labels else []
    for l in labels[1:]:
        if l != seq[-1]:
            seq.append(l)
    types = Counter()
    for l in labels:
        for name in sorted(CHORD_TYPES, key=len, reverse=True):
            root = l[:2] if len(l) > 1 and l[1] in '#b' else l[:1]
            rest = l[len(root):]
            types[rest or 'maj'] += 0
        root = l[:2] if len(l) > 1 and l[1] in '#b' else l[:1]
        types[l[len(root):] or 'maj'] += 1
    grams = Counter(tuple(seq[i:i + 4]) for i in range(len(seq) - 3))

    # 低音域：取 30–300 Hz 的主要音高分布
    y_low = librosa.effects.preemphasis(y_h, coef=-0.9)
    cq = np.abs(librosa.cqt(y_h, sr=sr, hop_length=1024, fmin=librosa.note_to_hz('E1'), n_bins=36))
    bass_bins = cq.argmax(axis=0)
    bass_notes = Counter(librosa.midi_to_note(librosa.note_to_midi('E1') + int(x)) for x in bass_bins)

    onset_frames = librosa.onset.onset_detect(onset_envelope=full, sr=sr, hop_length=HOP)
    beat_dur = 60 / tempo
    cent = librosa.feature.spectral_centroid(y=y, sr=sr)[0]

    return {
        'file': path.split('/')[-1],
        'duration_s': round(dur, 1),
        'tempo_bpm': round(tempo, 1),
        'key_top3': key,
        'peak_dbfs': round(20 * np.log10(peak), 2),
        'rms_dbfs': round(20 * np.log10(np.sqrt(np.mean(y ** 2))), 1),
        'crest_db': round(20 * np.log10(peak / np.sqrt(np.mean(y ** 2))), 1),
        'loudness_range_db': round(float(np.percentile(20 * np.log10(rms + 1e-9), 95) - np.percentile(20 * np.log10(rms + 1e-9), 10)), 1),
        'percussive_ratio': round(float(np.sum(y_p ** 2) / np.sum(y ** 2)), 3),
        'spectral_centroid_hz': round(float(np.median(cent))),
        'band_balance_db': band_db(y, sr),
        'onsets_per_beat': round(len(onset_frames) / (dur / beat_dur), 2),
        'kick_16': grid_profile(kick, b),
        'snare_16': grid_profile(snare, b),
        'hat_16': grid_profile(hat, b),
        'swing_8th': swing_ratio(hat, b),
        'swing_16th_pos': sixteenth_swing(hat, b),
        'chord_type_share': {k: round(v / max(1, len(labels)), 2) for k, v in types.most_common(8)},
        'chord_seq_head': seq[:48],
        'top_4chord_loops': [(' '.join(g), c) for g, c in grams.most_common(6)],
        'bass_pitch_top': bass_notes.most_common(8),
    }


if __name__ == '__main__':
    out = [analyze(p.replace('\\', '/')) for p in sys.argv[1:]]
    print(json.dumps(out, ensure_ascii=False, indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
