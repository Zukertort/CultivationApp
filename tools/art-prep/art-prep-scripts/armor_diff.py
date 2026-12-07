import numpy as np, cv2, sys
from PIL import Image
sys.path.insert(0, 'scripts'); from cutout import cutout
base = np.asarray(Image.open('/mnt/user-data/uploads/931eb3ec-image.png').convert('RGB'))
H, W = base.shape[:2]
blab = cv2.cvtColor(cv2.GaussianBlur(base, (5, 5), 0), cv2.COLOR_RGB2LAB).astype(np.float32)
tiles = []
for n in ['starting_robe', 'armor_shop', 'legendary_armor']:
    im = np.asarray(Image.open(f'/mnt/user-data/uploads/nano-generation/{n}.jpg').convert('RGB'))
    im = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)
    Image.fromarray(im).save(f'armor/{n}_raw.png')
    co = cutout(im); Image.fromarray(co).save(f'armor/{n}_cut.png')
    alab = cv2.cvtColor(cv2.GaussianBlur(im, (5, 5), 0), cv2.COLOR_RGB2LAB).astype(np.float32)
    d = np.sqrt(((alab - blab) ** 2).sum(-1))
    np.save(f'armor/{n}_diff.npy', d)
    tiles.append(np.clip(d * 4, 0, 255).astype(np.uint8))
Image.fromarray(np.hstack(tiles)).resize((3*440, 584)).save('armor/diff.png')
