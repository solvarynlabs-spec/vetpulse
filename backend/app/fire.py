"""Fire and smoke detection on images — colour + texture model of the literature, no training data needed.

Candidate fire pixels must satisfy BOTH:
  - RGB rule (Chen, Wu & Chiou, ICIP 2004): R > R_T, R >= G > B, saturation >= (255 - R) * S_T / R_T
  - YCbCr rule (Celik & Demirel, Fire Safety Journal 2009): Y > Cb, Cr > Cb, |Cr - Cb| >= tau,
    Y > mean(Y), Cb < mean(Cb), Cr > mean(Cr)
Then two checks remove the usual false alarms:
  - pixels inside detected animals/people (YOLO / COCO-SSD boxes) are ignored: brown or red fur is not fire;
  - flames are textured and have a bright yellow-white core, a sunset sky is a smooth gradient.
Smoke pixels (low-saturation greys) are supporting evidence only. For a video / live stream, flames also
flicker: the fire area varies from frame to frame. The same model runs in the app (visionHtml.ts).
"""
from __future__ import annotations

import numpy as np

R_T, S_T, TAU = 150, 55, 40


def analyse_fire(rgb: np.ndarray, exclude: list[list[float]] | None = None) -> dict:
    """rgb: HxWx3 uint8. exclude: normalised [x, y, w, h] boxes of detected animals/people.
    Returns ratio, core share, texture, smoke ratio, score (0..1) and the fire bbox (normalised)."""
    h, w = rgb.shape[:2]
    step = max(1, int(max(h, w) / 220))
    img = rgb[::step, ::step].astype(np.float32)
    hh, ww = img.shape[:2]
    R, G, B = img[..., 0], img[..., 1], img[..., 2]
    mx, mn = img.max(axis=2), img.min(axis=2)
    S = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1) * 100, 0)
    Y = 0.257 * R + 0.504 * G + 0.098 * B + 16
    Cb = -0.148 * R - 0.291 * G + 0.439 * B + 128
    Cr = 0.439 * R - 0.368 * G - 0.071 * B + 128
    rgb_rule = (R > R_T) & (R >= G) & (G > B) & (S >= (255 - R) * S_T / R_T)
    ycc_rule = (Y > Cb) & (Cr > Cb) & (np.abs(Cr - Cb) >= TAU) & (Y > Y.mean()) & (Cb < Cb.mean()) & (Cr > Cr.mean())
    fire = rgb_rule & ycc_rule
    for x, y, bw, bh in exclude or []:
        mx_, my_ = bw * 0.1, bh * 0.1  # boxes are a little tight: widen them by 10 %
        fire[max(0, int((y - my_) * hh)):int((y + bh + my_) * hh) + 1, max(0, int((x - mx_) * ww)):int((x + bw + mx_) * ww) + 1] = False
    # texture: mean gradient magnitude of the luminance on fire pixels (flames are irregular, skies are smooth)
    gy, gx = np.gradient(Y)
    grad = np.hypot(gx, gy)
    core = fire & (R > 240) & (G > 150)          # bright yellow-white heart of the flames
    I = (R + G + B) / 3
    smoke = (S < 18) & (np.abs(R - G) < 18) & (np.abs(G - B) < 22) & (I > 110) & (I < 235)
    n = fire.size
    nf = int(fire.sum())
    ratio = nf / n
    core_share = float(core.sum() / max(1, nf))
    texture = float(grad[fire].mean()) if nf else 0.0
    smoke_ratio = float(smoke.sum() / n)
    # night scene (dark almost everywhere): distant fires are small orange glows without a white core
    night = float(Y.mean()) < 60 and float(np.percentile(Y, 90)) < 150
    k_ratio, core_need = (0.003, 0.03) if night else (0.02, 0.15)
    score = (1 - np.exp(-ratio / k_ratio)) * min(1.0, core_share / core_need) * min(1.0, texture / 9.0)
    if nf:
        score = min(1.0, score + 0.12 * min(1.0, smoke_ratio / 0.2))
    box = None
    if nf:
        ys, xs = np.nonzero(fire)
        y0, y1 = np.percentile(ys, [2, 98])
        x0, x1 = np.percentile(xs, [2, 98])
        box = [float(x0 / ww), float(y0 / hh), float((x1 - x0) / ww), float((y1 - y0) / hh)]
    return {"night": night, "ratio": round(ratio, 4), "core": round(core_share, 3), "texture": round(texture, 2), "smoke": round(smoke_ratio, 4),
            "score": round(float(score), 3), "box": box}


def flicker(ratios: list[float]) -> float:
    """Relative variation of the fire area across frames (flames flicker, a red object does not)."""
    a = np.array([r for r in ratios if r > 0])
    if len(a) < 3:
        return 0.0
    return float(np.std(np.diff(a)) / max(1e-6, a.mean()))


def is_fire(r: dict) -> bool:
    return r["score"] >= 0.5
