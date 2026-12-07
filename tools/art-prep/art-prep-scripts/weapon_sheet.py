import numpy as np
from PIL import Image, ImageDraw
classes = ['none','bard','erudite','warrior','knight','dancer','acrobat','monk','sorcerer']
combos = [('weapon_shop', 'armor_robe', (255,255,255), (255,255,255)), ('weapon_shop', 'armor_shop', (150,200,255), (110,170,255)),
          ('weapon_legendary', 'armor_legendary', (255,215,120), (255,200,90))]
def tint(im, c):
    a = np.asarray(im).astype(np.float32); a[..., :3] *= np.array(c) / 255; return Image.fromarray(a.astype(np.uint8))
T = 256
sheet = Image.new('RGB', (T * 10, T * 3), (60, 66, 80))
for r, (wn, an, wc, ac) in enumerate(combos):
    W = tint(Image.open(f'weapons/{wn}.png').convert('RGBA'), wc); A = tint(Image.open(f'armor/{an}.png').convert('RGBA'), ac)
    tile = Image.new('RGBA', (512, 512), (60, 66, 80, 255)); tile.alpha_composite(W)
    sheet.paste(tile.convert('RGB').resize((T, T), Image.LANCZOS), (0, r * T))
    for c, cn in enumerate(classes):
        tile = Image.new('RGBA', (512, 512), (60, 66, 80, 255))
        tile.alpha_composite(W); tile.alpha_composite(Image.open(f'art/final/bust_{cn}.png').convert('RGBA')); tile.alpha_composite(A)
        ImageDraw.Draw(tile).text((8, 8), cn, fill=(255, 255, 255))
        sheet.paste(tile.convert('RGB').resize((T, T), Image.LANCZOS), ((c + 1) * T, r * T))
sheet.save('weapons/weapon_sheet.png')
