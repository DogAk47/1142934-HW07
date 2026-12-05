"""
用 Demucs（htdemucs，四軌：vocals / drums / bass / other）把音檔拆開，存成 WAV。
用法：.venv/Scripts/python.exe -I separate.py 輸出資料夾 音檔1 [音檔2 ...]
  每個音檔輸出到 輸出資料夾/<檔名>/{vocals,drums,bass,other}.wav（44.1 kHz 立體聲 float32）。
模型快取放在 tools/music-research/.cache/torch（專案內，不寫進使用者的家目錄）。
讀檔用 ffmpeg、存檔用 soundfile，不經過 torchaudio 的 I/O。
"""
import glob
import os
import subprocess
import sys

import numpy as np
import soundfile as sf
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
torch.hub.set_dir(os.path.join(HERE, '.cache', 'torch', 'hub'))

from demucs.apply import apply_model  # noqa: E402
from demucs.pretrained import get_model  # noqa: E402

SR = 44100


def decode(path):
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', 'pipe:1'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).T.copy()


def main():
    out_root = sys.argv[1]
    # 萬用字元在 Python 裡展開：有些檔名是分解式假名（フ＋゜），在殼層裡打不出一樣的字
    files = [f for a in sys.argv[2:] for f in (sorted(glob.glob(a)) if any(c in a for c in '*?[') else [a])]
    torch.set_num_threads(max(1, os.cpu_count() - 2))
    model = get_model('htdemucs')
    model.eval()
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        dest = os.path.join(out_root, name)
        if all(os.path.exists(os.path.join(dest, s + '.wav')) for s in model.sources):
            print('skip (already done):', name, flush=True)
            continue
        os.makedirs(dest, exist_ok=True)
        x = decode(f)
        wav = torch.from_numpy(x)
        ref = wav.mean(0)
        mean, std = ref.mean(), ref.std()
        with torch.no_grad():
            est = apply_model(model, ((wav - mean) / std)[None], device='cpu', shifts=1, split=True, overlap=0.25, progress=False)[0]
        est = est * std + mean
        for src, y in zip(model.sources, est):
            sf.write(os.path.join(dest, src + '.wav'), y.numpy().T, SR, subtype='FLOAT')
        print('done:', name, f'{x.shape[1] / SR:.1f}s', flush=True)


if __name__ == '__main__':
    main()
