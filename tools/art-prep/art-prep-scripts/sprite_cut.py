# color cutout for standalone sprites: edge-connected background only, plus enclosed
# background pockets (gaps under a tail or between legs) that are big and flat
import numpy as np, cv2
from scipy import ndimage
def cut(rgb, thr=7, pocket_min=150):
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    bg = np.median(border, axis=0)
    d = np.sqrt(((cv2.GaussianBlur(lab, (3, 3), 0) - bg) ** 2).sum(-1))
    near = d < thr
    lbl, n = ndimage.label(near)
    edge = np.unique(np.concatenate([lbl[0], lbl[-1], lbl[:, 0], lbl[:, -1]])); edge = edge[edge > 0]
    bgm = np.isin(lbl, edge)
    # flat pockets: very close to the background color and large (real gaps, not light fur)
    flat = d < thr * 0.6
    pl, pn = ndimage.label(flat & ~bgm)
    if pn:
        sz = ndimage.sum(flat & ~bgm, pl, range(1, pn + 1))
        sd = ndimage.standard_deviation(d, pl, range(1, pn + 1))
        bgm |= np.isin(pl, [i + 1 for i in range(pn) if sz[i] >= pocket_min and sd[i] < 1.5])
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
    return np.dstack([out.astype(np.uint8), (alpha * 255).astype(np.uint8)])
def crop(o):
    ys, xs = np.where(o[..., 3] > 0); return o[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
def fit(o, S, box_w, box_h, bottom=None, cx=None, cy=None):
    """premultiplied resize of a cropped sprite into an S x S canvas"""
    h, w = o.shape[:2]; k = min(box_w / w, box_h / h)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    pm = o.astype(np.float32); pm[..., :3] *= pm[..., 3:4] / 255
    r = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    a = np.clip(r[..., 3], 0, 255)
    rgb = np.where(a[..., None] > 0, r[..., :3] * 255 / np.maximum(a[..., None], 1e-3), 0)
    r = np.dstack([np.clip(rgb, 0, 255), a]).astype(np.uint8)
    out = np.zeros((S, S, 4), np.uint8)
    x0 = int(round((cx if cx is not None else S / 2) - nw / 2))
    y0 = int(round(bottom - nh)) if bottom is not None else int(round((cy if cy is not None else S / 2) - nh / 2))
    out[y0:y0 + nh, x0:x0 + nw] = r
    return out
