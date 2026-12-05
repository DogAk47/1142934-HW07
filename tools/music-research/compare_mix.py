"""
把離線算出的全混（out/full-mix.wav）和四首參考曲的頻段平衡、峰均比、打擊樂比例並排比較。
用法：.venv/Scripts/python compare_mix.py
"""
import json
import statistics
import sys

sys.argv = ['analyze.py', 'out/full-mix.wav']
import analyze  # noqa: E402

refs = json.load(open('out/analysis.json', encoding='utf8'))
mix = analyze.analyze('out/full-mix.wav')
json.dump(mix, open('out/mix-analysis.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1, default=lambda o: o.item() if hasattr(o, 'item') else str(o))

bands = list(mix['band_balance_db'])
print('頻段（相對總能量 dB）'.ljust(16), ''.join(b.rjust(14) for b in bands))
mean = {b: statistics.mean(r['band_balance_db'][b] for r in refs) for b in bands}
print('參考曲平均'.ljust(16), ''.join(f'{mean[b]:14.1f}' for b in bands))
print('這一版'.ljust(16), ''.join(f"{mix['band_balance_db'][b]:14.1f}" for b in bands))
print('差'.ljust(16), ''.join(f"{mix['band_balance_db'][b] - mean[b]:+14.1f}" for b in bands))
for k in ['spectral_centroid_hz', 'crest_db', 'rms_dbfs', 'percussive_ratio', 'tempo_bpm']:
    vals = [r[k] for r in refs]
    print(f"{k:<22} 參考 {min(vals):>7.3g}–{max(vals):<7.3g} 這一版 {mix[k]:.3g}")
print('key', mix['key_top3'][0])
