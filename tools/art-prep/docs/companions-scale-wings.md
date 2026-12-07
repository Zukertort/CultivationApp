# Companions, dragon scale, wings

For `assets/images/`:
- companion_turtle/panda/horse/tiger/lion.png: 256 x 256, full color, feet on
  a shared ground line (8 px above the bottom), facing slightly right (they
  stand on the avatar's left; mirror them to use the other side). Relative
  size is baked in: turtle 70%, panda 86%, tiger 92%, horse and lion 100%.
- scale.png: 64 x 64, golden dragon scale (avatar slot / small badge).
- wings.png: 512 x 512, same canvas as bust_*.png, golden dragon wings behind
  the shoulders. Full color, not tinted.

For `assets/images/icons/`:
- dragon_scale.png: 128 x 128.

Draw order: aura, wings, weapon, class image, armor, damage overlays.
Companion: a separate sprite beside the avatar.

Sources: companions from Nano Banana, scale from ChatGPT, wings from a Claude
artifact (flatter, vector-like style; replace later if wanted).
Scripts: sprite_cut.py (color cutout + fit), companions.py, wings_place.py WIDTH TOP
(used 452 122).
