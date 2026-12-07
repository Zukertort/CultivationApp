# align each armor edit to the raw base by the head (the part the edit left alone)
import sys, json, numpy as np, cv2
from PIL import Image
base = np.asarray(Image.open('/mnt/user-data/uploads/931eb3ec-image.png').convert('RGB'))
bg = cv2.cvtColor(base, cv2.COLOR_RGB2GRAY)
ca = np.asarray(Image.open('art/out/cell_none.png'))[..., 3]
ys, xs = np.where(ca > 0); top, bot = ys.min(), ys.max(); fh = bot - top
h0, h1 = top, int(top + 0.36 * fh)          # topknot to chin
l, r = xs[(ys >= h0) & (ys < h1)].min(), xs[(ys >= h0) & (ys < h1)].max()
tmpl = bg[h0:h1, l:r+1]
res = {}
for n in ['starting_robe', 'armor_shop', 'legendary_armor']:
    im = cv2.cvtColor(np.asarray(Image.open(f'/mnt/user-data/uploads/nano-generation/{n}.jpg').convert('RGB')), cv2.COLOR_RGB2GRAY)
    best = (-2,)
    for s in np.arange(0.96, 1.08, 0.001):
        t = cv2.resize(tmpl, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
        m = cv2.matchTemplate(im, t, cv2.TM_CCOEFF_NORMED); _, mx, _, loc = cv2.minMaxLoc(m)
        if mx > best[0]: best = (mx, s, loc)
    mx, s, (x, y) = best
    # armor pixel = base pixel * s + (ox, oy)
    res[n] = dict(score=round(float(mx), 4), scale=float(s), ox=float(x - l*s), oy=float(y - h0*s))
    print(n, res[n])
json.dump(res, open('armor/align.json', 'w'), indent=1)
