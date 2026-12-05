"""
檢查下載的取樣：實測音高（pyin）是否等於檔名標的根音，起音前有多少靜音，長度與峰值。
用法：.venv/Scripts/python check_samples.py <cache/manifest.json>
"""
import json
import sys

import librosa
import numpy as np

man = json.load(open(sys.argv[1], encoding='utf8'))
base = sys.argv[1].rsplit('/', 1)[0]
bad = 0
for m in man:
    if m['key'] == '_sfz':
        continue
    y, sr = librosa.load(f"{base}/{m['lib']}/{m['path']}", sr=22050, mono=True)
    peak = float(np.abs(y).max())
    thr = peak * 0.02
    lead = int(np.argmax(np.abs(y) > thr)) / sr
    line = f"{m['key']:<18} dur {len(y)/sr:5.2f}s lead {lead*1000:5.1f}ms peak {20*np.log10(peak+1e-9):6.1f}dB"
    root = m.get('root')
    if root is None and m['lib'] == 'bass':
        root = None  # 由 sfz 決定，下方另外算
    if m['lib'] == 'bass':
        names = {'d1': 26, 'f1': 29, 'ab1': 32, 'b1': 35, 'd2': 38, 'f2': 41, 'ab2': 44, 'b2': 47, 'd3': 50}
        root = names[m['key'].split('-')[1]]
    if root is not None and not m.get('perc'):
        s = int(lead * sr)
        seg = y[s + int(0.05 * sr): s + int(0.6 * sr)]
        f0, vf, _ = librosa.pyin(seg, fmin=librosa.midi_to_hz(max(20, root - 14)), fmax=librosa.midi_to_hz(min(110, root + 14)), sr=sr, frame_length=4096 if root < 45 else 2048)
        f0 = f0[vf] if vf.any() else f0[~np.isnan(f0)]
        if len(f0):
            est = float(np.median(librosa.hz_to_midi(f0)))
            dev = est - root
            flag = '' if abs(dev) < 0.35 else '  <-- CHECK'
            bad += bool(flag)
            line += f" root {root} est {est:6.2f} ({dev*100:+.0f} cents){flag}"
        else:
            line += f" root {root} est ?"
    print(line)
print('mismatches:', bad)
