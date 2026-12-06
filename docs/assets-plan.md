# MVP image pass: art and sound (MVP items 10 and 11, ruling 213)

What the app needs from the art and the sound for the MVP, where each file
goes and what it is called. Everything lives in the repository's `assets/`
folder (CC BY-NC 4.0, separate from the MIT code), except the app icon.

The MVP uses plain images, not Rive (ruling 213). The avatar is a portrait
card: a bust in one pose, with layers stacked over it and every color applied
by the app. Animations (level-up, breakthrough, tier and color changes) and
the one breakthrough cinematic are drawn in code. Rive stays the post-MVP
plan (`docs/rive-contract.md`).

**Totals: 26 avatar images, 12 icons, 6 app icon files, 11 sounds.**

## How the images fit together

- **One canvas for the avatar's layers.** The bust, armor, weapons, aura and
  wings are 512 × 512 transparent PNGs drawn on the same canvas, so they line
  up when stacked: the bust's shoulders at the bottom, centered, the head in
  the upper middle.
- **Tinted layers are drawn light and neutral.** The armor, the weapons, the
  aura glow and the soul orb are drawn once in grayscale, near white where the
  color should be strongest. The app colors them: the armor and weapons by
  realm (White, Yellow, Blue, Green, Indigo, Gold, Crimson, Violet, Silver from
  Foundation to Immortal), the aura and orb by soul color. Shading stays,
  since the color multiplies over the gray.
- **Everything else is drawn in full color**: the busts, the damage overlays,
  the companions, the scale, the wings and the icons.
- **Missing art falls back to code**, piece by piece, so files can arrive a
  few at a time. The app switches to images once the first bust exists.
- **After adding, renaming or removing images**, run
  `node apps/mobile/scripts/make-art-manifest.mjs`: it registers the files
  and lists unknown names and what is still missing.

## Avatar, soul and companion: 26 images, `assets/images/`

| Image | Count | Size | File names |
|---|---|---|---|
| Class bust, one pose, its base clothes (shown with no armor and when dead) | 9 | 512 | `bust_none.png` (no class yet), `bust_bard.png`, `bust_erudite.png`, `bust_warrior.png`, `bust_knight.png`, `bust_dancer.png`, `bust_acrobat.png`, `bust_monk.png`, `bust_sorcerer.png` |
| Armor over the bust, grayscale, tinted by realm | 3 | 512 | `armor_robe.png`, `armor_shop.png`, `armor_legendary.png` |
| Weapon, grayscale, tinted by realm | 2 | 512 | `weapon_shop.png`, `weapon_legendary.png` |
| Aura glow behind the bust, grayscale, tinted by soul color | 1 | 512 | `aura.png` |
| Soul orb (the soul box on Home), grayscale, tinted by soul color | 1 | 256 | `soul_orb.png` |
| Damage overlays for the three damaged souls, over the aura and the orb | 3 | 512 | `damage_broken.png` (cracks), `damage_black.png` (darkness), `damage_violet.png` (smoke) |
| Companion, one image per tier (hungry and asleep are drawn in code) | 5 | 256 | `companion_turtle.png`, `companion_panda.png`, `companion_horse.png`, `companion_tiger.png`, `companion_lion.png` |
| Golden dragon scale (shown 1 to 9 times) | 1 | 64 | `scale.png` |
| Golden wings, behind the bust | 1 | 512 | `wings.png` |

Drawn in code, no image needed: the pose (an emblem, I to V, Standing to
King), the halo, rest (the cave and the Nine Marvels as labels, the companion
dimmed with "zzz"), death, hunger, and the breakthrough cinematic.

## Icons: 12 images, `assets/images/icons/`

128 × 128 PNG, transparent, full color.

| Icon | File names |
|---|---|
| The floating buttons (replace the emojis, ruling 210) | `nav_trials.png`, `nav_body.png`, `nav_soul.png` |
| Currencies | `qi.png`, `gold.png` |
| Items | `potion_gain.png`, `potion_legendary.png`, `golden_ticket.png`, `dragon_scale.png`, `wearable_soul.png`, `wearable_pet_keep.png`, `wearable_pet_halo.png` |

Gear in lists uses its tinted avatar layer, so it needs no icons of its own.

## App icon and splash: 6 files, `apps/mobile/assets/`

These stay in the app folder (Expo's config points at them) and replace the
current placeholders under the same names: `icon.png` (1024 × 1024),
`android-icon-foreground.png`, `android-icon-background.png` and
`android-icon-monochrome.png` (the Android adaptive icon, 1024 × 1024 each),
`splash-icon.png`, and `favicon.png` (48 × 48, the web build).

## Sound: 11 files, `assets/sounds/`

The placeholders are already there under these names; a real sound overwrites
its placeholder and nothing else changes. Format: WAV, 16-bit, 44.1 kHz, mono;
short (under 1 s for the small ones, up to 3 s for breakthrough and
legendary); peaks below -1 dBFS, with similar loudness across the set.

| File | Plays when |
|---|---|
| `tap.wav` | small actions: working on a task, petting, declaring a tribulation, buying, repairing, selling, drinking a potion, wearing a wearable |
| `complete.wav` | a task completed, a training or a soul task logged |
| `reward.wav` | a tribulation claimed or completed |
| `loss.wav` | a repent |
| `warning.wav` | a realm's set locked |
| `spin.wav` | a roulette spin |
| `legendary.wav` | a legendary item obtained (instead of the event's own sound) |
| `level_up.wav` | the avatar's level-up |
| `breakthrough.wav` | the breakthrough cinematic |
| `tier_change.wav` | the companion promoted or demoted |
| `color_change.wav` | the soul changes color |

Not in the MVP: music and ambience. Names reserved for later:
`music_home.wav`, `ambience_cave.wav`, `ambience_marvels.wav`.

## Order of work

1. The style: a mood board and one finished bust with the robe over it.
2. The nine busts, the three armors, the two weapons, the aura and the orb.
3. The damage overlays, the five companions, the scale and the wings.
4. The icons and the app icon.
5. The sounds.
