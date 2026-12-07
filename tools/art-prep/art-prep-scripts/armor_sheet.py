import numpy as np
from PIL import Image, ImageDraw
F = 'art/final'
classes = ['none','bard','erudite','warrior','knight','dancer','acrobat','monk','sorcerer']
armors = ['armor_robe', 'armor_shop', 'armor_legendary']
tints = [(255,255,255), (110,170,255), (255,200,90)]
def tint(im, c):
    a = np.asarray(im).astype(np.float32); a[..., :3] *= np.array(c) / 255; return Image.fromarray(a.astype(np.uint8))
T = 256
sheet = Image.new('RGB', (T * (len(classes) + 1), T * 3), (60, 66, 80))
for r, an in enumerate(armors):
    A = Image.open(f'armor/{an}.png').convert('RGBA')
    tile = Image.new('RGBA', (512, 512), (60, 66, 80, 255)); tile.alpha_composite(tint(A, tints[r]))
    ImageDraw.Draw(tile).text((8, 8), an, fill=(255, 255, 0))
    sheet.paste(tile.convert('RGB').resize((T, T)), (0, r * T))
    for c, cn in enumerate(classes):
        tile = Image.new('RGBA', (512, 512), (60, 66, 80, 255))
        tile.alpha_composite(Image.open(f'{F}/bust_{cn}.png').convert('RGBA'))
        tile.alpha_composite(tint(A, tints[r]))
        ImageDraw.Draw(tile).text((8, 8), cn, fill=(255, 255, 255))
        sheet.paste(tile.convert('RGB').resize((T, T), Image.LANCZOS), ((c + 1) * T, r * T))
sheet.save('armor/armor_sheet.png')
