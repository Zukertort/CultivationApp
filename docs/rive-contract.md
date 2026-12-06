# Rive contract (after the MVP)

**Post-MVP plan (ruling 213).** The MVP draws the avatar with stacked images
(`docs/assets-plan.md`, the image renderer in
`apps/mobile/src/features/avatar/image.tsx`). This contract is for the Rive
pass that may follow; it plugs into the same renderer interface.

The app draws the avatar through a renderer interface
(`apps/mobile/src/features/avatar/renderer.ts`, ruling 189). Today the
placeholder renderer draws it in code. The real art arrives as Rive files that a
Rive renderer plays with the same input; this document is what an artist (or a
tool) builds against. Nothing in a screen changes when the art swaps in.

## Runtime

- Package: `@rive-app/react-native` (Rive's official React Native runtime,
  built on Nitro Modules; it replaces the legacy `rive-react-native`). It needs
  `react-native-nitro-modules` 0.36.2 or later on React Native 0.87+; this app
  is on React Native 0.88 with Expo SDK 58, which runs only on the New
  Architecture, which Nitro requires. Checked Dec 5, 2026; install it with
  `pnpm exec expo install` when item 10 brings the first file, and confirm the
  development build compiles before replacing the placeholder.
- Every piece to draw and its layer name: `docs/assets-plan.md`.
- Files live in `assets/rive/` (CC BY-NC 4.0, like the rest of `assets/`) and
  are bundled with the app; nothing is downloaded at run time.

## Files and artboards

| File | Artboard | Shows |
|---|---|---|
| `avatar.riv` | `Avatar` | The cultivator: class look, pose, aura, halo, armor, weapon, scales or wings, rest and death states |
| `avatar.riv` | `Soul` | The soul in its color (ruling 211): one look per soul color, shown above the companion |
| `avatar.riv` | `Companion` | The companion by tier, with its food meter mood |

Each artboard has one state machine, `Main`. Artboard size: 512 × 512,
transparent background, the figure's feet at the bottom center (the soul
centered), so the app can lay them out together: the avatar on the left, the
soul above the companion on the right.

## State machine inputs (`Main`)

Numbers are indexes into the lists the rules define (`avatarIndex` in
`apps/mobile/src/features/avatar/model.ts`); a list's order never changes,
and new values are only appended.

### Avatar

| Input | Type | Values |
|---|---|---|
| `realm` | number | 0 Qi Condensation, 1 Foundation, 2 Core Formation, 3 Nascent Soul, 4 Spirit Realm, 5 Void God, 6 Golden God, 7 True God, 8 Sovereign, 9 Immortal |
| `class` | number | -1 none, 0 Bard, 1 Erudite, 2 Warrior, 3 Knight, 4 Dancer, 5 Acrobat, 6 Monk, 7 Sorcerer |
| `pose` | number | 0 Standing, 1 Heroic, 2 Warrior, 3 Knight, 4 King |
| `soulColor` | number | 0 Broken, 1 Black, 2 Violet, 3 White, 4 Green, 5 Blue, 6 Red, 7 Golden, 8 Translucent, 9 Rainbow (the aura; 0-2 as cracks or smoke) |
| `halo` | boolean | the halo is visible (30 days after a mastery) |
| `armorKind` | number | -1 none (ordinary clothes), 0 robe, 1 shop, 2 legendary |
| `armorRealm` | number | the armor's realm, as `realm` (robe colors and legendary looks differ by realm) |
| `weaponKind` | number | -1 none, 1 shop, 2 legendary |
| `weaponRealm` | number | as `realm` |
| `scales` | number | 0-9 golden dragon scales |
| `wings` | boolean | the golden wings have formed |
| `rest` | number | 0 none, 1 vacation (visiting the Nine Marvels), 2 closed-door (in the cave) |
| `dead` | boolean | ordinary clothes, no aura |
| `levelUp` | trigger | a level-up (about 0.9 s) |
| `breakthrough` | trigger | a realm breakthrough (about 1.6 s; the Spirit Realm one turns the avatar into a spirit) |
| `colorChange` | trigger | the aura changes; fire after setting `soulColor` (about 1.2 s) |

### Soul

| Input | Type | Values |
|---|---|---|
| `soulColor` | number | as the Avatar's `soulColor`: 0 Broken, 1 Black and 2 Violet are the damaged souls (cracked, dark, clouded), 3 White to 9 Rainbow the growing ones |
| `colorChange` | trigger | the soul turns to its new color; fire after setting `soulColor` (about 1.2 s, with the avatar's) |

### Companion

| Input | Type | Values |
|---|---|---|
| `tier` | number | 0 Turtle, 1 Panda, 2 Horse, 3 Tiger, 4 Lion |
| `food` | number | 0-100, the meter's fill |
| `asleep` | boolean | during any rest |
| `tierUp` | trigger | promoted (about 0.7 s) |
| `tierDown` | trigger | demoted |

## Events back to the app

When a triggered animation ends, the state machine reports a Rive event named
`done` (on the artboard that played it). The renderer calls `onEventDone`, and
the next queued animation plays. Without the event, the renderer times out
after the lengths above (`ANIMATION_MS`), so a file that forgets it still works.

## What the renderer does

The Rive renderer implements `AvatarRenderer` (`renderer.ts`): it maps the
`AvatarModel` to the inputs above on every render, fires the trigger for the
current `AvatarEvent` (`breakthrough`, `level_up` → `levelUp`, `tier_change` →
`tierUp` or `tierDown`, `color_change` → `colorChange` on both the Avatar and the Soul), and is installed with
`AvatarRendererContext` at the app's root. The placeholder stays as the
fallback while a file is missing or fails to load.
