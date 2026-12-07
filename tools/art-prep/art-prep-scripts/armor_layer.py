# armor layer = the pixels the edit changed below the chin, holes filled, hands and face left out
import sys, numpy as np, cv2
from PIL import Image
from scipy import ndimage
sys.path.insert(0, 'scripts'); from base_T import base_transform
base = np.asarray(Image.open('/mnt/user-data/uploads/931eb3ec-image.png').convert('RGB'))
H, W = base.shape[:2]
ca = np.asarray(Image.open('art/out/cell_none.png'))[..., 3]
ys, xs = np.where(ca > 0); top, bot = ys.min(), ys.max(); fh = bot - top
chin = int(top + 0.40 * fh)
neck_top = int(top + 0.30 * fh)
blab = cv2.cvtColor(base, cv2.COLOR_RGB2LAB).astype(np.float32)
skin = (blab[..., 0] > 95) & (blab[..., 1] > 134) & (blab[..., 2] > 140) & (ca > 0)
skin = cv2.morphologyEx(skin.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
Image.fromarray((skin * 255).astype(np.uint8)).save('armor/skin.png')
k, cx, cy = base_transform('art/out')
M = np.float32([[k, 0, cx], [0, k, cy]])
for n, out in [('starting_robe', 'armor_robe'), ('armor_shop', 'armor_shop'), ('legendary_armor', 'armor_legendary')]:
    cut = np.asarray(Image.open(f'armor/{n}_cut.png')).astype(np.float32)
    d = np.load(f'armor/{n}_diff.npy')
    m = (d > 14) & (cut[..., 3] > 0)
    m[:chin] = False
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    m = ndimage.binary_fill_holes(m)
    # above the chin cut: collar tips and pauldron edges, only where the edit changed things
    # and connected to the torso (face and hair did not change)
    up = (d > 22) & (cut[..., 3] > 0); up[:neck_top] = False; up[chin:] = False
    up = cv2.morphologyEx(up.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
    cand = up | m
    lbl0, _ = ndimage.label(cand)
    keep = np.unique(lbl0[m & (np.arange(H)[:, None] >= chin + 5)]); keep = keep[keep > 0]
    m = np.isin(lbl0, keep)
    m = ndimage.binary_fill_holes(m)
    # hands and visible skin stay with the class layer
    m &= ~(skin & (d < 18))
    lbl, nl = ndimage.label(m); sz = ndimage.sum(m, lbl, range(1, nl + 1))
    m = np.isin(lbl, [i + 1 for i, s in enumerate(sz) if s > 0.02 * sz.max()])
    # the cutout's pocket rule punches light-gray plates out as background; inside the
    # armor, a pixel the edit changed is armor, not background
    ca_ = cut[..., 3].copy()
    ca_[m & (d > 14) & (ca_ == 0)] = 255
    cut[..., 3] = ca_
    m &= cut[..., 3] > 0
    soft = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)
    alpha = np.minimum(cut[..., 3] / 255, soft)
    gray = cv2.cvtColor(cut[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    rgba = np.dstack([gray, gray, gray, alpha * 255])
    rgba[alpha == 0] = 0
    Image.fromarray(rgba.astype(np.uint8)).save(f'armor/{out}_raw.png')
    pm = rgba.copy(); pm[..., :3] *= rgba[..., 3:4] / 255
    w = cv2.warpAffine(pm, M, (512, 512), flags=cv2.INTER_AREA, borderValue=0)
    a = np.clip(w[..., 3], 0, 255)
    g = np.where(a > 0, w[..., 0] * 255 / np.maximum(a, 1e-3), 0)
    Image.fromarray(np.dstack([g, g, g, a]).clip(0, 255).astype(np.uint8)).save(f'armor/{out}.png')
print('chin row', chin, 'of', top, bot)
