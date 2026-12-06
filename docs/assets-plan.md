# Art and sound plan (MVP items 10 and 11)

What the app needs from the art and the sound, where each file goes and what it
is called. Everything here lives in the repository's `assets/` folder (CC BY-NC
4.0, separate from the MIT code). Ids in names are the rules' own ids
(`packages/rules/src/config.ts`), so a file name never has to be translated.

The order of work: the designer picks the style (a mood board and one finished
sample character); then the Avatar artboard, the Soul and the Companion; then
the item icons; then the sounds; the cinematics last.

## Sound: 11 files, `assets/sounds/`

The placeholders are already there under these exact names; a real sound
overwrites its placeholder and nothing else changes. Format: WAV, 16-bit,
44.1 kHz, mono; short (under 1 s for the small ones, up to 3 s for
breakthrough and legendary); peaks below -1 dBFS and similar loudness across
the set, since they play over each other's silence. Regenerate the
placeholders with `node apps/mobile/scripts/make-placeholder-sounds.mjs` (it
overwrites, so only before real files exist).

| File | Plays when |
|---|---|
| `tap.wav` | small actions: working on a task, petting, declaring a tribulation, buying, repairing, selling, drinking a potion, wearing a wearable |
| `complete.wav` | a task completed, a training or a soul task logged |
| `reward.wav` | a tribulation claimed or completed |
| `loss.wav` | a repent |
| `warning.wav` | a realm's set locked |
| `spin.wav` | a roulette spin |
| `legendary.wav` | a legendary item obtained (plays instead of the event's own sound) |
| `level_up.wav` | the avatar's level-up animation |
| `breakthrough.wav` | the avatar's breakthrough animation |
| `tier_change.wav` | the companion promoted or demoted |
| `color_change.wav` | the soul changes color |

Not in the MVP: music and ambience (a home theme, the cave, the Nine Marvels).
Names reserved for later: `music_home.wav`, `ambience_cave.wav`,
`ambience_marvels.wav`.

## Animated art: one Rive file, `assets/rive/avatar.riv`

Three artboards (Avatar, Soul, Companion), each with a `Main` state machine,
512 × 512, transparent. The inputs, numbers and the `done` event are fixed in
`docs/rive-contract.md`; what follows is what has to be drawn. Inside the file,
name each layer as below so it can be checked against this list.

### Avatar artboard: 90 drawn pieces, 5 poses, 3 animations

| Piece | Count | Layer names |
|---|---|---|
| Base body (its shape never changes) | 1 | `body` |
| Class look (hair, face, style), plus the classless look | 9 | `class_none`, `class_bard`, `class_erudite`, `class_warrior`, `class_knight`, `class_dancer`, `class_acrobat`, `class_monk`, `class_sorcerer` |
| Pose (animated, the same pieces moved) | 5 | `pose_standing`, `pose_heroic`, `pose_warrior`, `pose_knight`, `pose_king` |
| Ordinary clothes (no armor, and death) | 1 | `armor_none` |
| Robe, one per realm, in its realm's color (White, Yellow, Blue, Green, then Indigo, Gold, Crimson, Violet, Silver; ruling 206) | 9 | `armor_robe_<realm>` |
| Shop armor, one per realm | 9 | `armor_shop_<realm>` |
| Legendary armor, two per realm | 18 | `armor_legendary_<realm>_1`, `_2` |
| Shop weapon, one per realm | 9 | `weapon_shop_<realm>` |
| Legendary weapon, two per realm | 18 | `weapon_legendary_<realm>_1`, `_2` |
| Aura, one per soul color (Broken, Black and Violet as cracks or smoke) | 10 | `aura_<color>` |
| Halo | 1 | `halo` |
| Golden dragon scale (placed 1 to 9 times) | 1 | `scale` |
| Golden wings | 1 | `wings` |
| Spirit form (Spirit Realm and above: the avatar as a spirit in its class look) | 1 | `spirit` |
| Closed-door cave and the Nine Marvels (one scene for the MVP; nine later) | 2 | `rest_cave`, `rest_marvels` |
| Animations: level-up, breakthrough (the Spirit Realm one turns the avatar into a spirit), color change | 3 | `levelUp`, `breakthrough`, `colorChange` |

`<realm>` is one of the nine gear realms: `foundation_establishment`,
`core_formation`, `nascent_soul`, `spirit_realm`, `void_god`, `golden_god`,
`true_god`, `sovereign`, `immortal`. `_1` and `_2` follow the order of that
realm's names in `LEGENDARY_NAMES` (`packages/rules/src/gear.ts`; the names are
cosmetic defaults, so the art is named by position, not by name). `<color>` is
one of `broken`, `black`, `violet`, `white`, `green`, `blue`, `red`, `golden`,
`translucent`, `rainbow`.

The lean option, if the count is too high for a first pass: one robe drawing
tinted per realm (9 become 1), and one aura glow tinted per growing color plus
the three damaged effects (10 become 4). That brings the Avatar to 76 drawn pieces.

### Soul artboard: 10 looks

`soul_<color>` for the ten colors above, plus the `colorChange` animation.
Shown above the companion on Home (ruling 211). The lean option: one orb tinted
for the growing colors plus the three damaged looks (10 become 4).

### Companion artboard: 5 animals

`companion_turtle`, `companion_panda`, `companion_horse`, `companion_tiger`,
`companion_lion`, each with idle, hungry (a low meter), asleep (any rest) and
the `tierUp` and `tierDown` animations.

## Static icons: 75 PNG files, `assets/sprites/icons/`

128 × 128 PNG, transparent, for lists (the Store, the stash, notifications) and
the three floating buttons. The gear icons can be crops of the Avatar's gear
pieces.

| Icon | Count | File names |
|---|---|---|
| Floating buttons (replace the emojis, ruling 210) | 3 | `nav_trials.png`, `nav_body.png`, `nav_soul.png` |
| Currencies | 2 | `qi.png`, `gold.png` |
| Items | 7 | `potion_gain.png`, `potion_legendary.png`, `golden_ticket.png`, `dragon_scale.png`, `wearable_soul.png`, `wearable_pet_keep.png`, `wearable_pet_halo.png` |
| Armor | 36 | `armor_robe_<realm>.png`, `armor_shop_<realm>.png`, `armor_legendary_<realm>_1.png`, `_2.png` |
| Weapons | 27 | `weapon_shop_<realm>.png`, `weapon_legendary_<realm>_1.png`, `_2.png` |

## App icon and splash: 6 files, `apps/mobile/assets/`

These stay inside the app folder (Expo's config points at them) and replace the
current placeholders under the same names: `icon.png` (1024 × 1024),
`android-icon-foreground.png`, `android-icon-background.png`,
`android-icon-monochrome.png` (Android adaptive icon, 1024 × 1024 each),
`splash-icon.png`, `favicon.png` (48 × 48, the web build).

## Cinematics: 11, `assets/rive/cinematics.riv` (last)

One artboard each: `breakthrough_attempt`, `breakthrough_<realm>` for the nine
realms Foundation to Immortal, and `wings` (the golden wings forming). They
play full screen over Home and end with the same `done` event.

## Totals

| Kind | Full | Lean |
|---|---|---|
| Sounds | 11 | 11 |
| Avatar drawn pieces | 90 | 76 |
| Soul looks | 10 | 4 |
| Companions | 5 | 5 |
| Icons | 75 | 75 |
| App icon and splash | 6 | 6 |
| Cinematics | 11 | 11 |
