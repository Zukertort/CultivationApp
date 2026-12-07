# weakening soul colors as overlays drawn in front of the avatar:
#   damage_violet: thin violet smoke rising around the figure   (a demon above 70% HP)
#   damage_black:  heavier black smoke up to the chest           (above 80%)
#   damage_broken: dark cracks over the body, drawn with black smoke (above 90% or no demon)
import glob, numpy as np, cv2
from PIL import Image
S = 512
rng = np.random.default_rng(3)
X, Y = np.meshgrid(np.arange(S, dtype=np.float32), np.arange(S, dtype=np.float32))
alphas = [np.asarray(Image.open(f))[..., 3] / 255 for f in sorted(glob.glob('art/final/bust_*.png'))]
union = (np.max(alphas, 0) > 0.3).astype(np.uint8)
common = (np.min(alphas, 0) > 0.6).astype(np.uint8)              # body every class shares
dist_out = cv2.distanceTransform(1 - union, cv2.DIST_L2, 5)
def noise(sx, sy, oct=4, seed=None):
    g = np.random.default_rng(seed) if seed is not None else rng
    n = np.zeros((S, S), np.float32)
    for o in range(oct):
        r = g.standard_normal((S, S)).astype(np.float32)
        n += cv2.GaussianBlur(r, (0, 0), sigmaX=max(sx / 2 ** o, 0.8), sigmaY=max(sy / 2 ** o, 0.8)) * (0.55 ** o)
    return (n - n.min()) / (n.max() - n.min())
def smoke(top, reach, density, seed):
    """smoke rising from the feet up to row `top`; strongest just outside the outline"""
    n1 = noise(16, 30, oct=3, seed=seed); n2 = noise(7, 16, oct=2, seed=seed + 1)
    # domain warp: puffs curl as they rise
    wx = (noise(30, 30, oct=2, seed=seed + 2) - 0.5) * 30
    n1 = cv2.remap(n1, (X + wx).astype(np.float32), Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    tex = np.clip((0.75 * n1 + 0.25 * n2 - 0.40) / 0.30, 0, 1)
    tex = cv2.GaussianBlur(tex, (0, 0), 2.0)
    near = np.exp(-dist_out / reach)                                # hugs the figure
    rise = np.clip((Y - top) / 120, 0, 1)                           # fades out going up
    a = tex * near * rise * density
    a[union > 0] *= 0.45                                            # thinner over the body so the face stays clear
    fade = np.clip(np.minimum.reduce([X, S - 1 - X, Y, S - 1 - Y]) / 8, 0, 1)
    return cv2.GaussianBlur(a, (0, 0), 1.0) * fade
def save(name, rgb, a):
    out = np.dstack([np.broadcast_to(np.array(rgb, np.float32), (S, S, 3)), np.clip(a, 0, 1) * 255]).astype(np.uint8)
    Image.fromarray(out).save(f'damage/{name}.png')
save('damage_violet', (150, 80, 220), smoke(top=250, reach=16, density=0.95, seed=21))
save('damage_black', (14, 10, 20), smoke(top=170, reach=15, density=1.1, seed=31))
# cracks: branching random walks inside the shared body, dark core with a thin pale rim
canvas = np.zeros((S * 2, S * 2), np.float32)                      # drawn at 2x, then downsampled
inside = cv2.erode(common, np.ones((9, 9), np.uint8))
ys, xs = np.where(inside[240:470] > 0); ys = ys + 240
def walk(x, y, ang, length, width, depth):
    pts = [(x, y)]
    for _ in range(int(length)):
        ang += rng.normal(0, 0.08) + (rng.choice([-1, 1]) * rng.uniform(0.5, 0.9) if rng.random() < 0.12 else 0)
        x += 3 * np.cos(ang); y += 3 * np.sin(ang)
        if not (0 <= int(y) < S and 0 <= int(x) < S) or inside[int(y), int(x)] == 0: break
        pts.append((x, y))
        if depth < 2 and rng.random() < 0.06:
            walk(x, y, ang + rng.choice([-1, 1]) * rng.uniform(0.6, 1.1), length * 0.5, max(width * 0.6, 1.0), depth + 1)
    if len(pts) > 1:
        p = (np.array(pts) * 2).astype(np.int32)
        for i in range(len(p) - 1):
            w = max(1, int(round(width * 2 * (1 - i / len(p)) + 1)))
            cv2.line(canvas, tuple(p[i]), tuple(p[i + 1]), 1.0, w, cv2.LINE_AA)
for _ in range(6):
    i = rng.integers(len(xs)); x0, y0 = xs[i], ys[i]
    for a0 in rng.uniform(0, 2 * np.pi, 3):
        walk(float(x0), float(y0), a0, rng.uniform(12, 26), 2.0, 0)
core = cv2.resize(canvas, (S, S), interpolation=cv2.INTER_AREA)
rim = np.clip(cv2.GaussianBlur(core, (0, 0), 1.6) * 2.2 - core, 0, 1) * 0.85
a = np.clip(core + rim, 0, 1) * inside
shade = core / np.maximum(core + rim, 1e-3)                        # 1 in the crack, 0 on the rim
rgb = np.dstack([shade * 15 + (1 - shade) * 205, shade * 8 + (1 - shade) * 165, shade * 22 + (1 - shade) * 255])
Image.fromarray(np.dstack([rgb, a * 255]).astype(np.uint8)).save('damage/damage_broken.png')
