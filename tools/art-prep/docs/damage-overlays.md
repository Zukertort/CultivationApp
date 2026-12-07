# Damage overlays (weakening soul colors)

For `assets/images/`, 512 x 512, same canvas as bust_*.png, drawn IN FRONT of
the avatar (last layer), colors baked in:
- damage_violet.png: thin violet smoke rising around the figure. Soul Violet
  (a demon above 70% HP).
- damage_black.png: heavier black smoke up to the chest. Soul Black (above 80%).
- damage_broken.png: dark cracks with a violet glow over the body. Soul Broken
  (above 90%, or no demon defined): draw damage_black AND damage_broken.
While a weakening color is active, the aura is not shown (design: Violet, Black
and Broken replace the aura as cracks or smoke).

Made in code (art-prep-scripts/damage.py, seeded noise): the smoke follows the
outline every class shares, and the cracks stay inside the body area every
class shares, so one file fits all nine.
Idle animation: drift the smoke upward slowly (translateY loop plus opacity).
