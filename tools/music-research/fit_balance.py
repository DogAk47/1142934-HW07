"""
推算四組（人聲／鼓／貝斯／其他）各要加減幾 dB，才會接近參考曲的平衡。
用法：.venv/Scripts/python.exe -X utf8 -I fit_balance.py 引擎真實分軌資料夾 參考.json 引擎經Demucs.json [--max-sec 秒]

  引擎真實分軌資料夾：stem_vocals.wav、stem_drums.wav、stem_bass.wav、stem_other.wav（引擎各組單獨離線輸出）
  參考.json：stem_balance.py 量參考曲的結果（取各指標的中位數當目標，不被單一首拉走）
  引擎經Demucs.json：同一版引擎全曲先過 Demucs 再用 stem_balance.py 量的結果

做法：
  1. 用真實分軌，每 1 秒一段算 K 加權與 A 加權 RMS；四組加推桿修正後，全曲的能量 ≈ 四組能量相加（各組互不相關）。
  2. 分軌工具有偏差（鼓的殘響會漏到 other 之類），所以目標 = 參考中位數 −（Demucs 量引擎 − 真實分軌量引擎）。
     兩邊用的是同一個工具，偏差大致抵消。
  3. 最小化各指標與目標的差（人聲對全曲、鼓、貝斯、其他對全曲的 K 加權比值，加上 A 加權 LAR）；other 固定 0 dB。
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I 不會自動加入腳本所在資料夾

import numpy as np
import soundfile as sf
from scipy.optimize import minimize

from stem_balance import a_weight_sos, k_weight_sos, ratio, seg_rms

GROUPS = ['vocals', 'drums', 'bass', 'other']
METRICS = ['vocals_to_mix_K', 'drums_to_mix_K', 'bass_to_mix_K', 'other_to_mix_K', 'LAR_A']


def load(folder, max_sec):
    sig = {}
    for g in GROUPS:
        x, fs = sf.read(f'{folder}/stem_{g}.wav', always_2d=True)
        sig[g] = x[:int(max_sec * fs)] if max_sec else x
    n = min(len(v) for v in sig.values())
    return {k: v[:n] for k, v in sig.items()}, fs


def metrics(rK, rA, g):
    gain = {k: 10 ** (g[i] / 20) for i, k in enumerate(GROUPS)}
    K = {k: rK[k] * gain[k] for k in GROUPS}
    A = {k: rA[k] * gain[k] for k in GROUPS}
    mixK = np.sqrt(sum(v ** 2 for v in K.values()))
    accA = np.sqrt(A['drums'] ** 2 + A['bass'] ** 2 + A['other'] ** 2)
    out = {f'{k}_to_mix_K': ratio(K[k], mixK)[0] for k in GROUPS}
    out['LAR_A'] = ratio(A['vocals'], accA)[0]
    return out


def main():
    args = sys.argv[1:]
    max_sec = None
    if '--max-sec' in args:
        i = args.index('--max-sec')
        max_sec = float(args[i + 1])
        del args[i:i + 2]
    folder, ref_json, dem_json = args
    refs = json.load(open(ref_json, encoding='utf-8'))
    dem = list(json.load(open(dem_json, encoding='utf-8')).values())[0]
    sig, fs = load(folder, max_sec)
    sK, sA = k_weight_sos(fs), a_weight_sos(fs)
    rK = {k: seg_rms(v, fs, sK) for k, v in sig.items()}
    rA = {k: seg_rms(v, fs, sA) for k, v in sig.items()}
    true0 = metrics(rK, rA, [0, 0, 0, 0])
    ref_med = {m: float(np.median([r[m] for r in refs.values()])) for m in METRICS}
    bias = {m: dem[m] - true0[m] for m in METRICS}
    target = {m: ref_med[m] - bias[m] for m in METRICS}

    def cost(g3):
        mm = metrics(rK, rA, [g3[0], g3[1], g3[2], 0.0])
        return sum((mm[m] - target[m]) ** 2 for m in METRICS)

    best = min((minimize(cost, x0, method='Nelder-Mead', options={'xatol': 0.05, 'fatol': 1e-4}) for x0 in ([0, 0, 0], [-3, 0, 0], [3, 3, 3])), key=lambda r: r.fun)
    g = [float(best.x[0]), float(best.x[1]), float(best.x[2]), 0.0]
    fit = metrics(rK, rA, g)
    print(f"{'metric':18s}{'ref median':>11s}{'engine(Demucs)':>15s}{'engine(true)':>13s}{'bias':>7s}{'target(true)':>13s}{'fit(true)':>10s}")
    for m in METRICS:
        print(f"{m:18s}{ref_med[m]:+11.1f}{dem[m]:+15.1f}{true0[m]:+13.1f}{bias[m]:+7.1f}{target[m]:+13.1f}{fit[m]:+10.1f}")
    print('group offsets (dB, other = 0):', {k: round(v, 2) for k, v in zip(GROUPS, g)})
    json.dump({'offsets': dict(zip(GROUPS, g)), 'ref_median': ref_med, 'engine_demucs': {m: dem[m] for m in METRICS}, 'engine_true': true0, 'bias': bias, 'target': target, 'fit': fit},
              open(folder + '/fit.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
