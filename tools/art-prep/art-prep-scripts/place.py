import sys, json, numpy as np, cv2
from PIL import Image
d, outdir, S = sys.argv[1], sys.argv[2], 512
al = json.load(open(f'{d}/align.json'))
names = ['none'] + list(al)
imgs = {n: np.asarray(Image.open(f'{d}/cell_{n}.png')) for n in names}
T = {'none': (1.0, 0.0, 0.0)}
T.update({n: (a['scale'], a['ox'], a['oy']) for n, a in al.items()})
# union bbox in base coordinates
xs0, ys0, xs1, ys1 = [], [], [], []
for n in names:
    s, ox, oy = T[n]
    ys, xs = np.where(imgs[n][..., 3] > 20)
    xs0.append((xs.min() - ox) / s); xs1.append((xs.max() - ox) / s)
    ys0.append((ys.min() - oy) / s); ys1.append((ys.max() - oy) / s)
U = (min(xs0), min(ys0), max(xs1), max(ys1))
base_a = imgs['none'][..., 3]
by, bx = np.where(base_a > 0)
low = by > by.min() + 0.6 * (by.max() - by.min())
cx = bx[low].mean()                      # the body's center line (lower body)
margin = 10
half_w = max(cx - U[0], U[2] - cx)
k = min((S - 2 * margin) / (2 * half_w), (S - 2 * margin) / (U[3] - U[1]))
cxc = S / 2
c_x = cxc - k * cx
c_y = (S - margin) - k * U[3]
print('union', [round(v) for v in U], 'k', round(k, 4))
for n in names:
    s, ox, oy = T[n]
    a = k / s
    M = np.float32([[a, 0, c_x - a * ox], [0, a, c_y - a * oy]])
    src = imgs[n].astype(np.float32)
    # premultiply to avoid dark fringes when resampling
    pm = src.copy(); pm[..., :3] *= src[..., 3:4] / 255
    interp = cv2.INTER_AREA if a < 1 else cv2.INTER_CUBIC
    w = cv2.warpAffine(pm, M, (S, S), flags=interp, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    alpha = np.clip(w[..., 3], 0, 255)
    rgb = np.where(alpha[..., None] > 0, w[..., :3] * 255 / np.maximum(alpha[..., None], 1e-3), 0)
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    Image.fromarray(out).save(f'{outdir}/bust_{n}.png')
print('scale per class', {n: round(k / T[n][0], 3) for n in names})
