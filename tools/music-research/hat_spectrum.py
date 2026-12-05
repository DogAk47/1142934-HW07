"""
踩鈸的頻譜形狀：參考曲用 HPSS 取出打擊樂成分，挑「6 kHz 以上能量最突出」的音框（踩鈸、鈸），
平均頻譜後以 6 kHz 為 0 dB 列出各頻率的相對量；自己的踩鈸用單獨算出的音軌或原始取樣。
用法：.venv/Scripts/python hat_spectrum.py <參考曲 mp3 資料夾> [自己的音檔...]
"""
import sys, glob, os
import numpy as np, librosa
FREQS = [500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 14000, 16000, 18000]
def profile(y, sr, hpss=True):
    if hpss:
        y = librosa.effects.percussive(y, margin=3.0)
    S = np.abs(librosa.stft(y, n_fft=4096, hop_length=1024)) ** 2
    fr = librosa.fft_frequencies(sr=sr, n_fft=4096)
    hi = S[fr >= 6000].sum(0); tot = S.sum(0) + 1e-12
    pick = (hi / tot) >= np.quantile(hi / tot, 0.85)
    pick &= hi >= np.quantile(hi, 0.5)
    spec = S[:, pick].mean(1)
    def at(f):
        b = (fr >= f / 2 ** (1 / 6)) & (fr < f * 2 ** (1 / 6))
        return 10 * np.log10(spec[b].mean() + 1e-20)
    ref = at(6000)
    return [at(f) - ref for f in FREQS], int(pick.sum())
print('頻率(Hz)'.ljust(26) + ''.join(f'{f:>7}' for f in FREQS))
rows = []
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.mp3'))):
    y, sr = librosa.load(f, sr=44100, offset=30, duration=60)
    p, n = profile(y, sr); rows.append(p)
    print(os.path.basename(f)[:24].ljust(26) + ''.join(f'{v:7.1f}' for v in p))
print('參考曲平均'.ljust(24) + ''.join(f'{v:7.1f}' for v in np.mean(rows, 0)))
for f in sys.argv[2:]:
    y, sr = librosa.load(f, sr=44100)
    p, n = profile(y, sr, hpss=False)
    print(os.path.basename(f)[:24].ljust(26) + ''.join(f'{v:7.1f}' for v in p))
