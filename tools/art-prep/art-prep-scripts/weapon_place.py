# put each weapon diagonally behind the body: hilt over the figure's right shoulder (viewer's left)
import sys, numpy as np, cv2
from PIL import Image
S = 512
ANG, L, CX, CY = [float(v) for v in (sys.argv[1:5] if len(sys.argv) > 4 else (40, 330, 256, 300))]
for n in ['weapon_shop', 'weapon_legendary']:
    w = np.asarray(Image.open(f'weapons/{n}_cut.png')).astype(np.float32)
    h = w.shape[0]
    ys, xs = np.where(w[int(h * 0.55):, :, 3] > 128)
    axis_x = np.median(xs)                       # scabbard center line
    s = L / h
    t = np.deg2rad(ANG)
    # source point (axis_x, h/2) -> (CX, CY); rotate clockwise by ANG so the top goes left
    R = np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]]) * s
    R = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]]) * s
    src_c = np.array([axis_x, h / 2])
    off = np.array([CX, CY]) - R @ src_c
    M = np.hstack([R, off[:, None]]).astype(np.float32)
    pm = w.copy(); pm[..., :3] *= w[..., 3:4] / 255
    o = cv2.warpAffine(pm, M, (S, S), flags=cv2.INTER_AREA, borderValue=0)
    a = np.clip(o[..., 3], 0, 255); g = np.where(a > 0, o[..., 0] * 255 / np.maximum(a, 1e-3), 0)
    out = np.dstack([g, g, g, a]).clip(0, 255).astype(np.uint8)
    Image.fromarray(out).save(f'weapons/{n}.png')
    ys, xs = np.where(a > 0); print(n, 'bbox', xs.min(), xs.max(), ys.min(), ys.max())
