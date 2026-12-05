"""
每軌單獨輸出（solo_*.wav）的 K 加權積分響度（BS.1770，含 −70 / −10 門檻），以及低頻（< 150 Hz）與人聲頻段（1–4 kHz）的能量。
用法：.venv/Scripts/python.exe -X utf8 -I track_loudness.py 引擎輸出資料夾 [輸出.json]
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

from stem_balance import k_weight_sos


def lufs(x, fs):
    z = sosfilt(k_weight_sos(fs), x, axis=0)
    blk, hop = int(0.4 * fs), int(0.1 * fs)
    ms = np.array([np.mean(np.sum(z[i:i + blk] ** 2, axis=1)) for i in range(0, max(1, len(z) - blk), hop)])
    l = -0.691 + 10 * np.log10(ms + 1e-20)
    g = ms[l > -70]
    if not len(g):
        return -99.0
    rel = -0.691 + 10 * np.log10(np.mean(g)) - 10
    return float(-0.691 + 10 * np.log10(np.mean(ms[(l > -70) & (l > rel)])))


def band_db(x, fs, lo, hi):
    sos = butter(4, [lo, hi], 'bandpass', fs=fs, output='sos') if lo else butter(4, hi, 'lowpass', fs=fs, output='sos')
    y = sosfilt(sos, x.mean(axis=1))
    return float(10 * np.log10(np.mean(y ** 2) + 1e-20))


def main():
    folder = sys.argv[1]
    res = {}
    for f in sorted(glob.glob(os.path.join(folder, 'solo_*.wav'))):
        x, fs = sf.read(f, always_2d=True)
        x = x[:int(8 * 4 * 60 / 124 * fs)]
        name = os.path.basename(f)[5:-4]
        res[name] = {'lufs': lufs(x, fs), 'low_db': band_db(x, fs, None, 150), 'voice_band_db': band_db(x, fs, 1000, 4000),
                     'peak_db': float(20 * np.log10(np.max(np.abs(x)) + 1e-12))}
    if len(sys.argv) > 2:
        json.dump(res, open(sys.argv[2], 'w', encoding='utf-8'), indent=1)
    for k, v in sorted(res.items(), key=lambda kv: -kv[1]['lufs']):
        print(f"{k:10s} {v['lufs']:+6.1f} LUFS   <150Hz {v['low_db']:+6.1f} dB   1-4kHz {v['voice_band_db']:+6.1f} dB   peak {v['peak_db']:+5.1f}")


if __name__ == '__main__':
    main()
