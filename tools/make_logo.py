"""Every VetPulse logo file, cut from the team's drawing (assets/brand/source.webp, on white).

  docker run --rm -v "<vetpulse folder>:/src" -w /src --entrypoint python backend-api tools/make_logo.py
"""
import base64
import io
import os

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "assets")
B = os.path.join(A, "brand")
src = np.asarray(Image.open(os.path.join(B, "source.webp")).convert("RGB")).astype(np.float32) / 255

# white background -> transparency: the darkest channel of a green or grey ink is close to 0
alpha = np.clip((1 - src.min(axis=2) - 0.04) / 0.62, 0, 1)
rgb = np.where(alpha[..., None] > 0.02, np.clip((src - (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.02), 0, 1), 0)

n, lab, st, _ = cv2.connectedComponentsWithStats((alpha > 0.12).astype(np.uint8), connectivity=8)
cow, tag, all_ = np.zeros_like(lab, bool), np.zeros_like(lab, bool), np.zeros_like(lab, bool)
for i in range(1, n):
    x, y, w, h, area = st[i]
    if area < (12 if 825 < y < 885 and 345 < x < 1140 else 60):
        continue  # grain of the picture (the dots and the accent of the tagline are small)
    m = cv2.dilate((lab == i).astype(np.uint8), np.ones((5, 5))) > 0
    all_ |= m
    if x < 345 or (x < 535 and y + h < 660):
        cow |= m
    elif y > 825:
        tag |= m


def cut(mask, light=False, pad=6):
    c = rgb.copy()
    if light:  # dark background: the dark green ink becomes white, the fresh green stays and gets brighter
        soft = cv2.GaussianBlur(np.dstack([c * alpha[..., None], alpha]), (0, 0), 7)
        soft = soft[..., :3] / np.maximum(soft[..., 3:], 1e-3)  # without the grain of the drawing
        fresh = np.clip((soft[..., 0] - 0.07) / 0.09, 0, 1) * ~tag
        c = (1 - fresh[..., None]) + fresh[..., None] * np.clip(soft * (0.82 / np.maximum(soft.max(axis=2, keepdims=True), 1e-3)), 0, 1)
    out = np.dstack([c, alpha * mask])
    ys, xs = np.nonzero(out[..., 3] > 0.03)
    out = out[ys.min() - pad:ys.max() + pad, xs.min() - pad:xs.max() + pad]
    return Image.fromarray((out * 255).round().astype(np.uint8), "RGBA")


def fit(im, size, share, bg=None, dy=0.0):
    k = size * share / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), bg or (0, 0, 0, 0))
    out.alpha_composite(im, ((size - im.width) // 2, round((size - im.height) / 2 + dy * size)))
    return out


mark = cut(cow)
full, full_l = cut(all_), cut(all_, True)
name, name_l = cut(all_ & ~tag), cut(all_ & ~tag, True)
for im, f in ((full, "logo_full"), (full_l, "logo_full_light"), (name, "logo"), (name_l, "logo_light")):
    im.resize((800, round(800 * im.height / im.width)), Image.LANCZOS).save(os.path.join(B, f + ".png"), optimize=True)
WHITE = (255, 255, 255, 255)
fit(mark, 256, 0.80, WHITE).convert("RGB").save(os.path.join(B, "mark.png"), optimize=True)
fit(mark, 1024, 0.74, WHITE).convert("RGB").save(os.path.join(A, "icon.png"), optimize=True)
fit(mark, 96, 0.92, WHITE).convert("RGB").save(os.path.join(A, "favicon.png"), optimize=True)
fit(mark, 1024, 0.50).save(os.path.join(A, "android-icon-foreground.png"), optimize=True)  # Android crops the outer third
Image.new("RGB", (1024, 1024), WHITE[:3]).save(os.path.join(A, "android-icon-background.png"), optimize=True)
mono = fit(mark, 1024, 0.50)
flat = Image.new("RGBA", mono.size, WHITE)
flat.putalpha(mono.getchannel("A"))
flat.save(os.path.join(A, "android-icon-monochrome.png"), optimize=True)
fit(name_l, 1024, 0.86).save(os.path.join(A, "splash-icon.png"), optimize=True)
buf = io.BytesIO()  # printed reports carry the picture inside the page
name_l.resize((360, round(360 * name_l.height / name_l.width)), Image.LANCZOS).quantize(64).save(buf, "PNG", optimize=True)
with open(os.path.join(ROOT, "src", "data", "logoData.ts"), "w", encoding="utf-8", newline="\n") as fh:
    fh.write("/** Written by tools/make_logo.py */\nexport const LOGO_LIGHT_URI = 'data:image/png;base64," + base64.b64encode(buf.getvalue()).decode() + "';\n")
print({f: im.size for im, f in ((full, "full"), (name, "name"), (mark, "mark"))})
