# aura: one soft qi glow for every class: an oval behind the figure whose edge flickers
# into rising wisps; white with alpha only, tinted and pulsed in code
import numpy as np, cv2
from PIL import Image
S = 512
rng = np.random.default_rng(7)
X, Y = np.meshgrid(np.arange(S, dtype=np.float32), np.arange(S, dtype=np.float32))
cx, cy, rx, ry = 256, 262, 172, 252
def noise(sx, sy, oct=4):
    n = np.zeros((S, S), np.float32)
    for o in range(oct):
        r = rng.standard_normal((S, S)).astype(np.float32)
        n += cv2.GaussianBlur(r, (0, 0), sigmaX=sx / 2 ** o, sigmaY=sy / 2 ** o) * (0.6 ** o)
    return (n - n.min()) / (n.max() - n.min())
wisp = noise(5, 26)                                # tall streaks: qi rising
up = np.clip((cy - Y) / ry, 0, 1)                  # 0 at the middle, 1 at the top
r = np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)
edge = 1 + (0.10 + 0.22 * up) * (wisp - 0.45) * 2  # flickering edge, longer flames toward the top
a = np.clip((edge - r) / 0.6, 0, 1) ** 1.2
a *= 0.55 + 0.45 * wisp
a = cv2.GaussianBlur(a, (0, 0), 1.5) * 0.95
fade = np.clip(np.minimum.reduce([X, S - 1 - X, Y, S - 1 - Y]) / 8, 0, 1)
a *= fade
Image.fromarray(np.dstack([np.full((S, S, 3), 255, np.uint8), (a * 255).astype(np.uint8)])).save('glows/aura.png')
