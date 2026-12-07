# Class busts (full-body chibi), aligned

Nine 512 x 512 transparent PNGs for `assets/images/`: bust_none (the base) and the
eight classes. Every figure is placed on the same canvas: the body's center
line at x = 256, the feet 10 px above the bottom edge, the same scale, so armor
and weapon layers drawn over the base line up on every class (the onion-skin
panel in contact_sheet.png shows the bodies overlapping cleanly).

Made from bust_none_raw (880 x 1168) and the 4 x 2 grid of variants (1536 x 1024):
- cutout.py: removes the flat gray background, enclosed background pockets
  between dark hair strands, and the ground shadow; soft edge with the gray
  removed from the edge colors.
- split2.py: cuts the grid into its eight cells and runs the cutout.
- align.py: matches each figure's lower body (robe, hands, trousers, boots) to
  the base figure to find its scale and offset.
- place.py: puts all nine on the 512 canvas with one shared transform.
- verify.py: contact sheet with the center line and the onion-skin overlay.

Known small flaws: a little gray stays inside the dancer's sheer ribbon, and
hair edges are slightly rough when zoomed in; neither shows at phone size.
