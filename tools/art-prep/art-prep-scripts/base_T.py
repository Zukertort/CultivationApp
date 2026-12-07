# the 512-canvas transform of the base cell (same math as place.py)
import json, numpy as np
from PIL import Image
def base_transform(d, S=512, margin=10):
    al = json.load(open(f'{d}/align.json'))
    names = ['none'] + list(al)
    T = {'none': (1.0, 0.0, 0.0)}; T.update({n: (a['scale'], a['ox'], a['oy']) for n, a in al.items()})
    xs0, ys0, xs1, ys1 = [], [], [], []
    imgs = {}
    for n in names:
        im = np.asarray(Image.open(f'{d}/cell_{n}.png')); imgs[n] = im
        s, ox, oy = T[n]; ys, xs = np.where(im[..., 3] > 20)
        xs0.append((xs.min()-ox)/s); xs1.append((xs.max()-ox)/s); ys0.append((ys.min()-oy)/s); ys1.append((ys.max()-oy)/s)
    U = (min(xs0), min(ys0), max(xs1), max(ys1))
    by, bx = np.where(imgs['none'][..., 3] > 0)
    low = by > by.min() + 0.6*(by.max()-by.min()); cx = bx[low].mean()
    half_w = max(cx-U[0], U[2]-cx)
    k = min((S-2*margin)/(2*half_w), (S-2*margin)/(U[3]-U[1]))
    return k, S/2 - k*cx, (S-margin) - k*U[3]
if __name__ == '__main__':
    print(base_transform('art/out'))
