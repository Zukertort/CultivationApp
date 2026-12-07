import sys, numpy as np, cv2
from PIL import Image
from scipy import ndimage

BG = None
def cutout(rgb):
    """Transparent background: flat light-gray background and its ground shadow removed."""
    h, w = rgb.shape[:2]
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    border = np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    bg = np.median(border, axis=0)
    d = np.sqrt(((lab - bg) ** 2).sum(-1))
    chroma = np.sqrt((lab[..., 1] - 128) ** 2 + (lab[..., 2] - 128) ** 2)
    near = d < 9
    lbl, n = ndimage.label(near)
    sizes = ndimage.sum(near, lbl, range(1, n + 1))
    keep_bg = np.zeros(n + 1, bool)
    edge_lbls = set(np.unique(np.concatenate([lbl[0], lbl[-1], lbl[:, 0], lbl[:, -1]])))
    L = lab[..., 0]
    objs = ndimage.find_objects(lbl)
    for i, s in enumerate(sizes, 1):
        if i in edge_lbls:
            keep_bg[i] = True
        elif s >= 12:
            # an enclosed pocket counts as background only when darker art surrounds it
            # (gaps between dark strands), never inside light hair or ribbons
            sl = objs[i - 1]
            y0, y1 = max(sl[0].start - 4, 0), min(sl[0].stop + 4, h)
            x0, x1 = max(sl[1].start - 4, 0), min(sl[1].stop + 4, w)
            sub = lbl[y0:y1, x0:x1] == i
            ring = cv2.dilate(sub.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & ~sub
            if np.median(L[y0:y1, x0:x1][ring]) < bg[0] - 25:
                keep_bg[i] = True
    bgmask = keep_bg[lbl]
    # ground shadow: neutral mid grays below the lowest dark boot pixels, connected to background
    fg = ~bgmask
    # drop stray specks; the figure is the largest component
    flbl, fn = ndimage.label(fg)
    fsizes = ndimage.sum(fg, flbl, range(1, fn + 1))
    main = 1 + int(np.argmax(fsizes))
    small = np.isin(flbl, [i + 1 for i, s in enumerate(fsizes) if s < 60])
    bgmask |= small
    fg = ~bgmask
    dark = (lab[..., 0] < 100) & (flbl == main)
    rows = np.where(dark.any(1))[0]
    boot_bottom = rows.max() if len(rows) else h
    shadow = (chroma < 7) & (lab[..., 0] > 120) & fg
    yy = np.arange(h)[:, None]
    shadow &= yy > boot_bottom - (h * 0.035)
    grow = bgmask | shadow
    lbl2, _ = ndimage.label(grow)
    conn = set(np.unique(lbl2[bgmask]))
    conn.discard(0)
    bgmask = np.isin(lbl2, list(conn))
    # soft matte in a thin band along the edge, with the background's color removed
    fgm = ~bgmask
    dist = cv2.distanceTransform(fgm.astype(np.uint8), cv2.DIST_L2, 3)
    band = fgm & (dist <= 3)
    alpha = fgm.astype(np.float32)
    alpha[band] = np.clip((d[band] - 5) / 18, 0, 1)
    bg_rgb = np.median(np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]]), axis=0).astype(np.float32)
    out = rgb.astype(np.float32)
    a = np.maximum(alpha[..., None], 0.08)
    dec = (out - (1 - a) * bg_rgb) / a
    out = np.where(band[..., None], np.clip(dec, 0, 255), out)
    alpha[alpha < 0.06] = 0
    return np.dstack([out.astype(np.uint8), (alpha * 255).astype(np.uint8)])

if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    rgb = np.asarray(Image.open(src).convert('RGB'))
    Image.fromarray(cutout(rgb)).save(dst)
