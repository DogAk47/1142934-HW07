"""
量四軌分軌（vocals / drums / bass / other）之間的音量關係。
用法：.venv/Scripts/python.exe -X utf8 -I stem_balance.py 輸出.json 名稱=分軌資料夾 [名稱=資料夾 ...] [--max-sec 秒]

指標（照 Gerdes & Siedenburg 2023, JASA Express Letters 3(4) 043201 的 LAR 算法）：
  - 每個訊號先做 A 加權，切成 1 秒一段算 RMS；
  - 某一段裡，比較的兩個訊號只要有一個低於「它自己整首最大段落 −20 dB」，這段就不算；
  - 剩下的段落取 20·log10(rms1/rms2) 的平均，左右聲道再平均。
  LAR = 人聲 vs 伴奏（drums+bass+other）。
  另外算每個分軌 vs 全曲（四軌相加）的比值 SMR，A 加權與 K 加權（ITU-R BS.1770 的濾波）各一份：
  A 加權壓低音，論文刻意用它減少低頻影響；K 加權比較接近「聽起來多大聲」，看鼓和貝斯時參考它。
"""
import json
import os
import sys

import numpy as np
import soundfile as sf
from scipy.signal import bilinear_zpk, sosfilt, zpk2sos

STEMS = ['vocals', 'drums', 'bass', 'other']


def a_weight_sos(fs):
    f1, f2, f3, f4 = 20.598997, 107.65265, 737.86223, 12194.217
    z = [0, 0, 0, 0]
    p = [-2 * np.pi * f1, -2 * np.pi * f1, -2 * np.pi * f2, -2 * np.pi * f3, -2 * np.pi * f4, -2 * np.pi * f4]
    k = (2 * np.pi * f4) ** 2
    zd, pd, kd = bilinear_zpk(z, p, k, fs)
    sos = zpk2sos(zd, pd, kd)
    # 1 kHz 增益正規化成 0 dB
    w = 2 * np.pi * 1000 / fs
    h = 1.0
    for b0, b1, b2, a0, a1, a2 in sos:
        e = np.exp(-1j * w)
        h *= (b0 + b1 * e + b2 * e * e) / (a0 + a1 * e + a2 * e * e)
    sos[0, :3] /= abs(h)
    return sos


def k_weight_sos(fs):
    # BS.1770 的兩段濾波，依取樣率重新設計（與 pyloudnorm 相同的公式）
    G, Q, fc = 3.99984385397, 0.7071752369554193, 1681.9744509555319
    K = np.tan(np.pi * fc / fs)
    Vh, Vb = 10 ** (G / 20), (10 ** (G / 20)) ** 0.499666774155
    a0 = 1 + K / Q + K * K
    shelf = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    Q2, fc2 = 0.5003270373253953, 38.13547087613982
    K2 = np.tan(np.pi * fc2 / fs)
    a0 = 1 + K2 / Q2 + K2 * K2
    hp = [1, -2, 1, 1, 2 * (K2 * K2 - 1) / a0, (1 - K2 / Q2 + K2 * K2) / a0]
    return np.array([shelf, hp])


def seg_rms(x, fs, sos):
    y = sosfilt(sos, x, axis=0)
    n = int(fs)
    m = len(y) // n
    y = y[:m * n].reshape(m, n, -1)
    return np.sqrt(np.mean(y ** 2, axis=1))  # (段, 聲道)


def ratio(r1, r2, gate=-20):
    """Gerdes & Siedenburg：兩者都要在各自最大值 −20 dB 以內，取段落 dB 差的平均，聲道再平均"""
    out = []
    for c in range(r1.shape[1]):
        a, b = r1[:, c], r2[:, c]
        ok = (a > a.max() * 10 ** (gate / 20)) & (b > b.max() * 10 ** (gate / 20)) & (a > 0) & (b > 0)
        if ok.sum() == 0:
            continue
        out.append((np.mean(20 * np.log10(a[ok] / b[ok])), ok.mean()))
    if not out:
        return None, 0
    return float(np.mean([o[0] for o in out])), float(np.mean([o[1] for o in out]))


def analyse(folder, max_sec=None):
    sig = {}
    fs = None
    for s in STEMS:
        x, fs = sf.read(os.path.join(folder, s + '.wav'), always_2d=True)
        if max_sec:
            x = x[:int(max_sec * fs)]
        sig[s] = x
    n = min(len(v) for v in sig.values())
    sig = {k: v[:n] for k, v in sig.items()}
    sig['accomp'] = sig['drums'] + sig['bass'] + sig['other']
    sig['mix'] = sig['accomp'] + sig['vocals']
    res = {'seconds': n / fs}
    for wname, sos in (('A', a_weight_sos(fs)), ('K', k_weight_sos(fs))):
        r = {k: seg_rms(v, fs, sos) for k, v in sig.items()}
        lar, act = ratio(r['vocals'], r['accomp'])
        res[f'LAR_{wname}'] = lar
        res['vocal_active'] = act
        for s in STEMS:
            v, a = ratio(r[s], r['mix'])
            res[f'{s}_to_mix_{wname}'] = v
            res[f'{s}_active'] = a
        # 鼓 vs 貝斯（研究常說兩者在低頻要差不多）、人聲 vs 其他樂器
        res[f'drums_vs_bass_{wname}'] = ratio(r['drums'], r['bass'])[0]
        res[f'vocals_vs_other_{wname}'] = ratio(r['vocals'], r['other'])[0]
    return res


def main():
    args = sys.argv[1:]
    out_json = args.pop(0)
    max_sec = None
    if '--max-sec' in args:
        i = args.index('--max-sec')
        max_sec = float(args[i + 1])
        del args[i:i + 2]
    allres = {}
    for a in args:
        name, folder = a.split('=', 1)
        allres[name] = analyse(folder, max_sec)
    json.dump(allres, open(out_json, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    keys = ['LAR_A', 'vocals_to_mix_A', 'drums_to_mix_A', 'bass_to_mix_A', 'other_to_mix_A', 'LAR_K', 'vocals_to_mix_K', 'drums_to_mix_K', 'bass_to_mix_K', 'other_to_mix_K', 'drums_vs_bass_K', 'vocals_vs_other_K', 'vocal_active']
    print('name'.ljust(16) + ''.join(k.replace('_to_mix', '').replace('vocals', 'voc').ljust(11) for k in keys))
    for name, r in allres.items():
        print(name[:15].ljust(16) + ''.join((f"{r[k]:+.1f}" if k != 'vocal_active' else f"{r[k]:.2f}").ljust(11) if r[k] is not None else 'n/a'.ljust(11) for k in keys))


if __name__ == '__main__':
    main()
