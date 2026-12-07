import sys, json, numpy as np, cv2
from PIL import Image

def comp_gray(rgba):
    rgb = rgba[..., :3].astype(np.float32); a = rgba[..., 3:4].astype(np.float32) / 255
    return cv2.cvtColor((rgb * a + 128 * (1 - a)).astype(np.uint8), cv2.COLOR_RGB2GRAY)

d = sys.argv[1]
base = np.asarray(Image.open(f'{d}/cell_none.png'))
ys, xs = np.where(base[..., 3] > 0)
top, bot, l, r = ys.min(), ys.max(), xs.min(), xs.max()
fh = bot - top
t0 = int(bot - 0.42 * fh)       # lower robe, hands, pants, boots: the same garment on every class
tmpl_full = comp_gray(base)[t0:bot + 1, l:r + 1]
res = {}
for n in ['bard', 'erudite', 'warrior', 'knight', 'dancer', 'acrobat', 'monk', 'sorcerer']:
    cell = comp_gray(np.asarray(Image.open(f'{d}/cell_{n}.png')))
    best = (-2, None, None)
    for s in np.arange(0.40, 0.56, 0.0025):
        t = cv2.resize(tmpl_full, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        if t.shape[0] >= cell.shape[0] or t.shape[1] >= cell.shape[1]: continue
        m = cv2.matchTemplate(cell, t, cv2.TM_CCOEFF_NORMED)
        _, mx, _, loc = cv2.minMaxLoc(m)
        if mx > best[0]: best = (mx, s, loc)
    mx, s, (x, y) = best
    # cell pixel = base pixel * s + offset  ->  base coords of the cell: (p - offset)/s
    res[n] = dict(score=round(float(mx), 3), scale=float(s), ox=float(x - l * s), oy=float(y - t0 * s))
    print(n, res[n])
json.dump(res, open(f'{d}/align.json', 'w'), indent=1)
