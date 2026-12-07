# Icons and app icon

icons/ -> `assets/images/icons/` (12 files, 128 x 128, transparent):
nav_trials, nav_body, nav_soul, qi, gold, potion_gain, potion_legendary,
golden_ticket, dragon_scale, wearable_soul, wearable_pet_keep, wearable_pet_halo.
Flat style with a dark outline and the same gold as the scale, readable at 32 px.
This dragon_scale.png replaces the painted one from companions-scale-wings
(that painted version stays as the 64 px avatar-slot scale.png).
icons-svg/ holds the vector sources: keep them in the art tooling folder, not
in assets; re-export with `rsvg-convert -w 128 -h 128 x.svg -o x.png`.

app-icon/ -> `apps/mobile/assets/` (names of the Expo SDK 54 template; check
them against app.json and rename there if the project uses others):
- icon.png 1024: full bleed, head and shoulders over a gold qi glow.
- android-icon-foreground.png 1024: transparent, head inside the adaptive-icon
  safe zone; android-icon-background.png 1024: night blue with the gold glow.
- android-icon-monochrome.png 1024: white silhouette for Android themed icons.
- splash-icon.png 1024: transparent, figure in a soft gold glow; use a dark
  splash background color such as #10122A.
- favicon.png 48 (web build).
