# weapon cutout: only edge-connected background (light steel inside the outline stays)
import sys, numpy as np, cv2
from PIL import Image
from scipy import ndimage
def cut(rgb, thr=6):
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    bg = np.median(border, axis=0)
    d = np.sqrt(((cv2.GaussianBlur(lab, (3, 3), 0) - bg) ** 2).sum(-1))
    near = d < thr
    lbl, _ = ndimage.label(near)
    edge = np.unique(np.concatenate([lbl[0], lbl[-1], lbl[:, 0], lbl[:, -1]])); edge = edge[edge > 0]
    bgm = np.isin(lbl, edge)
    fg = ~bgm
    fl, fn = ndimage.label(fg); sz = ndimage.sum(fg, fl, range(1, fn + 1))
    fg = np.isin(fl, [i + 1 for i, s in enumerate(sz) if s >= 80])
    dist = cv2.distanceTransform(fg.astype(np.uint8), cv2.DIST_L2, 3)
    band = fg & (dist <= 2)
    alpha = fg.astype(np.float32)
    alpha[band] = np.clip((d[band] - 3) / 14, 0, 1)
    bgrgb = np.median(np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]]), axis=0).astype(np.float32)
    a = np.maximum(alpha[..., None], 0.08)
    out = rgb.astype(np.float32)
    out = np.where(band[..., None], np.clip((out - (1 - a) * bgrgb) / a, 0, 255), out)
    alpha[alpha < 0.06] = 0
    g = cv2.cvtColor(out.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    return np.dstack([g, g, g, (alpha * 255).astype(np.uint8)])
if __name__ == '__main__':
    for n in ['weapon_shop', 'weapon_legendary']:
        rgb = np.asarray(Image.open(f'/mnt/user-data/uploads/nano-generation/{n}.jpg').convert('RGB'))
        o = cut(rgb); ys, xs = np.where(o[..., 3] > 0)
        o = o[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        Image.fromarray(o).save(f'weapons/{n}_cut.png'); print(n, o.shape)
