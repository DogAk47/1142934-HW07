"""踩鈸候選的量測：頻譜形狀（6 kHz = 0 dB）、尖銳度近似值、起音時間、A 加權響度。
尖銳度用 Zwicker 的概念近似：各 Bark 帶的響度 ≈ 功率^0.23，高於 16 Bark 的權重往上加，取加權重心。
只拿來互相比較，不是標準值。"""
import sys, glob, os
import numpy as np, librosa
d = sys.argv[1]
FREQS = [2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 14000, 16000]

def bark(f):
    return 13 * np.arctan(0.00076 * f) + 3.5 * np.arctan((f / 7500) ** 2)

def g(z):
    return np.where(z < 15.8, 1.0, 0.066 * np.exp(0.171 * z))

def measure(y, sr):
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=256)) ** 2
    fr = librosa.fft_frequencies(sr=sr, n_fft=2048)
    e = S.sum(0)
    act = e > e.max() * 10 ** (-30 / 10)       # 只看有聲音的音框
    spec = S[:, act].mean(1)
    def at(f):
        b = (fr >= f / 2 ** (1 / 6)) & (fr < f * 2 ** (1 / 6))
        return 10 * np.log10(spec[b].mean() + 1e-20)
    shape = [at(f) - at(6000) for f in FREQS]
    # 尖銳度近似
    z = bark(fr)
    edges = np.arange(0, 25.5, 0.5)
    N = []
    for a, b in zip(edges[:-1], edges[1:]):
        m = (z >= a) & (z < b)
        N.append(spec[m].sum() ** 0.23 if m.any() else 0)
    N = np.array(N); zc = (edges[:-1] + edges[1:]) / 2
    sharp = 0.11 * (N * g(zc) * zc).sum() / (N.sum() + 1e-12) * 10   # 只看相對值
    cen = (spec * fr).sum() / spec.sum()
    # 起音：每一下從 10% 到 90% 包絡的時間，取中位數
    env = np.convolve(np.abs(y), np.ones(22) / 22, mode='same')  # 0.5 ms
    on = librosa.onset.onset_detect(y=y, sr=sr, units='samples', backtrack=True)
    rise = []
    for o in on:
        seg = env[o:o + int(0.03 * sr)]
        if len(seg) < 10: continue
        pk = seg.max(); i10 = np.argmax(seg >= 0.1 * pk); i90 = np.argmax(seg >= 0.9 * pk)
        rise.append((i90 - i10) / sr * 1000)
    # A 加權響度（整段，只算有聲音的音框）
    A = librosa.A_weighting(fr)
    la = 10 * np.log10((S[:, act] * 10 ** (A[:, None] / 10)).sum(0).mean() + 1e-20)
    return shape, sharp, cen, np.median(rise) if rise else float('nan'), la

print('名稱'.ljust(12) + ''.join(f'{f // 1000:>5}k' for f in FREQS) + '   尖銳  重心Hz  起音ms  A響度')
for f in sorted(glob.glob(os.path.join(d, '*.wav'))):
    y, sr = librosa.load(f, sr=44100)
    s, sh, c, r, la = measure(y, sr)
    print(os.path.basename(f)[:-4].ljust(12) + ''.join(f'{v:6.1f}' for v in s) + f'{sh:7.2f}{c:8.0f}{r:8.2f}{la:7.1f}')
