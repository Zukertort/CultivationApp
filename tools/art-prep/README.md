# art-prep

How the MVP image pass was made (rulings 213 and 214). The finished images
live in `assets/images/` (avatar), `assets/images/icons/` and
`apps/mobile/assets/` (app icon and splash); what each one is and how the app
draws it: `docs/assets-plan.md`.

- `docs/` — each art pack's notes, as delivered: `class-busts.md` (the nine
  full-body figures and their shared canvas), `armor-layers.md`,
  `weapons-glows.md` (weapons, aura, soul orb), `damage-overlays.md`,
  `companions-scale-wings.md`, `icons-appicon.md`.
- `art-prep-scripts/` — the Python scripts the packs were cut, aligned,
  placed and checked with (cutout, align, place, contact sheets; the aura,
  orb and damage overlays are generated in code from seeded noise). Each
  pack's notes say which scripts it used and with what arguments.
- `icons-svg/` — the 12 icons' vector sources. Re-export one with
  `rsvg-convert -w 128 -h 128 x.svg -o x.png` into `assets/images/icons/`.
- `incoming/` — the source zips, kept locally and out of git.

After adding, renaming or removing an image or icon, run
`node apps/mobile/scripts/make-art-manifest.mjs`, then check the layering in a
development build: dev panel, admin mode, "Avatar preview".
