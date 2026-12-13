# Pose medals and the mastered seal (ruling 248)

Drawn in code, not delivered art. `icons-scripts/medals.py` writes the SVG
sources into `icons-svg/` in the icons' style (dark #3a2508 outline, the same
gold gradient, one white highlight):

- pose_1 Standing: plain bronze, red ribbon
- pose_2 Heroic: bronze with a bronze laurel, green ribbon
- pose_3 Warrior: silver with crossed swords, blue ribbon
- pose_4 Knight: gold with a crimson shield, red ribbon
- pose_5 King: jade in a gold rim with a gold crown, purple ribbon
- skill_mastered: a gold rosette seal with a jade check

Export (128 px PNGs into assets/images/icons/, with @resvg/resvg-js), then
refresh the app's manifest:

```sh
python tools/art-prep/icons-scripts/medals.py tools/art-prep/icons-svg
pnpm --filter @cultivation/art-prep export-icons
node apps/mobile/scripts/make-art-manifest.mjs
```

pose-medals-sheet.png is the contact sheet (128, 44 and 22 px).
