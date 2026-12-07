import sys, numpy as np
from PIL import Image
sys.path.insert(0, sys.argv[4])
from cutout import cutout
grid = np.asarray(Image.open(sys.argv[1]).convert('RGB'))
outdir = sys.argv[2]
H, W = grid.shape[:2]; cw, ch = W // 4, H // 2
names = ['bard', 'erudite', 'warrior', 'knight', 'dancer', 'acrobat', 'monk', 'sorcerer']
for i, n in enumerate(names):
    r, c = divmod(i, 4)
    Image.fromarray(cutout(grid[r*ch:(r+1)*ch, c*cw:(c+1)*cw].copy())).save(f'{outdir}/cell_{n}.png')
Image.fromarray(cutout(np.asarray(Image.open(sys.argv[3]).convert('RGB')))).save(f'{outdir}/cell_none.png')
