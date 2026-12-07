import sys, numpy as np
from PIL import Image
sys.path.insert(0, 'scripts'); from sprite_cut import cut, crop, fit
U = '/mnt/user-data/uploads/nano-generation/'
S, M = 256, 8
# relative size: the turtle is small, the horse and lion fill the frame
size = {'turtle': 0.70, 'panda': 0.86, 'horse': 1.0, 'tiger': 0.92, 'lion': 1.0}
for n, k in size.items():
    o = crop(cut(np.asarray(Image.open(U + n + '.jpg').convert('RGB'))))
    Image.fromarray(fit(o, S, (S - 2 * M) * k, (S - 2 * M) * k, bottom=S - M)).save(f'comp/companion_{n}.png')
o = crop(cut(np.asarray(Image.open(U + 'Golden Dragon Scale Emblem.png').convert('RGB'))))
Image.fromarray(fit(o, 64, 60, 60)).save('comp/scale.png')
Image.fromarray(fit(o, 128, 116, 116)).save('comp/dragon_scale.png')
o = crop(cut(np.asarray(Image.open(U + 'Golden dragon wings.png').convert('RGB'))))
Image.fromarray(o).save('comp/wings_cut.png'); print('wings cut', o.shape)
