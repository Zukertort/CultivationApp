# soul orb (256): bright core, soft halo, two spiral qi wisps; white with alpha, tinted in code
import numpy as np, cv2
from PIL import Image
S = 256; c = S / 2
rng = np.random.default_rng(11)
X, Y = np.meshgrid(np.arange(S, dtype=np.float32) - c + 0.5, np.arange(S, dtype=np.float32) - c + 0.5)
r = np.sqrt(X ** 2 + Y ** 2) / c; th = np.arctan2(Y, X)
core = np.clip(1 - r / 0.36, 0, 1) ** 0.6
halo = np.exp(-(r / 0.42) ** 2) * 0.8
spiral = np.zeros_like(r)
for k, ph in [(2, 0.0), (2, np.pi)]:
    s = np.cos(k * th + 9 * r + ph)                       # two arms winding outwards
    spiral += np.clip(s, 0, 1) ** 6 * np.exp(-((r - 0.62) / 0.22) ** 2)
n = cv2.GaussianBlur(rng.standard_normal((S, S)).astype(np.float32), (0, 0), 6); n = (n - n.min()) / (n.max() - n.min())
a = np.clip(core + halo + 0.75 * spiral * (0.6 + 0.4 * n), 0, 1)
a = cv2.GaussianBlur(a, (0, 0), 1.0)
a *= np.clip((1 - r) / 0.08, 0, 1)
g = np.full((S, S), 255.0)
Image.fromarray(np.dstack([g, g, g, a * 255]).astype(np.uint8)).save('glows/soul_orb.png')
