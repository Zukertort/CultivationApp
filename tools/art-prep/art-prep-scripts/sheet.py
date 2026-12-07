from PIL import Image, ImageDraw
names = ['nav_trials','nav_body','nav_soul','qi','gold','potion_gain','potion_legendary','golden_ticket','dragon_scale','wearable_soul','wearable_pet_keep','wearable_pet_halo']
src = {n: f'png/{n}.png' for n in names}
W = Image.new('RGB', (len(names) * 150, 150 + 60 + 40), (60, 66, 80))
for i, n in enumerate(names):
    im = Image.open(src[n]).convert('RGBA')
    t = Image.new('RGBA', (128, 128), (60, 66, 80, 255)); t.alpha_composite(im); W.paste(t.convert('RGB'), (i * 150 + 11, 11))
    for j, s in enumerate([48, 32]):
        sm = im.resize((s, s), Image.LANCZOS); b = Image.new('RGBA', (s, s), (235, 232, 225, 255)); b.alpha_composite(sm)
        W.paste(b.convert('RGB'), (i * 150 + 20 + j * 60, 160))
    ImageDraw.Draw(W).text((i * 150 + 8, 225), n, fill=(255, 255, 255))
W.save('icons_sheet.png')
