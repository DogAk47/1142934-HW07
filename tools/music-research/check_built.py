import json, sys, librosa, numpy as np
meta = json.load(open('out/meta.json', encoding='utf8'))
pref = ('vox', 'gtr', 'piano', 'glock', 'pizz', 'strings', 'bass', 'wurli', 'rhodes')
for k, v in meta.items():
    if 'root' not in v or not k.startswith(pref) or v['root'] > 92:
        continue
    y, sr = librosa.load(f'../../studio/samples/{k}.ogg', sr=22050)
    r = v['root']
    seg = np.pad(y[int(.03 * sr):int(.5 * sr)], (0, 4096))
    f0, vf, _ = librosa.pyin(seg, fmin=librosa.midi_to_hz(r - 14), fmax=librosa.midi_to_hz(r + 14), sr=sr, frame_length=4096 if r < 45 else 2048)
    f = f0[vf] if vf.any() else f0[~np.isnan(f0)]
    est = float(np.median(librosa.hz_to_midi(f))) if len(f) else float('nan')
    flag = '  <--' if not abs(est - r) <= 0.4 else ''
    print(f"{k:<16} root {r:3d} est {est:6.2f} dur {v['dur']:.2f}{flag}")
