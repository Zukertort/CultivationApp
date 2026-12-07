# Armor layers (grayscale, tinted in code)

Three 512 x 512 transparent PNGs for `assets/images/`: armor_robe, armor_shop,
armor_legendary. Same canvas and transform as the bust_*.png class images
(center line x = 256, feet 10 px above the bottom), so each layer drops
straight on top of any class with no offset.

- Grayscale (R = G = B), meant for a multiply tint per realm or rarity.
- The layer holds only what the edit changed: from the collar down, including
  pauldrons and the robe skirt. Face, hair and hands stay with the class layer.
  armor_legendary also covers trousers and boots (the edit gave it greaves).
- Draw order: class image, then armor, then weapon/aura.

How they were made (art-prep-scripts/):
- armor_align.py: the edits are the base image resized by 1.017 (head match
  score 0.99), so they map 1:1 onto the base.
- armor_diff.py: cutout of each edit and a LAB difference against the base.
- armor_layer.py: changed pixels below the collar, closed and hole-filled,
  connected collar and pauldron tips kept, skin left out, cutout pockets inside
  the armor restored, converted to gray, placed with the base's 512 transform.
- armor_sheet.py: contact sheet, every armor over every class (tinted white,
  blue, gold for the check).

Known: the base outfit's wide sleeves show as a dark under-sleeve below the
shop and legendary bracers (reads as the robe under the armor); classes with
long front hair (sorcerer, bard) have it hidden behind the armor.
