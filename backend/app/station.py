"""Measurement station (ESP32-C3 + ESP32-CAM): its /info JSON -> telemetry row and ECG block (pure functions, no I/O).

The station has no accelerometer and measures ONE pressure for the whole plate, so activity and the
per-limb load stay empty instead of being invented. The MLX90614 reads the SKIN by infrared, which is
lower than the rectal temperature: it is only kept when it can be an animal (an empty plate reads the ground).
"""
from __future__ import annotations

import math
from typing import Any

SKIN_MIN_C, SKIN_MAX_C = 28.0, 45.0
MAX_ECG = 4000


def is_station(p: dict[str, Any]) -> bool:
    return isinstance(p.get("sensors"), dict)


def _d(x: Any) -> dict[str, Any]:
    return x if isinstance(x, dict) else {}


def _num(x: Any, lo: float, hi: float) -> float | None:
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or not lo <= x <= hi:
        return None
    return float(x)


def station_to_reading(p: dict[str, Any]) -> dict[str, Any]:
    s = _d(p.get("sensors"))
    ecg, gps = _d(s.get("ad8232")), _d(s.get("gps"))
    hr = _num(_d(ecg.get("rhythm")).get("heart_rate_bpm"), 15, 300) if ecg.get("signal_quality") == "good" else None
    mlx = _d(s.get("mlx90614"))
    temp = _num(mlx.get("object_c"), SKIN_MIN_C, SKIN_MAX_C) if mlx.get("status") == "ok" else None
    fix = gps.get("valid") is True
    lat, lng = (_num(gps.get("latitude"), -90, 90), _num(gps.get("longitude"), -180, 180)) if fix else (None, None)
    bat = _num(_d(s.get("battery")).get("percent"), 0, 100)
    return {"hr": round(hr) if hr is not None else None, "temp_c": temp, "lat": lat if lng is not None else None,
            "lng": lng if lat is not None else None, "battery": round(bat) if bat is not None else None}


def station_ecg(p: dict[str, Any]) -> tuple[int, list[int]] | None:
    """(sampling rate, samples in uV), or None when the electrodes were not giving a usable signal."""
    ecg = _d(_d(p.get("sensors")).get("ad8232"))
    rec = _d(ecg.get("recording"))
    mv, fs = rec.get("ecg_mv"), _num(rec.get("sample_rate_hz"), 25, 1000)
    if ecg.get("signal_quality") != "good" or not isinstance(mv, list) or len(mv) < 100 or fs is None:
        return None
    out = [_num(v, -30, 30) for v in mv[-MAX_ECG:]]
    return None if None in out else (round(fs), [round(v * 1000) for v in out if v is not None])
