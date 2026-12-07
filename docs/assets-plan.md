# MVP image pass: art and sound (MVP items 10 and 11, rulings 213 and 214)

What the app needs from the art and the sound for the MVP, where each file
goes and what it is called. Everything lives in the repository's `assets/`
folder (CC BY-NC 4.0, separate from the MIT code), except the app icon.

The MVP uses plain images, not Rive (ruling 213). The avatar is a portrait
card holding one full-body chibi figure per class (the `bust_*` files keep
their names), in one pose, with layers stacked behind and over it and every
color applied by the app (ruling 214).

**Status (Dec 7, 2026): every image is in** (26 avatar images, 12 icons, the
app icon and splash). How they were made, and the scripts and SVG sources:
`tools/art-prep/` (its `docs/` keep each pack's notes). The sounds are still
the placeholder tones. Animations (level-up, breakthrough, tier and color changes) and
the one breakthrough cinematic are drawn in code. Rive stays the post-MVP
plan (`docs/rive-contract.md`).

**Totals: 26 avatar images, 12 icons, 6 app icon files, 11 sounds.**

## How the images fit together

- **One canvas for the avatar's layers.** The class figures, armor, weapons,
  aura, damage overlays and wings are 512 × 512 transparent PNGs on the same
  canvas: the body's center line at x = 256, the feet 10 px above the bottom.
  Every layer drops on with no offset.
- **Draw order, back to front:** aura, wings, weapon (worn on the back, behind
  the body), class figure, armor, damage overlays. The companion is a
  separate sprite beside the avatar.
- **Tinted layers.** The armor and weapons are grayscale: the app multiplies
  the realm's color over them (White, Yellow, Blue, Green, Indigo, Gold,
  Crimson, Violet, Silver from Foundation to Immortal), so the shading stays.
  The aura and the soul orb are white with alpha, filled with the soul color.
- **Full color**: the class figures, the damage overlays (colors baked in),
  the companions, the scale, the wings and the icons.
- **Idle animations in code**: the aura pulses slowly (opacity and scale), the
  orb turns slowly, the damage smoke drifts slowly up.
- **Weakening souls**: Violet shows `damage_violet`, Black `damage_black`,
  Broken `damage_black` and `damage_broken`; the aura is hidden meanwhile. For
  Black and Broken a faint light glow sits behind the figure and the orb, so
  the black reads on the dark card.
- **Missing art falls back to code**, piece by piece. The app switches to
  images once the first class figure exists.
- **After adding, renaming or removing images or icons**, run
  `node apps/mobile/scripts/make-art-manifest.mjs`: it registers the files
  (the avatar's and the icons' manifests) and lists unknown names and what is
  still missing.
- **Checking the layering**: in a development build, the dev panel's admin
  mode has an "Avatar preview" that steps through every class, pose, armor,
  weapon and realm tint, companion, soul color, the scales and wings.

## Avatar, soul and companion: 26 images, `assets/images/`

| Image | Count | Size | File names |
|---|---|---|---|
| Class figure (full-body chibi), one pose, its base clothes (shown with no armor and when dead) | 9 | 512 | `bust_none.png` (no class yet), `bust_bard.png`, `bust_erudite.png`, `bust_warrior.png`, `bust_knight.png`, `bust_dancer.png`, `bust_acrobat.png`, `bust_monk.png`, `bust_sorcerer.png` |
| Armor over the figure (collar down), grayscale, tinted by realm | 3 | 512 | `armor_robe.png`, `armor_shop.png`, `armor_legendary.png` |
| Weapon, a sheathed jian worn on the back, grayscale, tinted by realm | 2 | 512 | `weapon_shop.png`, `weapon_legendary.png` |
| Aura glow behind everything, white with alpha, filled with the soul color | 1 | 512 | `aura.png` |
| Soul orb (the soul box on Home), white with alpha, filled with the soul color | 1 | 256 | `soul_orb.png` |
| Damage overlays for the three weakening souls, in front of the figure, colors baked in | 3 | 512 | `damage_broken.png` (cracks), `damage_black.png` (black smoke), `damage_violet.png` (violet smoke) |
| Companion, one sprite per tier, shared ground line, facing right (mirrored in the box right of the avatar), relative size baked in; hungry and asleep are drawn in code | 5 | 256 | `companion_turtle.png`, `companion_panda.png`, `companion_horse.png`, `companion_tiger.png`, `companion_lion.png` |
| Golden dragon scale (shown 1 to 9 times) | 1 | 64 | `scale.png` |
| Golden wings, behind the figure, full color | 1 | 512 | `wings.png` |

Drawn in code, no image needed: the pose (an emblem, I to V, Standing to
King), the halo, rest (the cave and the Nine Marvels as labels, the companion
dimmed with "zzz"), death, hunger, and the breakthrough cinematic.

## Icons: 12 images, `assets/images/icons/`

128 × 128 PNG, transparent, flat with a dark outline. SVG sources in
`tools/art-prep/icons-svg/` (re-export with
`rsvg-convert -w 128 -h 128 x.svg -o x.png`). `<Icon>` (`apps/mobile/src/lib/icons.tsx`)
draws them.

| Icon | File names |
|---|---|
| The floating buttons (the emojis stay as the fallback, ruling 210) | `nav_trials.png`, `nav_body.png`, `nav_soul.png` |
| Currencies | `qi.png`, `gold.png` |
| Items | `potion_gain.png`, `potion_legendary.png`, `golden_ticket.png`, `dragon_scale.png`, `wearable_soul.png`, `wearable_pet_keep.png`, `wearable_pet_halo.png` |

Where they show: the floating buttons; Qi and gold on the Realm tab and gold
in the Store; the potions in the Store; the wearables in the Stash; the golden
tickets on Body. `dragon_scale.png` is registered but not yet shown (the
avatar's scale slots use `scale.png`).

## App icon and splash: 6 files, `apps/mobile/assets/`

These stay in the app folder (Expo's config points at them), under Expo's
template names: `icon.png` (1024 × 1024),
`android-icon-foreground.png`, `android-icon-background.png` and
`android-icon-monochrome.png` (the Android adaptive icon, 1024 × 1024 each),
`splash-icon.png` (on a #10122A background, through expo-splash-screen), and
`favicon.png` (48 × 48, the web build). The adaptive icon's background color
is #10122A too.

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

1. ~~The style: a mood board and one finished figure with the robe over it.~~
2. ~~The nine figures, the three armors, the two weapons, the aura and the orb.~~
3. ~~The damage overlays, the five companions, the scale and the wings.~~
4. ~~The icons and the app icon.~~
5. The sounds.
