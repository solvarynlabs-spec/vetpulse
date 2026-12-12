"""Renders the "Découvrir VetPulse" video (vertical 720x1280, ~60 s, Algerian Darija captions + original soundtrack).

Images: the app's own photos, real wildfire photos from Wikimedia Commons (credited at the end), the phone UI
drawn over them, and the music/sound effects synthesised with NumPy.

Run inside the backend image (it has Pillow + raqm for Arabic shaping, NumPy and ffmpeg):
  docker run --rm -v "<vetpulse folder>:/src" -w /src --entrypoint python backend-api tools/video/render_discover.py
Output: assets/video/discover.mp4 and assets/video/discover_poster.jpg
"""
from __future__ import annotations

import math
import os
import random
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

W, H, FPS = 720, 1280, 30
DUR = 60.0
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = lambda *a: os.path.join(ROOT, *a)  # noqa: E731
OUT = P("assets", "video")
os.makedirs(OUT, exist_ok=True)
random.seed(7)
rng = np.random.default_rng(7)

FONTS = {
    "ar_xb": P("node_modules/@expo-google-fonts/cairo/800ExtraBold/Cairo_800ExtraBold.ttf"),
    "ar_b": P("node_modules/@expo-google-fonts/cairo/700Bold/Cairo_700Bold.ttf"),
    "ar_sb": P("node_modules/@expo-google-fonts/cairo/600SemiBold/Cairo_600SemiBold.ttf"),
    "la_sb": P("node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf"),
    "la_b": P("node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
    "la_xb": P("node_modules/@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf"),
}
_fc: dict = {}


def F(name: str, size: int) -> ImageFont.FreeTypeFont:
    k = (name, size)
    if k not in _fc:
        _fc[k] = ImageFont.truetype(FONTS[name], size, layout_engine=ImageFont.Layout.RAQM)
    return _fc[k]


GREEN = (16, 185, 129)
MINT = (52, 211, 153)
RED = (210, 16, 52)
DZ_GREEN = (10, 143, 78)
INK = (11, 18, 32)


def radial_glow(cx, cy, rx, ry, color, max_alpha, steps=14, blur=24):
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    for i in range(steps, 0, -1):
        k = i / steps
        d.ellipse([cx - rx * k, cy - ry * k, cx + rx * k, cy + ry * k], fill=int(max_alpha * (1 - k) ** 1.2 + max_alpha * 0.08))
    m = m.filter(ImageFilter.GaussianBlur(blur))
    layer = Image.new("RGBA", (W, H), (*color, 0))
    layer.putalpha(m)
    return layer


def with_alpha(layer, k):
    out = layer.copy()
    out.putalpha(layer.getchannel("A").point(lambda v: int(v * k)))
    return out


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def lerp(a, b, x):
    return a + (b - a) * x


def fade(t, t0, t1, d=0.35):
    return ease((t - t0) / d) * ease((t1 - t) / d)


# ------------------------------------------------------------------ photos
def load(name, color=1.0, bright=1.0, tint=None, tint_a=0.0):
    im = Image.open(P("assets", "photos", name + ".jpg")).convert("RGB")
    s = 1700 / max(im.size)
    if s < 1:
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    if color != 1:
        im = ImageEnhance.Color(im).enhance(color)
    if bright != 1:
        im = ImageEnhance.Brightness(im).enhance(bright)
    if tint:
        im = Image.blend(im, Image.new("RGB", im.size, tint), tint_a)
    return im


def kb_box(im, x, z0=1.0, z1=1.14, pan=(0.0, 0.0, 0.0, 0.0), focus=(0.5, 0.5)):
    iw, ih = im.size
    a = W / H
    cw, ch = (ih * a, ih) if iw / ih > a else (iw, iw / a)
    z = lerp(z0, z1, ease(x) * 0.6 + x * 0.4)
    cw2, ch2 = cw / z, ch / z
    cx = clamp(focus[0] * iw + lerp(pan[0], pan[2], x) * iw, cw2 / 2, iw - cw2 / 2)
    cy = clamp(focus[1] * ih + lerp(pan[1], pan[3], x) * ih, ch2 / 2, ih - ch2 / 2)
    return (cx - cw2 / 2, cy - ch2 / 2, cx + cw2 / 2, cy + ch2 / 2)


def to_frame(box, px, py):
    return ((px - box[0]) / (box[2] - box[0]) * W, (py - box[1]) / (box[3] - box[1]) * H)


def kenburns(im, x, z0=1.0, z1=1.14, pan=(0.0, 0.0, 0.0, 0.0), focus=(0.5, 0.5)):
    iw, ih = im.size
    a = W / H
    cw, ch = (ih * a, ih) if iw / ih > a else (iw, iw / a)
    z = lerp(z0, z1, ease(x) * 0.6 + x * 0.4)
    cw2, ch2 = cw / z, ch / z
    cx = clamp(focus[0] * iw + lerp(pan[0], pan[2], x) * iw, cw2 / 2, iw - cw2 / 2)
    cy = clamp(focus[1] * ih + lerp(pan[1], pan[3], x) * ih, ch2 / 2, ih - ch2 / 2)
    return im.transform((W, H), Image.EXTENT, (cx - cw2 / 2, cy - ch2 / 2, cx + cw2 / 2, cy + ch2 / 2), Image.BILINEAR).convert("RGBA")


def vgrad(top_a, bot_a, y0, y1, color=(0, 0, 0)):
    a = np.zeros((H, 1), np.float32)
    ys = np.arange(H)
    a[:, 0] = np.clip((ys - y0) / max(1, (y1 - y0)), 0, 1)
    a = top_a + (bot_a - top_a) * a
    arr = np.zeros((H, W, 4), np.uint8)
    arr[..., :3] = color
    arr[..., 3] = np.repeat(a, W, axis=1).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


SHADE_BOTTOM = vgrad(0, 235, 640, 1180)
SHADE_TOP = Image.fromarray(np.flipud(np.array(vgrad(0, 150, 1020, 1280))), "RGBA")

PH = {
    "sheep": load("sheep_flock", 0.7, 0.85, (40, 60, 90), 0.12),
    "cow": load("cow_bw", 0.65, 0.85, (40, 60, 90), 0.12),
    "herd": load("herd_sunset", 0.8, 0.85, (60, 40, 30), 0.08),
    "pasture": load("pasture_seraidi", 1.05, 0.95),
    "st_montage": load("station_montage"),  # the real station, photographed by the team
    "st_ecg": load("station_ecg"),
    "st_ecran": load("station_ecran"),
    "fire_tree": load("fire/tree_fire"),
    "vet": load("vet_auscultation", 1.05, 0.92, (60, 45, 20), 0.06),
    "vetfield": load("vet_field", 0.9, 0.55),
    "zina": load("cow_holstein"),
    "fire_dz": load("fire/algerie_2023", 1.05, 1.0),
    "fire_ground": load("fire/ground_fire", 1.05, 1.0),
    "fire_hills": load("fire/hills_fire", 1.05, 1.05),
    "burnt": load("fire/burnt_forest", 0.8, 0.85),
    "intro": load("herd_sunset", 0.9, 0.6),
    "outro": load("field", 0.9, 0.5),
}
CREDITS = "Photos des feux : alyaoum24 (CC BY 3.0) · Tilo (CC BY-SA 3.0) · SpeakingArch, NicolásPalacios.ph (CC BY-SA 4.0) — Wikimedia Commons"


# ------------------------------------------------------------------ text helpers
def wrap(draw, text, font, maxw, rtl):
    words, lines, cur = text.split(" "), [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if draw.textlength(test, font=font, direction="rtl" if rtl else "ltr") <= maxw or not cur:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def text_center(layer, text, font, y, fill, alpha=255, rtl=True, maxw=640, lh=1.42, stroke=2, cx=W / 2):
    d = ImageDraw.Draw(layer)
    kw = dict(direction="rtl", language="ar") if rtl else {}
    lines = wrap(d, text, font, maxw, rtl)
    while len(lines) > 1 and len(tighter := wrap(d, text, font, maxw - 20, rtl)) == len(lines) and max(d.textlength(x, font=font) for x in tighter) <= maxw - 20:
        lines, maxw = tighter, maxw - 20  # balanced lines: no lonely last word
    for ln in lines:
        bb = d.textbbox((0, 0), ln, font=font, **kw)
        x = cx - (bb[2] - bb[0]) / 2 - bb[0]
        d.text((x, y), ln, font=font, fill=(*fill, alpha), stroke_width=stroke, stroke_fill=(0, 0, 0, int(alpha * 0.55)), **kw)
        y += font.size * lh
    return y


def pill(d, box, fill, outline=None, r=None):
    d.rounded_rectangle(box, radius=r if r is not None else (box[3] - box[1]) / 2, fill=fill, outline=outline, width=2 if outline else 0)


# ------------------------------------------------------------------ real fire photos (Wikimedia Commons, see CREDITS)
SHADE_FIRE = vgrad(0, 215, 760, 1160, color=(38, 7, 3))
embers = [[random.uniform(0, W), random.uniform(500, H), random.uniform(-90, -40), random.uniform(-15, 25), random.uniform(1.2, 3.0)] for _ in range(45)]


def draw_embers(fr, tl, k=1.0):
    d = ImageDraw.Draw(fr)
    for e in embers:
        e[1] += e[2] / FPS
        e[0] += e[3] / FPS + math.sin(tl * 3 + e[1] / 40) * 0.6
        if e[1] < 150:
            e[0], e[1] = random.uniform(0, W), random.uniform(900, H)
        r = e[4]
        d.ellipse([e[0] - r * 2.2, e[1] - r * 2.2, e[0] + r * 2.2, e[1] + r * 2.2], fill=(255, 120, 30, int(50 * k)))
        d.ellipse([e[0] - r, e[1] - r, e[0] + r, e[1] + r], fill=(255, 210, 120, int(200 * k)))


def scene_firephoto(key, dur, embers_k=0.0, **kb):
    def r(t, tl):
        fr = kenburns(PH[key], tl / dur, **kb)
        flick = 1 + 0.05 * math.sin(tl * 11) * math.sin(tl * 4.3)  # light flicker of the flames
        fr = ImageEnhance.Brightness(fr).enhance(flick)
        fr.alpha_composite(SHADE_TOP)
        fr.alpha_composite(SHADE_FIRE)
        if embers_k:
            draw_embers(fr, tl, embers_k)
        return fr
    return r


# ------------------------------------------------------------------ other scenes
def ecg_points(width, y, amp):
    pts, x = [], 0
    pattern = [(0, 0), (40, 0), (48, -0.12), (56, 0), (64, 0), (70, 0.25), (78, -1.0), (86, 0.55), (94, 0), (112, 0), (124, -0.22), (138, 0), (170, 0)]
    while x < width:
        for dx, dy in pattern:
            pts.append((x + dx, y + dy * amp))
        x += 170
    return pts


ECG = ecg_points(W + 200, 600, 120)


INTRO_GLOW = radial_glow(W / 2, 640, 420, 420, GREEN, 70)
OUTRO_GLOW = radial_glow(W / 2, 560, 460, 380, GREEN, 80)


def scene_intro(t, tl):
    fr = kenburns(PH["intro"], tl / 4.4, 1.0, 1.08, focus=(0.55, 0.5))
    fr.alpha_composite(Image.new("RGBA", (W, H), (*INK, 175)))
    fr.alpha_composite(with_alpha(INTRO_GLOW, 0.6 + 0.4 * ease(tl / 1.5)))
    d = ImageDraw.Draw(fr)
    reveal = ease(tl / 1.8) * (W + 60)
    pts = [p for p in ECG if p[0] <= reveal]
    if len(pts) > 1:
        glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(glow).line(pts, fill=(16, 185, 129, 120), width=14, joint="curve")
        fr.alpha_composite(glow.filter(ImageFilter.GaussianBlur(8)))
        d.line(pts, fill=(*MINT, 255), width=5, joint="curve")
        hx, hy = pts[-1]
        d.ellipse([hx - 9, hy - 9, hx + 9, hy + 9], fill=(255, 255, 255, 255))
    a = int(255 * ease((tl - 1.5) / 0.6))
    if a:
        f = F("la_xb", 86)
        wv, wp = d.textlength("Vet", font=f), d.textlength("Pulse", font=f)
        x0 = W / 2 - (wv + wp) / 2
        d.text((x0, 760), "Vet", font=f, fill=(255, 255, 255, a))
        d.text((x0 + wv, 760), "Pulse", font=f, fill=(*GREEN, a))
    a2 = int(255 * ease((tl - 2.3) / 0.6))
    if a2:
        text_center(fr, "حكاية من بلادنا", F("ar_b", 40), 885, (203, 213, 225), a2, stroke=0)
    return fr


def scene_photo(key, dur, **kb):
    def r(t, tl):
        fr = kenburns(PH[key], tl / dur, **kb)
        fr.alpha_composite(SHADE_TOP)
        fr.alpha_composite(SHADE_BOTTOM)
        return fr
    return r


def scene_pasture_to_fire(t, tl):
    fr = kenburns(PH["pasture"], tl / 2.8, 1.0, 1.1)
    k = ease((tl - 1.0) / 1.8)
    if k:
        warm = Image.new("RGBA", (W, H), (230, 90, 20, int(150 * k)))
        fr.alpha_composite(warm)
        fr = Image.blend(fr, ImageEnhance.Brightness(fr).enhance(0.6), k * 0.6)
    fr.alpha_composite(SHADE_TOP)
    fr.alpha_composite(SHADE_BOTTOM)
    return fr


def card(layer, box, title, value, color, a):
    d = ImageDraw.Draw(layer)
    pill(d, box, (11, 18, 32, int(200 * a / 255)), outline=(*color, a), r=22)
    x0, y0, x1, y1 = box
    text_center(layer, title, F("ar_sb", 24), y0 + 10, (203, 213, 225), a, stroke=0, cx=(x0 + x1) / 2, maxw=400)
    f = F("la_xb", 40)
    tw = d.textlength(value, font=f)
    d.text(((x0 + x1) / 2 - tw / 2, y0 + 52), value, font=f, fill=(*color, a))


def square_bg(key):
    im = PH[key]
    k = H / im.height
    big = im.resize((round(im.width * k), H), Image.LANCZOS)
    x = (big.width - W) // 2
    return ImageEnhance.Brightness(big.crop((x, 0, x + W, H)).filter(ImageFilter.GaussianBlur(26))).enhance(0.42).convert("RGBA")


STATION_BG = {k: square_bg(k) for k in ("st_montage", "st_ecg", "st_ecran")}
BOX = 640  # the photos are square: shown whole in a rounded frame over their own blurred copy
_rm = Image.new("L", (BOX, BOX), 0)
ImageDraw.Draw(_rm).rounded_rectangle([0, 0, BOX - 1, BOX - 1], radius=44, fill=255)


def scene_station(key, dur, cards=(), z0=1.0, z1=1.1, focus=(0.5, 0.5), outline=MINT):
    """Photo of the real station, with small cards for what it measures."""
    def r(t, tl):
        fr = STATION_BG[key].copy()
        im = PH[key]
        z = lerp(z0, z1, ease(tl / dur))
        c = im.width / z
        cx, cy = clamp(focus[0] * im.width, c / 2, im.width - c / 2), clamp(focus[1] * im.height, c / 2, im.height - c / 2)
        ph = im.transform((BOX, BOX), Image.EXTENT, (cx - c / 2, cy - c / 2, cx + c / 2, cy + c / 2), Image.BICUBIC)
        x, y = (W - BOX) // 2, 170 + int((1 - ease(tl / 0.6)) * 50)
        fr.paste(ph, (x, y), _rm)
        ImageDraw.Draw(fr).rounded_rectangle([x, y, x + BOX, y + BOX], radius=44, outline=(*outline, 255), width=4)
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        n = len(cards)
        cw = (BOX - 12 * (n - 1)) / max(1, n)
        for i, (ti, va, col) in enumerate(cards):
            a = int(255 * ease((tl - 0.6 - i * 0.35) / 0.4))
            if a:
                cx0 = x + BOX - (i + 1) * cw - i * 12
                card(lay, (cx0, 835, cx0 + cw, 955), ti, va, col, a)
        fr.alpha_composite(lay)
        return fr
    return r


sys.path.insert(0, P("backend", "app"))
from fire import analyse_fire  # noqa: E402  the detector of the app, run on the photo shown

FIRE_BOX = analyse_fire(np.array(PH["fire_tree"]))["box"]


def scene_detect(t, tl):
    """The camera finds the flames: the box is the real result of the detector."""
    kb = dict(z0=1.0, z1=1.06)
    im = PH["fire_tree"]
    fr = kenburns(im, tl / 3.8, **kb)
    b = kb_box(im, tl / 3.8, **kb)
    fr.alpha_composite(SHADE_TOP)
    fr.alpha_composite(SHADE_BOTTOM)
    a = ease((tl - 0.6) / 0.4)
    if a:
        x, y, w, h = FIRE_BOX
        x0, y0 = to_frame(b, x * im.width, y * im.height)
        x1, y1 = to_frame(b, (x + w) * im.width, (y + h) * im.height)
        x0, y0, x1, y1 = clamp(x0, 24, W), clamp(y0, 150, H), clamp(x1, 0, W - 24), clamp(y1, 0, 940)
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        d.rounded_rectangle([x0, y0, x1, y1], radius=20, outline=(239, 68, 68, int(255 * a)), width=6)
        d.rounded_rectangle([x1 - 120, y0, x1, y0 + 58], radius=18, fill=(220, 38, 38, int(255 * a)))
        text_center(lay, "نار!", F("ar_b", 30), y0 - 2, (255, 255, 255), int(255 * a), stroke=0, cx=x1 - 60)
        fr.alpha_composite(lay)
    return fr


VETFIELD_BLUR = PH["vetfield"].filter(ImageFilter.GaussianBlur(18))
ZINA = PH["zina"]
_s = min(ZINA.size)
ZINA = ZINA.crop(((ZINA.width - _s) // 2, (ZINA.height - _s) // 2, (ZINA.width + _s) // 2, (ZINA.height + _s) // 2)).resize((76, 76), Image.LANCZOS)
_zm = Image.new("L", (76, 76), 0)
ImageDraw.Draw(_zm).ellipse([0, 0, 75, 75], fill=255)
PHW, PHH = 400, 800
_sh = Image.new("RGBA", (PHW + 120, PHH + 120), (0, 0, 0, 0))
ImageDraw.Draw(_sh).rounded_rectangle([60, 70, PHW + 60, PHH + 70], radius=60, fill=(0, 0, 0, 170))
PHONE_SHADOW = _sh.filter(ImageFilter.GaussianBlur(26))


def ar_left(d, x, y, text, font, fill):
    d.text((x, y), text, font=font, fill=fill, direction="rtl", language="ar")


def phone_ui(tl):
    ph = Image.new("RGBA", (PHW, PHH), (0, 0, 0, 0))
    d = ImageDraw.Draw(ph)
    d.rounded_rectangle([0, 0, PHW - 1, PHH - 1], radius=58, fill=(10, 12, 18, 255))
    d.rounded_rectangle([12, 12, PHW - 13, PHH - 13], radius=48, fill=(245, 247, 250, 255))
    d.rounded_rectangle([PHW / 2 - 56, 22, PHW / 2 + 56, 50], radius=14, fill=(10, 12, 18, 255))
    d.text((40, 24), "9:41", font=F("la_sb", 18), fill=(15, 23, 42, 255))
    d.text((34, 78), "Vet", font=F("la_xb", 30), fill=(15, 23, 42, 255))
    d.text((34 + d.textlength("Vet", font=F("la_xb", 30)), 78), "Pulse", font=F("la_xb", 30), fill=(*GREEN, 255))
    d.ellipse([PHW - 76, 76, PHW - 36, 116], fill=(*GREEN, 255))
    d.text((PHW - 66, 84), "KB", font=F("la_b", 17), fill=(255, 255, 255, 255))
    # animal card
    d.rounded_rectangle([28, 136, PHW - 28, 520], radius=26, fill=(255, 255, 255, 255), outline=(226, 232, 240, 255), width=2)
    ph.paste(ZINA, (46, 156), _zm)
    ar_left(d, 136, 152, "زينة", F("ar_xb", 28), (15, 23, 42, 255))
    d.text((136, 198), "Holstein · DZ-0042", font=F("la_sb", 16), fill=(100, 116, 139, 255))
    k = ease((tl - 0.4) / 2.4)
    temp = 38.9 + 0.9 * k
    hot = temp > 39.3
    col = (239, 68, 68) if hot else GREEN
    ar_left(d, 46, 240, "السخانة", F("ar_sb", 20), (100, 116, 139, 255))
    d.text((46, 274), f"{temp:.1f} °C", font=F("la_xb", 56), fill=(*col, 255))
    # chart
    x0, x1, y0, y1 = 46, PHW - 46, 360, 480
    n = 28
    vals = [38.7 + 0.08 * math.sin(i / 2.5) + (0.0 if i < 16 else (i - 16) / 11 * 0.9 * k) for i in range(n)]
    lo, hi = 38.4, 40.0
    pts = [(x0 + (x1 - x0) * i / (n - 1), y1 - (v - lo) / (hi - lo) * (y1 - y0)) for i, v in enumerate(vals)]
    ylim = y1 - (39.3 - lo) / (hi - lo) * (y1 - y0)
    for xx in range(x0, x1, 14):
        d.line([(xx, ylim), (xx + 7, ylim)], fill=(239, 68, 68, 160), width=2)
    d.line(pts, fill=(*col, 255), width=4, joint="curve")
    d.ellipse([pts[-1][0] - 6, pts[-1][1] - 6, pts[-1][0] + 6, pts[-1][1] + 6], fill=(*col, 255))
    # vitals
    for i, (lab, val) in enumerate([("القلب", f"{int(68 + 10 * k)} bpm"), ("الضغط", "1.85 kPa")]):
        bx = 28 + i * ((PHW - 56) / 2 + 6)
        d.rounded_rectangle([bx, 536, bx + (PHW - 56) / 2 - 6, 606], radius=18, fill=(255, 255, 255, 255), outline=(226, 232, 240, 255), width=2)
        ar_left(d, bx + 16, 536, lab, F("ar_sb", 17), (100, 116, 139, 255))
        d.text((bx + 16, 566), val, font=F("la_xb", 24), fill=(15, 23, 42, 255))
    # alert banner
    ab = ease((tl - 2.3) / 0.45)
    if ab:
        y = 624 + int((1 - ab) * 40)
        d.rounded_rectangle([28, y, PHW - 28, y + 128], radius=22, fill=(220, 38, 38, int(255 * ab)))
        text_center(ph, "رد بالك: زينة سخانتها طالعة", F("ar_b", 22), y + 16, (255, 255, 255), int(255 * ab), stroke=0, cx=PHW / 2, maxw=PHW - 80)
        text_center(ph, "عزلها وعيّط للبيطري", F("ar_sb", 19), y + 66, (254, 226, 226), int(255 * ab), stroke=0, cx=PHW / 2, maxw=PHW - 80)
    return ph


def scene_farmer(t, tl):
    fr = kenburns(PH["pasture"], tl / 5.4, 1.0, 1.1)
    fr.alpha_composite(SHADE_TOP)
    fr.alpha_composite(SHADE_BOTTOM)
    # the VetPulse app, floating over the pasture
    sc = 0.84
    ph = phone_ui(tl).resize((int(PHW * sc), int(PHH * sc)), Image.LANCZOS)
    sh = PHONE_SHADOW.resize((int(PHONE_SHADOW.width * sc), int(PHONE_SHADOW.height * sc)))
    x = (W - ph.width) // 2
    y = 262 + int(8 * math.sin(tl * 1.6)) + int((1 - ease(tl / 0.6)) * 70)
    a = ease(tl / 0.5)
    fr.alpha_composite(with_alpha(sh, a), (x - int(60 * sc), y - int(60 * sc)))
    fr.alpha_composite(with_alpha(ph, a), (x, y))
    nb = ease((tl - 3.0) / 0.4)
    if nb:
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        ny = 122 + int((1 - nb) * -160)
        d.rounded_rectangle([60, ny, W - 60, ny + 108], radius=26, fill=(255, 255, 255, 245))
        d.rounded_rectangle([82, ny + 22, 146, ny + 86], radius=16, fill=(*GREEN, 255))
        d.line([(92, ny + 56), (106, ny + 56), (112, ny + 40), (120, ny + 72), (126, ny + 56), (138, ny + 56)], fill=(255, 255, 255, 255), width=4)
        d.text((166, ny + 20), "VetPulse", font=F("la_sb", 18), fill=(100, 116, 139, 255))
        ar_left(d, 262, ny + 11, "دروك", F("ar_sb", 18), (100, 116, 139, 255))
        ar_left(d, 166, ny + 42, "زينة سخانتها طالعة، شوفها دروك", F("ar_b", 25), (15, 23, 42, 255))
        fr.alpha_composite(lay)
    return fr


def scene_outro(t, tl):
    fr = kenburns(PH["outro"], tl / 7.0, 1.0, 1.1)
    fr.alpha_composite(Image.new("RGBA", (W, H), (*INK, 200)))
    fr.alpha_composite(with_alpha(OUTRO_GLOW, 0.5 + 0.5 * ease(tl / 1.2)))
    d = ImageDraw.Draw(fr)
    rb = ease((tl - 0.2) / 0.7)
    seg = 110 * rb
    for k, col in enumerate([DZ_GREEN, (248, 250, 252), RED]):
        x = W / 2 - 165 + k * 110 + (110 - seg) / 2
        d.rounded_rectangle([x, 470, x + seg, 478], radius=4, fill=(*col, 255))
    wipe = ease((tl - 0.8) / 1.3)
    if wipe:
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        text_center(lay, "مع بعضانا نسوڤيو دزاير", F("ar_xb", 58), 500, (255, 255, 255), 255, stroke=0, maxw=680)
        arr = np.array(lay)
        xs = np.nonzero(arr[..., 3].max(axis=0))[0]
        if len(xs):
            x0, x1 = xs.min(), xs.max()
            cut = x1 - wipe * (x1 - x0 + 30)
            ramp = np.clip((np.arange(W) - cut) / 30, 0, 1)
            arr[..., 3] = (arr[..., 3] * ramp[None, :]).astype(np.uint8)
        fr.alpha_composite(Image.fromarray(arr, "RGBA"))
    typed = "M3a ba3dana nsoviw Dzair"
    n = int(clamp((tl - 2.2) / 1.2) * len(typed))
    if n:
        f = F("la_b", 32)
        s = typed[:n]
        tw = d.textlength(typed, font=f)
        d.text((W / 2 - tw / 2, 620), s, font=f, fill=(*MINT, 255))
        if n < len(typed) and int(tl * 4) % 2 == 0:
            d.text((W / 2 - tw / 2 + d.textlength(s, font=f) + 2, 620), "▍", font=f, fill=(*MINT, 200))
    a = int(255 * ease((tl - 3.4) / 0.6))
    if a:
        text_center(fr, "« Ensemble, on sauve l’Algérie »", F("la_sb", 24), 686, (148, 163, 184), a, rtl=False, stroke=0)
        f = F("la_xb", 54)
        wv, wp = d.textlength("Vet", font=f), d.textlength("Pulse", font=f)
        x0 = W / 2 - (wv + wp) / 2
        d.text((x0, 1020), "Vet", font=f, fill=(255, 255, 255, a))
        d.text((x0 + wv, 1020), "Pulse", font=f, fill=(*GREEN, a))
        text_center(fr, "Startup algérienne · Abderrahim Salem · Benaboud Roqia", F("la_sb", 19), 1098, (148, 163, 184), a, rtl=False, stroke=0)
        text_center(fr, CREDITS, F("la_sb", 14), 1170, (120, 135, 155), a, rtl=False, stroke=0, maxw=600, lh=1.5)
    end = ease((tl - 6.3) / 0.7)
    if end:
        fr.alpha_composite(Image.new("RGBA", (W, H), (0, 0, 0, int(255 * end))))
    return fr


# ------------------------------------------------------------------ timeline
SCENES = [
    (0.0, 4.4, scene_intro),
    (4.0, 8.8, scene_photo("sheep", 4.8, z0=1.0, z1=1.15, pan=(0.05, 0, -0.05, 0))),
    (8.4, 13.2, scene_photo("cow", 4.8, z0=1.12, z1=1.0)),
    (12.8, 17.4, scene_photo("herd", 4.6, z0=1.0, z1=1.12, pan=(-0.04, 0, 0.04, 0))),
    (17.0, 19.8, scene_pasture_to_fire),
    (19.3, 23.0, scene_firephoto("fire_dz", 3.7, 0.6, z0=1.0, z1=1.12, focus=(0.5, 0.45))),
    (22.6, 25.8, scene_firephoto("fire_ground", 3.2, 0.8, z0=1.0, z1=1.1, focus=(0.5, 0.5))),
    (25.4, 28.4, scene_firephoto("fire_hills", 3.0, 0.4, z0=1.05, z1=1.15, focus=(0.62, 0.45))),
    (28.0, 31.4, scene_firephoto("burnt", 3.4, 0.0, z0=1.12, z1=1.0, focus=(0.45, 0.5))),
    (31.0, 35.8, scene_station("st_montage", 4.8, z0=1.0, z1=1.12, focus=(0.5, 0.55))),
    (35.4, 40.2, scene_station("st_ecg", 4.8, (("القلب", "64 bpm", (239, 68, 68)), ("السخانة", "38.6 °C", (245, 158, 11)), ("الضغط", "1.85 kPa", MINT)), z0=1.0, z1=1.3, focus=(0.35, 0.7))),
    (39.8, 43.2, scene_station("st_ecran", 3.4, z0=1.0, z1=1.4, focus=(0.3, 0.6), outline=(239, 68, 68))),
    (42.8, 47.8, scene_farmer),
    (47.4, 51.2, scene_detect),
    (50.8, 53.6, scene_photo("vet", 2.8, z0=1.0, z1=1.1, focus=(0.55, 0.4))),
    (53.0, 60.0, scene_outro),
]
CAPTIONS = [  # Algerian Darija
    (4.3, 8.4, "في بلادنا، مازال ما نعطوش قيمة لصحة الحيوان", "Fi bladna, mazal ma na3tiwch 9ima l sa7et l7ayawan"),
    (8.6, 12.8, "نقعدو نستناو حتى يمرض بزاف، ومبعد نعيطو للبيطري", "No93dou nestennaw 7atta yemred bezzaf, w mba3d n3aytou l bitri"),
    (13.0, 16.9, "والمرض يعدي القطيع ڤاع، والموال يخسر رزقو", "W lmard ya3di l9ti3 ga3, w lmoual yekhser rez9ou"),
    (17.3, 20.9, "وكل صيف، النار تشعل في الغابة", "W koul sif, nnar tech3el f lghaba"),
    (21.2, 25.9, "تحرق الشجر والحيوانات والرزق… ما تخلي والو", "Te7re9 chjer, l7ayawanat w rrez9… ma tkhelli walou"),
    (26.2, 30.9, "وكي نسمعو بيها، يكون خلاص فات الحال", "W ki nesm3ou biha, ykoun khlas fat l7al"),
    (31.3, 35.4, "هادي هي VetPulse، محطة خدمناها هنا في دزاير", "Hadi hiya VetPulse, station khdemnaha hna f Dzair"),
    (35.7, 39.8, "تقيس دقات القلب والسخانة والضغط", "T9is de99at l9alb, skhana w ddeght"),
    (40.1, 42.8, "كاش حاجة ماشي مليحة؟ تبان ديراكت", "Kach 7aja machi mli7a? Tban direct"),
    (43.1, 47.4, "وتلحقك في التيليفون، وين ما كنت", "W tel7e9ek f tilifoun, win ma kount"),
    (47.7, 50.8, "والكاميرا تشوف النار وتعلمك بكري", "W la caméra tchouf nnar w t3almek bekri"),
    (51.0, 53.0, "والبيطري يتبع معاك من بعيد", "W l bitri ytabba3 m3ak men b3id"),
]
CHIPS = [(4.2, 17.0, "المشكل الأول", (220, 38, 38)), (17.2, 31.0, "المشكل الثاني", (234, 88, 12)), (31.2, 53.0, "الحل", (5, 150, 105))]
SEGS = [(4.0, 17.0), (17.0, 31.0), (31.0, 53.0), (53.0, 60.0)]


def render(t):
    act = [s for s in SCENES if s[0] <= t < s[1]]
    if len(act) == 1:
        fr = act[0][2](t, t - act[0][0])
    else:
        a, b = act[0], act[-1]
        fa, fb = a[2](t, t - a[0]), b[2](t, t - b[0])
        fr = Image.blend(fa, fb, ease((t - b[0]) / (a[1] - b[0])))
    over = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    if 4.0 <= t < 53.0:
        gap, x0, x1 = 8, 40, W - 40
        sw = (x1 - x0 - gap * (len(SEGS) - 1)) / len(SEGS)
        for i, (s0, s1) in enumerate(SEGS):
            xr = x1 - i * (sw + gap)  # right-to-left, like the Arabic text
            d.rounded_rectangle([xr - sw, 34, xr, 40], radius=3, fill=(255, 255, 255, 70))
            p = clamp((t - s0) / (s1 - s0))
            if p > 0:
                d.rounded_rectangle([xr - sw * p, 34, xr, 40], radius=3, fill=(255, 255, 255, 235))
        fv = F("la_xb", 26)
        d.text((40, 62), "Vet", font=fv, fill=(255, 255, 255, 235))
        d.text((40 + d.textlength("Vet", font=fv), 62), "Pulse", font=fv, fill=(*MINT, 235))
    for c0, c1, label, col in CHIPS:
        a = fade(t, c0, c1)
        if a > 0:
            f = F("ar_b", 26)
            tw = d.textlength(label, font=f, direction="rtl", language="ar")
            bx1 = W - 40
            bx0 = bx1 - tw - 44
            pill(d, [bx0, 58, bx1, 104], (*col, int(235 * a)))
            d.text((bx0 + 22, 60), label, font=f, fill=(255, 255, 255, int(255 * a)), direction="rtl", language="ar")
    for c0, c1, ar, la in CAPTIONS:
        a = fade(t, c0, c1)
        if a > 0:
            rise = int((1 - ease((t - c0) / 0.35)) * 16)
            y = text_center(over, ar, F("ar_xb", 46), 975 + rise, (255, 255, 255), int(255 * a), maxw=640)
            text_center(over, la, F("la_sb", 23), y + 24, MINT, int(235 * a), rtl=False, stroke=1, maxw=620)
    fr.alpha_composite(over)
    return fr


# ------------------------------------------------------------------ soundtrack (synthesised)
SR = 44100


def soundtrack():
    n = int(SR * DUR)
    tt = np.arange(n) / SR
    L = np.zeros(n, np.float32)
    R = np.zeros(n, np.float32)

    def add(sig, t0, gain=1.0, pan=0.0):
        i = int(t0 * SR)
        j = min(n, i + len(sig))
        L[i:j] += sig[: j - i] * gain * (1 - max(0, pan))
        R[i:j] += sig[: j - i] * gain * (1 + min(0, pan))

    def env(length, a, r):
        e = np.ones(length, np.float32)
        ai, ri = int(a * SR), int(r * SR)
        e[:ai] = np.linspace(0, 1, ai)
        e[-ri:] = np.linspace(1, 0, ri)
        return e

    def beat(t0, g):
        k = np.arange(int(0.35 * SR)) / SR
        lub = (np.sin(2 * np.pi * 52 * k) + 0.5 * np.sin(2 * np.pi * 95 * k)) * np.exp(-k / 0.06)
        add(lub, t0, g)
        add(lub * 0.7, t0 + 0.26, g)

    for b in np.arange(0.3, 4.3, 0.86):
        beat(b, 0.55)
    for b in np.arange(55.5, 59.0, 0.9):
        beat(b, 0.25)

    def pad(t0, t1, freqs, g, a=1.5, r=1.8):
        k = np.arange(int((t1 - t0) * SR)) / SR
        s = sum(np.sin(2 * np.pi * f * k) + 0.6 * np.sin(2 * np.pi * f * 1.004 * k + 1) + 0.25 * np.sin(2 * np.pi * f * 2 * k) for f in freqs)
        s = s / len(freqs) * (0.8 + 0.2 * np.sin(2 * np.pi * 0.25 * k)) * env(len(k), a, r)
        add(s.astype(np.float32), t0, g, -0.2)
        add(s.astype(np.float32), t0, g * 0.8, 0.2)

    pad(3.5, 17.6, [110.0, 130.81, 164.81], 0.16)            # A minor — the problem
    pad(17.0, 31.5, [98.0, 116.54, 146.83], 0.12, 1.0, 1.0)  # G minor, darker — the fires
    pad(30.8, 53.6, [130.81, 164.81, 196.0, 261.63], 0.15)   # C major — the solution
    pad(52.8, 60.0, [174.61, 220.0, 261.63, 349.23], 0.15, 1.0, 2.2)  # F major — together

    # pluck arpeggio over the solution
    notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63]
    for i, tb in enumerate(np.arange(31.2, 53.0, 0.36)):
        f = notes[i % len(notes)]
        k = np.arange(int(0.9 * SR)) / SR
        s = (np.sin(2 * np.pi * f * k) + 0.3 * np.sin(2 * np.pi * 2 * f * k)) * np.exp(-k / 0.28)
        add(s.astype(np.float32), tb, 0.07, 0.3 if i % 2 else -0.3)

    # fire: brown noise + wind + crackles
    a0, a1 = 18.6, 31.6
    m = int((a1 - a0) * SR)
    for ch, arr in ((0, L), (1, R)):
        w = rng.standard_normal(m).astype(np.float32)
        br = np.cumsum(w)
        br -= np.convolve(br, np.ones(2000) / 2000, mode="same")
        br /= np.abs(br).max() + 1e-6
        wind = np.convolve(rng.standard_normal(m), np.ones(400) / 400, mode="same")
        wind /= np.abs(wind).max() + 1e-6
        k = np.arange(m) / SR
        e = env(m, 2.2, 1.2) * (0.75 + 0.25 * np.sin(2 * np.pi * 0.15 * k + ch))
        sig = (0.55 * br + 0.35 * wind * (0.6 + 0.4 * np.sin(2 * np.pi * 0.09 * k))) * e
        i0 = int(a0 * SR)
        arr[i0:i0 + m] += sig * 0.32
    for tc in np.sort(rng.uniform(19.5, 31.0, 260)):
        k = np.arange(int(0.012 * SR)) / SR
        s = rng.standard_normal(len(k)) * np.exp(-k / 0.002)
        add(s.astype(np.float32), tc, rng.uniform(0.05, 0.22), rng.uniform(-0.8, 0.8))
    # low boom when the fire starts
    k = np.arange(int(1.6 * SR)) / SR
    boom = np.sin(2 * np.pi * (70 - 30 * k) * k) * np.exp(-k / 0.45)
    add(boom.astype(np.float32), 19.9, 0.5)
    # soft chime on the slogan
    for f, dt_ in ((523.25, 0), (659.25, 0.12), (783.99, 0.24)):
        k = np.arange(int(2.2 * SR)) / SR
        add((np.sin(2 * np.pi * f * k) * np.exp(-k / 0.7)).astype(np.float32), 53.9 + dt_, 0.08)

    mix = np.stack([L, R], 1)
    mix = np.tanh(mix * 1.4)
    mix *= 0.89 / (np.abs(mix).max() + 1e-6)
    fo = int(0.8 * SR)
    mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    path = os.path.join(OUT, "_discover_audio.wav")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes((mix * 32767).astype("<i2").tobytes())
    return path


def main():
    audio = soundtrack()
    out = os.path.join(OUT, "discover.mp4")
    ff = subprocess.Popen([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", audio, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart", "-shortest", out,
    ], stdin=subprocess.PIPE)
    frames = int(DUR * FPS)
    for i in range(frames):
        t = i / FPS
        fr = render(t).convert("RGB")
        if abs(t - 23.5) < 0.5 / FPS:
            fr.save(os.path.join(OUT, "discover_poster.jpg"), quality=86)
        ff.stdin.write(fr.tobytes())
        if i % 150 == 0:
            print(f"frame {i}/{frames}", flush=True)
    ff.stdin.close()
    ff.wait()
    os.remove(audio)
    print("done", out, os.path.getsize(out) // 1024, "KB")


if __name__ == "__main__":
    if len(sys.argv) > 2:  # a few frames only: render_discover.py <folder> 33 37.5 …
        for x in sys.argv[2:]:
            render(float(x)).convert("RGB").save(os.path.join(sys.argv[1], f"f{x}.jpg"))
    else:
        main()
