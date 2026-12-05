"""
在一首參考曲裡找「特別的聲音」出現的時間點（只做分析，不擷取聲音）：
  1. 段落：每 2 小節的音量、亮度、打擊樂比例、頻寬，看編曲怎麼變
  2. 異常音框：和整首的典型音色差最多的時刻（MFCC＋頻譜對比的 z 分數距離）
  3. 滑音：諧波成分的音高在 0.3 秒內變化超過 4 個半音（像「咻～」「啵嗯」、彎音、磁帶減速）
  4. 斷奏／口吃：音量包絡在 16 分或 32 分音符速率上的強烈開關（gate、stutter）
  5. 濾波掃頻：頻譜滾降點在數秒內單調上升或下降超過一個八度
用法：.venv/Scripts/python find_special.py <mp3> [bpm]
"""
import sys
import numpy as np, librosa, scipy.signal as sps

f = sys.argv[1]
SR, HOP = 22050, 256
y, _ = librosa.load(f, sr=SR, mono=True)
dur = len(y) / SR
tempo = float(sys.argv[2]) if len(sys.argv) > 2 else float(librosa.beat.tempo(y=y, sr=SR)[0])
bar = 4 * 60 / tempo
fps = SR / HOP
def ts(t): return f'{int(t // 60)}:{t % 60:04.1f}'

H, P = librosa.effects.hpss(y, margin=2.0)
S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP))
fr = librosa.fft_frequencies(sr=SR, n_fft=2048)
rms = librosa.feature.rms(S=S)[0]
cen = librosa.feature.spectral_centroid(S=S, sr=SR)[0]
roll = librosa.feature.spectral_rolloff(S=S, sr=SR, roll_percent=0.85)[0]
flat = librosa.feature.spectral_flatness(S=S)[0]
Pr = librosa.feature.rms(y=P, hop_length=HOP)[0]; Hr = librosa.feature.rms(y=H, hop_length=HOP)[0]
n = min(len(rms), len(Pr), len(Hr))
low = S[fr < 150].sum(0); hi = S[fr > 5000].sum(0)

print(f'檔案長 {ts(dur)}，速度 {tempo:.1f} BPM，一小節 {bar:.2f} 秒\n')
print('── 1. 段落（每 2 小節）──')
print('時間      音量dB  亮度Hz  滾降Hz  打擊比  低頻比  高頻比  噪音度')
seg = 2 * bar
for s0 in np.arange(0, dur - 0.5, seg):
    a, b = int(s0 * fps), min(n, int((s0 + seg) * fps))
    if b <= a: break
    r = rms[a:b]
    print(f'{ts(s0):8s} {20*np.log10(r.mean()+1e-9):7.1f} {np.median(cen[a:b]):7.0f} {np.median(roll[a:b]):7.0f}'
          f' {Pr[a:b].mean()/(Pr[a:b].mean()+Hr[a:b].mean()):7.2f} {low[a:b].sum()/S[:,a:b].sum():7.2f}'
          f' {hi[a:b].sum()/S[:,a:b].sum():7.3f} {np.median(flat[a:b]):7.3f}')

print('\n── 2. 異常音框（和整首典型音色差最多的時刻）──')
M = librosa.feature.mfcc(S=librosa.power_to_db(S ** 2), n_mfcc=20)
C = librosa.feature.spectral_contrast(S=S, sr=SR)
X = np.vstack([M, C])
med = np.median(X, 1, keepdims=True); iqr = np.subtract(*np.percentile(X, [75, 25], 1))[:, None] + 1e-6
d = np.sqrt((((X - med) / iqr) ** 2).mean(0))
d[rms < rms.max() * 0.03] = 0                      # 太小聲的音框不算
ds = np.convolve(d, np.ones(int(0.4 * fps)) / int(0.4 * fps), mode='same')
pk, _ = sps.find_peaks(ds, distance=int(2.5 * fps))
top = sorted(pk, key=lambda i: -ds[i])[:14]
print('時間      偏離度  亮度Hz  噪音度  打擊比  說明')
for i in sorted(top):
    a, b = max(0, i - int(0.3 * fps)), min(n, i + int(0.3 * fps))
    pr = Pr[a:b].mean() / (Pr[a:b].mean() + Hr[a:b].mean())
    lowr = low[a:b].sum() / S[:, a:b].sum()
    note = []
    if np.median(cen[a:b]) < 700: note.append('很悶／低頻為主')
    if np.median(cen[a:b]) > 3500: note.append('很亮')
    if np.median(flat[a:b]) > 0.05: note.append('噪音成分多')
    if 20 * np.log10(rms[a:b].mean() / np.median(rms) + 1e-9) < -8: note.append('突然變小聲（斷點？）')
    if lowr > 0.5: note.append('低頻很重')
    print(f'{ts(i / fps):8s} {ds[i]:7.2f} {np.median(cen[a:b]):7.0f} {np.median(flat[a:b]):7.3f} {pr:7.2f}  {"、".join(note)}')

print('\n── 3. 滑音（0.3 秒內音高變化 ≥ 4 半音）──')
f0, vflag, vprob = librosa.pyin(H, fmin=70, fmax=1800, sr=SR, hop_length=HOP * 2, frame_length=2048)
fps2 = fps / 2
midi = librosa.hz_to_midi(f0)
w = int(0.3 * fps2)
glides = []
i = 0
while i < len(midi) - w:
    seg_m = midi[i:i + w]
    ok = ~np.isnan(seg_m)
    if ok.sum() >= w * 0.8:
        dm = seg_m[ok][-1] - seg_m[ok][0]
        mono = np.all(np.diff(seg_m[ok]) >= -0.3) or np.all(np.diff(seg_m[ok]) <= 0.3)
        if abs(dm) >= 4 and mono:
            glides.append((i / fps2, dm, np.nanmedian(seg_m)))
            i += w; continue
    i += 1
if not glides: print('（沒有）')
for t, dm, m in glides[:40]:
    print(f'{ts(t):8s} {"上" if dm > 0 else "下"}滑 {abs(dm):4.1f} 半音，中心約 {librosa.midi_to_note(int(round(m)))}')
print(f'共 {len(glides)} 處')

print('\n── 4. 斷奏／口吃（音量在 16 分或 32 分音符速率上強烈開關）──')
env = librosa.feature.rms(y=y, frame_length=512, hop_length=64)[0]
efps = SR / 64
win = int(1.0 * efps)
f16, f32 = tempo / 60 * 4, tempo / 60 * 8
hits = []
for a in range(0, len(env) - win, win // 2):
    e = env[a:a + win]; e = e - e.mean()
    if np.abs(e).max() < env.max() * 0.02: continue
    spec = np.abs(np.fft.rfft(e * np.hanning(len(e)))) ** 2
    fq = np.fft.rfftfreq(len(e), 1 / efps)
    def band(fc): return spec[(fq > fc * 0.93) & (fq < fc * 1.07)].sum()
    tot = spec[(fq > 1) & (fq < 40)].sum() + 1e-12
    r16, r32 = band(f16) / tot, band(f32) / tot
    if r32 > 0.18 or r16 > 0.45:
        hits.append((a / efps, r16, r32))
if not hits: print('（沒有）')
for t, r16, r32 in hits:
    print(f'{ts(t):8s} 16分 {r16:.2f}  32分 {r32:.2f}  {"← 32分口吃" if r32 > 0.18 else ""}')

print('\n── 5. 濾波掃頻（滾降點數秒內單調變化 ≥ 1 八度）──')
lr = np.log2(np.maximum(roll, 50))
lrs = np.convolve(lr, np.ones(int(0.5 * fps)) / int(0.5 * fps), mode='same')
step = int(0.25 * fps)
sw = []
for L in (int(1 * fps), int(2 * fps), int(4 * fps), int(8 * fps)):
    for a in range(0, len(lrs) - L, step):
        seg_l = lrs[a:a + L:step]
        dl = seg_l[-1] - seg_l[0]
        if abs(dl) >= 1 and (np.all(np.diff(seg_l) >= -0.05) or np.all(np.diff(seg_l) <= 0.05)):
            sw.append((a / fps, (a + L) / fps, dl))
sw.sort()
merged = []
for s in sw:
    if merged and s[0] <= merged[-1][1] and np.sign(s[2]) == np.sign(merged[-1][2]):
        merged[-1] = (merged[-1][0], max(merged[-1][1], s[1]), s[2] if abs(s[2]) > abs(merged[-1][2]) else merged[-1][2])
    else:
        merged.append(s)
if not merged: print('（沒有）')
for a, b, dl in merged:
    print(f'{ts(a)}–{ts(b)}  滾降點{"上升" if dl > 0 else "下降"} {abs(dl):.1f} 八度（{"打開濾波／變亮" if dl > 0 else "關濾波／變悶"}）')
