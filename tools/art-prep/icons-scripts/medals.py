"""Writes the five pose medals and the mastered seal (ruling 248) as SVGs in the icons' style."""
import math
import sys
from pathlib import Path

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")

HEAD = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
<defs>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset="0.55" stop-color="#f2b92f"/><stop offset="1" stop-color="#c98612"/></linearGradient>
<linearGradient id="bronze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3c493"/><stop offset="0.55" stop-color="#c47a3c"/><stop offset="1" stop-color="#8a4b1c"/></linearGradient>
<linearGradient id="silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#c9d1dc"/><stop offset="1" stop-color="#8892a2"/></linearGradient>
<linearGradient id="jade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8f0c6"/><stop offset="1" stop-color="#2e9e6a"/></linearGradient>
<linearGradient id="crimson" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0605a"/><stop offset="1" stop-color="#9a2a26"/></linearGradient>
</defs>
<g stroke="#3a2508" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
"""
TAIL = "</g></svg>\n"
CY = 80


def ribbon(color):
    return (
        f'<path d="M36 4 h22 l14 40 h-22 z" fill="{color}"/>\n'
        f'<path d="M92 4 h-22 l-14 40 h22 z" fill="{color}"/>\n'
    )


def disc(fill, r=38):
    return (
        f'<circle cx="64" cy="{CY}" r="{r}" fill="url(#{fill})"/>\n'
        f'<circle cx="64" cy="{CY}" r="{r - 9}" fill="none" stroke-width="3"/>\n'
    )


def highlight(r=38):
    """The one highlight, an arc at the upper left, as on gold.svg."""
    rr = r - 5
    a0, a1 = math.radians(200), math.radians(245)
    x0, y0 = 64 + rr * math.cos(a0), CY + rr * math.sin(a0)
    x1, y1 = 64 + rr * math.cos(a1), CY + rr * math.sin(a1)
    return f'<path d="M{x0:.1f} {y0:.1f} A{rr} {rr} 0 0 1 {x1:.1f} {y1:.1f}" fill="none" stroke="#fff" stroke-width="5" stroke-opacity="0.7"/>\n'


def laurel(R=40, fill="url(#bronze)"):
    out = []
    for side in (-1, 1):
        for i in range(6):
            th = 25 + i * 23
            phi = 90 + th if side < 0 else 90 - th
            x = 64 + R * math.cos(math.radians(phi))
            y = CY + R * math.sin(math.radians(phi))
            rot = phi + (-25 if side < 0 else 25)
            out.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="5" ry="10" transform="rotate({rot:.0f} {x:.1f} {y:.1f})" fill="{fill}" stroke-width="3"/>')
    return "\n".join(out) + "\n"


def sword(x0, y0, x1, y1):
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    px, py = -uy, ux
    gx, gy = x0 + ux * 12, y0 + uy * 12
    a = (gx + px * 10, gy + py * 10)
    b = (gx - px * 10, gy - py * 10)
    return (
        f'<line x1="{x0}" y1="{y0}" x2="{x1}" y2="{y1}" stroke-width="11"/>\n'
        f'<line x1="{gx:.1f}" y1="{gy:.1f}" x2="{x1 - ux * 3:.1f}" y2="{y1 - uy * 3:.1f}" stroke="url(#silver)" stroke-width="5"/>\n'
        f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke-width="10"/>\n'
        f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="url(#gold)" stroke-width="4"/>\n'
        f'<circle cx="{x0}" cy="{y0}" r="5" fill="url(#gold)" stroke-width="3"/>\n'
    )


STAR = '<path d="M64 68 l4 9 l10 1 l-7.5 7 l2 10 l-8.5-5 l-8.5 5 l2-10 l-7.5-7 l10-1 z" fill="#8a4b1c" stroke-width="3"/>\n'
SHIELD = (
    '<path d="M64 58 L86 65 L84 88 Q78 102 64 108 Q50 102 44 88 L42 65 Z" fill="url(#crimson)" stroke-width="4"/>\n'
    '<path d="M64 66 V100 M50 80 H78" stroke="url(#gold)" stroke-width="5"/>\n'
)
CROWN = (
    '<path d="M44 96 L42 68 L53 80 L64 60 L75 80 L86 68 L84 96 Z" fill="url(#gold)" stroke-width="4"/>\n'
    '<circle cx="64" cy="60" r="3.5" fill="#fff6c8" stroke-width="2"/>\n'
    '<circle cx="42" cy="68" r="3" fill="#fff6c8" stroke-width="2"/>\n'
    '<circle cx="86" cy="68" r="3" fill="#fff6c8" stroke-width="2"/>\n'
    '<circle cx="64" cy="88" r="4" fill="url(#jade)" stroke-width="2.5"/>\n'
)


def seal():
    pts = []
    for i in range(32):
        r = 56 if i % 2 == 0 else 48
        a = math.pi * 2 * i / 32
        pts.append(f"{64 + r * math.cos(a):.1f},{64 + r * math.sin(a):.1f}")
    return (
        f'<polygon points="{" ".join(pts)}" fill="url(#gold)"/>\n'
        '<circle cx="64" cy="64" r="34" fill="url(#jade)" stroke-width="4"/>\n'
        '<path d="M47 65 L59 77 L82 51" fill="none" stroke-width="13"/>\n'
        '<path d="M47 65 L59 77 L82 51" fill="none" stroke="#fff6c8" stroke-width="6"/>\n'
        '<path d="M24 46 A44 44 0 0 1 42 24" fill="none" stroke="#fff" stroke-width="5" stroke-opacity="0.7"/>\n'
    )


FILES = {
    # Standing: plain bronze.
    "pose_1": ribbon("#8b2c2c") + disc("bronze") + '<circle cx="64" cy="80" r="10" fill="#8a4b1c" stroke-width="3"/>\n' + highlight(),
    # Heroic: bronze with a laurel.
    "pose_2": ribbon("#2f6b3a") + laurel() + disc("bronze", 30) + STAR + highlight(30),
    # Warrior: silver with crossed swords.
    "pose_3": ribbon("#2c4f8b") + disc("silver") + sword(46, 100, 84, 60) + sword(82, 100, 44, 60) + highlight(),
    # Knight: gold with a shield.
    "pose_4": ribbon("#8b2c2c") + disc("gold") + SHIELD + highlight(),
    # King: jade and gold with a crown.
    "pose_5": ribbon("#5b2c8b") + '<circle cx="64" cy="80" r="38" fill="url(#gold)"/>\n<circle cx="64" cy="80" r="29" fill="url(#jade)" stroke-width="3"/>\n' + CROWN + highlight(),
    "skill_mastered": seal(),
}

for name, body in FILES.items():
    (OUT / f"{name}.svg").write_text(HEAD + body + TAIL, encoding="utf-8", newline="\n")
print(", ".join(FILES))
