# Weapons and glows

For `assets/images/`:
- weapon_shop.png, weapon_legendary.png: 512 x 512, grayscale, same canvas as
  bust_*.png. Sheathed jian worn diagonally on the back: hilt over the
  figure's left shoulder, scabbard tip beside the right leg.
  Draw them BEHIND the body.
- aura.png: 512 x 512, white with alpha only. A qi glow oval with rising wisps,
  one file for every class. Draw it behind everything; tint by realm and pulse
  its opacity/scale for the idle animation.
- soul_orb.png: 256 x 256, white with alpha only, core plus two spiral wisps;
  tint in code, rotate slowly for the idle animation.

Draw order: aura, weapon, class image, armor, damage overlays.
Tint: multiply (gray layers) or color fill (white glows).

Scripts (art-prep-scripts/):
- weapon_cut.py: cutout of the generated swords (only edge-connected background,
  so the light steel inside the outline stays), converted to gray.
- weapon_place.py ANGLE LENGTH CX CY: rotates and places each sword; used 40 360 256 285.
- weapon_sheet.py: every weapon/armor pair over the nine classes.
- aura.py, soul_orb.py: the glows are generated in code (seeded noise), no AI image.
