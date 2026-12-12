"""Server computer vision with Ultralytics YOLOv8 (pretrained COCO weights: cow, sheep, horse…).

* Photos: detection boxes, species, posture estimate from the box geometry, image quality (OpenCV).
* Videos: frames sampled across the clip, animal tracked from frame to frame → movement speed
  in body lengths per second (gait / mobility indicator).
Set VP_YOLO_WEIGHTS to a fine-tuned model (e.g. lameness / body-condition) to replace the default.
"""
from __future__ import annotations

from typing import Any

import cv2
import numpy as np

from .fire import analyse_fire, flicker, is_fire

from .core import settings

_model = None
LIVESTOCK = {"cow", "sheep", "horse"}


def model():
    global _model
    if _model is None:
        from ultralytics import YOLO

        _model = YOLO(settings.yolo_weights or "yolov8n.pt")  # downloaded once, then cached
    return _model


def _quality(img: np.ndarray) -> tuple[int, int]:
    g = cv2.cvtColor(cv2.resize(img, (320, int(320 * img.shape[0] / img.shape[1]))), cv2.COLOR_BGR2GRAY)
    return int(g.mean()), int(cv2.Laplacian(g, cv2.CV_64F).var())


def _detect(img: np.ndarray) -> list[dict[str, Any]]:
    h, w = img.shape[:2]
    res = model().predict(img, verbose=False, conf=0.35)[0]
    out = []
    for (x1, y1, x2, y2), cls, conf in zip(res.boxes.xyxy.tolist(), res.boxes.cls.tolist(), res.boxes.conf.tolist()):
        out.append({"label": res.names[int(cls)], "score": round(float(conf), 3), "box": [x1 / w, y1 / h, (x2 - x1) / w, (y2 - y1) / h]})
    return out


MASK_LABELS = {"cow", "sheep", "horse", "dog", "person", "cat", "bird", "bear", "elephant", "zebra", "giraffe"}


def _masks(detections: list[dict[str, Any]]) -> list[list[float]]:
    """Boxes of animals/people: their fur or clothes must not be taken for flames."""
    return [d["box"] for d in detections if d["label"] in MASK_LABELS and d["score"] > 0.3]


def analyze(path: str, kind: str = "photo") -> dict[str, Any] | None:
    findings: list[dict[str, Any]] = []
    if kind == "video":
        cap = cv2.VideoCapture(path)
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frames, track, img, fire_ratios, fire_best = [], [], None, [], None
        for i in range(8):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int((i + 0.5) * n / 8))
            ok, fr = cap.read()
            if not ok:
                continue
            img = fr
            d = _detect(fr)
            frames.append(d)
            fa = analyse_fire(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB), _masks(d))
            fire_ratios.append(fa["ratio"])
            if fire_best is None or fa["score"] > fire_best["score"]:
                fire_best = fa
            best = max((x for x in d if x["label"] in LIVESTOCK), key=lambda x: x["score"], default=None)
            if best:
                track.append(((i + 0.5) * n / 8 / fps, best))
        cap.release()
        if img is None:
            return None
        detections = next((d for d in frames if any(x["label"] in LIVESTOCK for x in d)), frames[0] if frames else [])
        if len(track) >= 2:
            dist = sum(
                np.hypot((b[1]["box"][0] + b[1]["box"][2] / 2) - (a[1]["box"][0] + a[1]["box"][2] / 2), (b[1]["box"][1] + b[1]["box"][3] / 2) - (a[1]["box"][1] + a[1]["box"][3] / 2)) / max(1e-3, (a[1]["box"][2] + b[1]["box"][2]) / 2)
                for a, b in zip(track, track[1:])
            )
            speed = dist / max(0.1, track[-1][0] - track[0][0])
            findings.append({"title": "cv.f.gait", "detail": f"cv.f.gaitReal|{{\"v\":\"{speed:.2f}\",\"n\":{len(track)},\"f\":{len(frames)}}}", "level": "watch" if speed < 0.05 else "normal"})
        fire_res = dict(fire_best or {}, flicker=round(flicker(fire_ratios), 3))
    else:
        img = cv2.imread(path)
        if img is None:
            return None
        detections = _detect(img)
        fire_res = analyse_fire(cv2.cvtColor(img, cv2.COLOR_BGR2RGB), _masks(detections))

    stock = sorted([d for d in detections if d["label"] in LIVESTOCK], key=lambda d: -d["score"])
    if stock:
        m = stock[0]
        findings.insert(0, {"title": "cv.f.detect", "detail": f"cv.f.detected|{{\"label\":\"@cv.class.{m['label']}\",\"s\":{round(m['score'] * 100)},\"n\":{len(stock)}}}", "level": "normal"})
        ratio = (m["box"][2] * img.shape[1]) / max(1, m["box"][3] * img.shape[0])
        key = "cv.f.postureLying" if ratio > 2.1 and m["box"][3] < 0.45 else "cv.f.postureSide" if ratio > 1.15 else "cv.f.postureFront"
        findings.insert(1, {"title": "cv.f.posture", "detail": f"{key}|{{\"r\":\"{ratio:.2f}\"}}", "level": "watch" if key == "cv.f.postureLying" else "normal"})
    else:
        findings.insert(0, {"title": "cv.f.detect", "detail": "cv.f.noLivestock", "level": "watch"})
    if fire_res and is_fire(fire_res):
        findings.insert(0, {"title": "cv.f.fire", "detail": f"cv.f.fireD|{{\"s\":{round(fire_res['score'] * 100)},\"a\":\"{fire_res['ratio'] * 100:.1f}\"}}", "level": "critical"})
    elif fire_res and fire_res.get("smoke", 0) > 0.35 and fire_res.get("ratio", 0) > 0:
        findings.insert(0, {"title": "cv.f.smoke", "detail": f"cv.f.smokeD|{{\"a\":\"{fire_res['smoke'] * 100:.0f}\"}}", "level": "watch"})
    b, s = _quality(img)
    findings.append({"title": "cv.f.quality", "detail": f"cv.f.qualityD|{{\"b\":{b},\"s\":{s}}}", "level": "watch" if b < 45 or s < 120 else "normal"})
    return {"model": f"YOLOv8 · {settings.yolo_weights or 'yolov8n.pt (COCO)'} + fire colour/texture model", "detections": detections, "keypoints": [], "findings": findings,
            "fire": fire_res, "i18n": True}
