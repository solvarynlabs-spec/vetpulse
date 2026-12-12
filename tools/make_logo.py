"""VetPulse logo: a cow's head whose brow line is a heartbeat trace that curls into the horns.

One geometry (100 x 100 units) -> assets/logo.svg + every app icon PNG (Pillow only, 4x supersampled).
  python tools/make_logo.py
"""
from __future__ import annotations

import os
import re

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")

EMERALD_1, EMERALD_2 = (16, 185, 129), (4, 120, 87)   # #10B981 -> #047857 (brand)
WHITE = (255, 255, 255)
MUZZLE = (167, 243, 208)                              # #A7F3D0
DARK = (6, 95, 70)                                    # #065F46

# --- geometry (SVG path syntax subset: M L C Z, absolute) ---
HORNS = ["M34 43 C27 42 21 37 19 27", "M66 43 C73 42 79 37 81 27"]
HORN_W = 6.5
PULSE = "M35 51 L41 51 L44 55 L48 43 L52 58 L55 51 L65 51"  # heartbeat across the forehead
PULSE_W = 4.2
PULSE_C = (5, 150, 105)                               # #059669
HEAD = "M31 43 C38 37 62 37 69 43 C71 58 68 68 66 74 C64 84 58 91 50 91 C42 91 36 84 34 74 C32 68 29 58 31 43 Z"
EAR_L = "M33 49 C25 46 16 48 11 53 C16 58 25 58 33 56 Z"
EAR_R = "M67 49 C75 46 84 48 89 53 C84 58 75 58 67 56 Z"
MUZZLE_E = (50, 80, 13, 8.8)          # cx, cy, rx, ry
EYES = [(41, 64, 3), (59, 64, 3)]
NOSTRILS = [(44.8, 81, 2.3), (55.2, 81, 2.3)]


def parse(d: str) -> list[list[tuple[float, float]]]:
    """Path -> list of polylines (cubic curves sampled)."""
    t = re.findall(r"[MLCZ]|-?\d*\.?\d+", d)
    i, cur, subs, pts = 0, (0.0, 0.0), [], []
    while i < len(t):
        c = t[i]
        if c == "M":
            if pts:
                subs.append(pts)
            cur = (float(t[i + 1]), float(t[i + 2])); pts = [cur]; i += 3
        elif c == "L":
            cur = (float(t[i + 1]), float(t[i + 2])); pts.append(cur); i += 3
        elif c == "C":
            p1, p2, p3 = [(float(t[i + k]), float(t[i + k + 1])) for k in (1, 3, 5)]
            p0 = cur
            for s in range(1, 25):
                u = s / 24
                pts.append(tuple((1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u ** 2 * cc + u ** 3 * e for a, b, cc, e in zip(p0, p1, p2, p3)))
            cur = p3; i += 7
        elif c == "Z":
            i += 1
        else:
            raise ValueError(c)
    if pts:
        subs.append(pts)
    return subs


def draw_mark(img: Image.Image, box: tuple[float, float, float], mono: bool = False) -> None:
    """Draw the mark into img; box = (x, y, size) in pixels for the 100-unit square."""
    x0, y0, s = box
    k = s / 100
    P = lambda p: (x0 + p[0] * k, y0 + p[1] * k)  # noqa: E731
    d = ImageDraw.Draw(img)
    fill = WHITE + (255,)
    for path in (HEAD, EAR_L, EAR_R):
        for poly in parse(path):
            d.polygon([P(p) for p in poly], fill=fill)
    def stroke(path: str, width: float, color: tuple) -> None:
        w = width * k
        for poly in parse(path):
            pts = [P(p) for p in poly]
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):  # round brush stamped along the path: no seams, round caps and joins
                steps = max(1, int(((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5 / (w / 6)))
                for j in range(steps + 1):
                    qx, qy = ax + (bx - ax) * j / steps, ay + (by - ay) * j / steps
                    d.ellipse([qx - w / 2, qy - w / 2, qx + w / 2, qy + w / 2], fill=color)

    for h in HORNS:
        stroke(h, HORN_W, fill)
    cx, cy, rx, ry = MUZZLE_E
    hole = (0, 0, 0, 0)
    if mono:  # monochrome icon: muzzle stays white; heartbeat, eyes and nostrils are cut out
        stroke(PULSE, PULSE_W, hole)
        for ex, ey, r in EYES + NOSTRILS:
            d.ellipse([*P((ex - r, ey - r)), *P((ex + r, ey + r))], fill=hole)
        return
    stroke(PULSE, PULSE_W, PULSE_C + (255,))
    d.ellipse([*P((cx - rx, cy - ry)), *P((cx + rx, cy + ry))], fill=MUZZLE + (255,))
    for ex, ey, r in EYES + NOSTRILS:
        d.ellipse([*P((ex - r, ey - r)), *P((ex + r, ey + r))], fill=DARK + (255,))


def gradient(n: int) -> Image.Image:
    g = Image.new("RGBA", (n, n))
    px = g.load()
    for y in range(n):
        for x in range(n):
            u = (x + y) / (2 * (n - 1))
            px[x, y] = tuple(round(a + (b - a) * u) for a, b in zip(EMERALD_1, EMERALD_2)) + (255,)
    return g


def render(size: int, *, tile: str | None, mark: float, mono: bool = False, ss: int = 4) -> Image.Image:
    """tile: None (transparent), 'square' (full bleed) or 'round' (rounded tile). mark: mark size as a fraction of the image."""
    n = size * ss
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    if tile:
        g = gradient(n // 8).resize((n, n), Image.BILINEAR)
        mask = Image.new("L", (n, n), 0)
        if tile == "square":
            mask.paste(255, (0, 0, n, n))
        else:
            ImageDraw.Draw(mask).rounded_rectangle([0, 0, n - 1, n - 1], radius=round(n * 0.28), fill=255)
        img.paste(g, (0, 0), mask)
    s = n * mark
    if mark > 0:
        draw_mark(img, ((n - s) / 2, (n - s) / 2 + n * 0.01, s), mono)
    return img.resize((size, size), Image.LANCZOS)


def svg(tile: bool = True) -> str:
    cx, cy, rx, ry = MUZZLE_E
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#065F46"/>' for x, y, r in EYES + NOSTRILS)
    bg = ('<defs><linearGradient id="vp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10B981"/><stop offset="1" stop-color="#047857"/></linearGradient></defs>'
          '<rect width="100" height="100" rx="28" fill="url(#vp)"/>') if tile else ""
    inner = (f'<g transform="translate(14 14) scale(0.72)"><path d="{HEAD}" fill="#fff"/><path d="{EAR_L}" fill="#fff"/><path d="{EAR_R}" fill="#fff"/>' +
             "".join(f'<path d="{h}" fill="none" stroke="#fff" stroke-width="{HORN_W}" stroke-linecap="round"/>' for h in HORNS) +
             f'<path d="{PULSE}" fill="none" stroke="#059669" stroke-width="{PULSE_W}" stroke-linecap="round" stroke-linejoin="round"/>'
             f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#A7F3D0"/>{dots}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{bg}{inner}</svg>'


def main() -> None:
    render(1024, tile="square", mark=0.72).convert("RGB").save(os.path.join(A, "icon.png"))
    render(512, tile=None, mark=0.56).save(os.path.join(A, "android-icon-foreground.png"))      # inside the 66 % safe zone
    render(512, tile="square", mark=0.0).save(os.path.join(A, "android-icon-background.png"))
    render(432, tile=None, mark=0.56, mono=True).save(os.path.join(A, "android-icon-monochrome.png"))
    render(1024, tile="round", mark=0.72).save(os.path.join(A, "splash-icon.png"))
    render(48, tile="round", mark=0.78).save(os.path.join(A, "favicon.png"))
    open(os.path.join(A, "logo.svg"), "w", encoding="utf-8").write(svg())
    print("ok")


if __name__ == "__main__":
    main()
