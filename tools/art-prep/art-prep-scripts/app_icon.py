# app icon set from the base character: head and shoulders over a gold qi aura on deep night blue
import numpy as np, cv2
from PIL import Image
N = 1024
src = np.asarray(Image.open('art/out/cell_none.png')).astype(np.float32)   # 880 x 1168 cutout of the base
# choke the matte a little: the gray cutout rim shows as a light halo on a dark background
al0 = src[..., 3] / 255
al0 = cv2.erode(al0, np.ones((3, 3), np.uint8))
al0 = np.clip((cv2.GaussianBlur(al0, (0, 0), 0.7) - 0.25) / 0.75, 0, 1)
src[..., 3] = al0 * 255
a = src[..., 3]
ys, xs = np.where(a > 0); top = ys.min()
head = a[top:top + 420]; hx = np.where(head.max(0) > 0)[0]; hcx = (hx.min() + hx.max()) / 2
X, Y = np.meshgrid(np.arange(N, dtype=np.float32), np.arange(N, dtype=np.float32))
def place(scale, cx, top_y):
    """head-and-shoulders: source top at top_y, head center at cx"""
    M = np.float32([[scale, 0, cx - scale * hcx], [0, scale, top_y - scale * top]])
    pm = src.copy(); pm[..., :3] *= pm[..., 3:4] / 255
    w = cv2.warpAffine(pm, M, (N, N), flags=cv2.INTER_CUBIC, borderValue=0)
    al = np.clip(w[..., 3], 0, 255)
    rgb = np.where(al[..., None] > 0, w[..., :3] * 255 / np.maximum(al[..., None], 1e-3), 0)
    return np.dstack([np.clip(rgb, 0, 255), al])
def background():
    r = np.sqrt((X - N / 2) ** 2 + (Y - N * 0.45) ** 2) / N
    c0, c1 = np.array([46, 40, 92]), np.array([12, 14, 34])
    t = np.clip(r / 0.75, 0, 1)[..., None]
    bg = c0 * (1 - t) + c1 * t
    glow = np.exp(-(r / 0.36) ** 2)[..., None]                  # gold qi aura behind the head
    bg = bg * (1 - 0.85 * glow) + np.array([255, 196, 84]) * 0.85 * glow
    rng = np.random.default_rng(5)                               # a few faint qi motes
    for _ in range(26):
        x, y, s = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(3, 9)
        d = np.exp(-(((X - x) ** 2 + (Y - y) ** 2) / (2 * s * s)))[..., None]
        bg = bg * (1 - 0.6 * d) + np.array([255, 230, 160]) * 0.6 * d
    return np.dstack([bg, np.full((N, N), 255.0)])
def over(dst, s):
    a = s[..., 3:4] / 255
    out = dst.copy(); out[..., :3] = s[..., :3] * a + dst[..., :3] * (1 - a); return out
def save(arr, name, size=N):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if size != N: im = im.resize((size, size), Image.LANCZOS)
    im.save(f'appicon/{name}')
bg = background()
# iOS / store icon: full bleed, head large, shoulders cut by the bottom edge
fig = place(1.55, N / 2, 70)
icon = over(bg, fig)
save(icon[..., :3], 'icon.png')
save(icon[..., :3], 'favicon.png', 48)
# Android adaptive: the mask shows about the middle 2/3, so the head sits inside a 640 px circle
fg = place(1.02, N / 2, 205)
save(fg, 'android-icon-foreground.png')
save(bg[..., :3], 'android-icon-background.png')
mono = np.dstack([np.full((N, N, 3), 255.0), fg[..., 3]])
save(mono, 'android-icon-monochrome.png')
# splash: transparent, the figure inside a soft gold glow
r = np.sqrt((X - N / 2) ** 2 + (Y - N * 0.47) ** 2) / N
glow = np.dstack([np.broadcast_to(np.array([255.0, 196, 84]), (N, N, 3)), 255 * 0.55 * np.exp(-(r / 0.28) ** 2)])
save(over_alpha := None or glow, 'tmp.png') if False else None
sp = glow.copy()
fa = fg[..., 3:4] / 255; ga = sp[..., 3:4] / 255
oa = fa + ga * (1 - fa)
sp_rgb = (fg[..., :3] * fa + sp[..., :3] * ga * (1 - fa)) / np.maximum(oa, 1e-3)
save(np.dstack([sp_rgb, oa[..., 0] * 255]), 'splash-icon.png')
