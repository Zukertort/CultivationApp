import sys, numpy as np
from PIL import Image
sys.path.insert(0, 'scripts'); from sprite_cut import fit
W, TOP = (float(v) for v in (sys.argv[1:3] if len(sys.argv) > 2 else (496, 110)))
o = np.asarray(Image.open('comp/wings_cut.png'))
h, w = o.shape[:2]; nh = h * W / w
Image.fromarray(fit(o, 512, W, nh + 1, cy=TOP + nh / 2)).save('comp/wings.png')
