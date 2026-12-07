from PIL import Image, ImageDraw
rows = [('violet', ['damage_violet']), ('black', ['damage_black']), ('broken', ['damage_black', 'damage_broken'])]
setups = [('none', 'armor_robe', 'weapon_shop'), ('sorcerer', 'armor_shop', 'weapon_shop'), ('monk', 'armor_legendary', 'weapon_legendary'), ('dancer', None, None)]
T = 300
sheet = Image.new('RGB', (T * len(setups) * 2, T * len(rows)))
for r, (label, layers) in enumerate(rows):
    for c, (cn, an, wn) in enumerate(setups):
        for b, bg in enumerate([(60, 66, 80), (235, 232, 225)]):
            t = Image.new('RGBA', (512, 512), bg + (255,))
            if wn: t.alpha_composite(Image.open(f'weapons/{wn}.png'))
            t.alpha_composite(Image.open(f'art/final/bust_{cn}.png'))
            if an: t.alpha_composite(Image.open(f'armor/{an}.png'))
            for l in layers: t.alpha_composite(Image.open(f'damage/{l}.png'))
            ImageDraw.Draw(t).text((8, 8), label, fill=(255, 0, 0))
            sheet.paste(t.convert('RGB').resize((T, T), Image.LANCZOS), ((c * 2 + b) * T, r * T))
sheet.save('damage/damage_sheet.png')
