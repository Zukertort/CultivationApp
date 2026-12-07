import sys, numpy as np
from PIL import Image, ImageDraw
d = sys.argv[1]
names = ['none','bard','erudite','warrior','knight','dancer','acrobat','monk','sorcerer']
ims = [Image.open(f'{d}/bust_{n}.png').convert('RGBA') for n in names]
# onion skin: average of all nine over white; aligned bodies stay sharp
acc = np.zeros((512, 512, 3), np.float32)
for im in ims:
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
    acc += np.asarray(bg.convert('RGB'), np.float32)
onion = Image.fromarray((acc / len(ims)).astype(np.uint8))
# sheet: 9 tiles over a checker-free neutral with guide lines
sheet = Image.new('RGB', (512 * 5, 512 * 2), (60, 66, 80))
for i, im in enumerate(ims):
    x, y = (i % 5) * 512, (i // 5) * 512
    tile = Image.new('RGBA', (512, 512), (60, 66, 80, 255)); tile.alpha_composite(im)
    dr = ImageDraw.Draw(tile)
    dr.line([(256, 0), (256, 511)], fill=(0, 255, 255), width=1)
    dr.rectangle([0, 0, 511, 511], outline=(120, 120, 120))
    dr.text((8, 8), names[i], fill=(255, 255, 255))
    sheet.paste(tile.convert('RGB'), (x, y))
sheet.paste(onion, (4 * 512, 512))
sheet.save(f'{d}/../contact_sheet.png')
