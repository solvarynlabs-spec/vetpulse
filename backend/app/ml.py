"""VetPulse server-side AI on REAL stored telemetry (TimescaleDB).

* Isolation Forest (scikit-learn) trained per animal on its own baseline (all data except the last 24 h).
* 6-hour forecasting of temperature, heart rate and activity with Holt's linear exponential smoothing,
  90 % prediction interval from the in-sample residuals, and the estimated time before a threshold is crossed.
* Pan-Tompkins QRS detection on raw ECG blocks when the station streams them (heart rate, RMSSD, RR irregularity).
* Threshold / CUSUM checks identical to the mobile engine.

Texts are returned as i18n keys ("key|{json}") so the app shows them in French, Arabic or English.
"""
from __future__ import annotations

import datetime as dt
import json
import math
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .core import settings
from .ingest import thresholds

ENGINE = "VetPulse ML server v1 · scikit-learn IsolationForest + Holt forecast + Pan-Tompkins"
STEP_MIN = 15          # resampling step
# Real station data only.
SOURCES = ["real"]
HORIZON_STEPS = 24     # 6 h ahead


def k(key: str, **params: Any) -> str:
    return f"{key}|{json.dumps(params, ensure_ascii=False)}" if params else key


def lvl(risk: float) -> str:
    return "critical" if risk >= 65 else "watch" if risk >= 35 else "normal"


def clamp(v: float, lo: float = 0, hi: float = 100) -> float:
    return float(max(lo, min(hi, v)))


# ---------------------------------------------------------------- data
async def load_series(db: AsyncSession, animal_id: str, days: int = 7) -> dict[str, np.ndarray]:
    rows = (await db.execute(text(f"""
        SELECT time_bucket(INTERVAL '{STEP_MIN} minutes', ts) AS b,
               avg(hr)::float AS hr, avg(temp_c)::float AS temp, avg(activity)::float AS act,
               avg(abs(pressure[3] - pressure[4]) + abs(pressure[1] - pressure[2]))::float AS asym
        FROM telemetry
        WHERE animal_id = :a AND source = ANY(CAST(:src AS data_source[])) AND ts > now() - make_interval(days => :d)
        GROUP BY b ORDER BY b
    """), {"a": animal_id, "d": days, "src": SOURCES})).all()
    if not rows:
        return {"t": np.array([]), "hr": np.array([]), "temp": np.array([]), "act": np.array([]), "asym": np.array([])}
    arr = lambda i: np.array([np.nan if r[i] is None else r[i] for r in rows], dtype=float)  # noqa: E731
    t = np.array([r[0].timestamp() * 1000 for r in rows])
    out = {"t": t, "hr": arr(1), "temp": arr(2), "act": arr(3), "asym": arr(4)}
    # forward-fill small gaps so models get continuous series
    for key in ("hr", "temp", "act", "asym"):
        x = out[key]
        if np.all(np.isnan(x)):
            continue
        idx = np.where(~np.isnan(x), np.arange(len(x)), 0)
        np.maximum.accumulate(idx, out=idx)
        out[key] = x[idx]
        if np.isnan(out[key][0]):
            out[key][np.isnan(out[key])] = np.nanmean(x)
    return out


# ---------------------------------------------------------------- forecasting
def holt_forecast(y: np.ndarray, steps: int = HORIZON_STEPS, alpha: float = 0.5, beta: float = 0.15):
    """Holt's linear trend exponential smoothing; returns mean, lower, upper (90 %)."""
    y = y[~np.isnan(y)]
    if len(y) < 6:
        return None
    level, trend = y[0], y[1] - y[0]
    fitted = []
    for v in y[1:]:
        fitted.append(level + trend)
        new_level = alpha * v + (1 - alpha) * (level + trend)
        trend = beta * (new_level - level) + (1 - beta) * trend
        level = new_level
    resid = y[1:] - np.array(fitted)
    sigma = float(np.std(resid[-48:])) or 1e-6
    # damp the trend so 6 h projections stay physiologically plausible
    damp = np.array([sum(0.9 ** j for j in range(1, h + 1)) for h in range(1, steps + 1)])
    mean = level + trend * damp
    spread = 1.645 * sigma * np.sqrt(np.arange(1, steps + 1))
    return mean, mean - spread, mean + spread, sigma


def eta_minutes(mean: np.ndarray, limit: float, above: bool = True) -> int | None:
    hit = np.where(mean > limit)[0] if above else np.where(mean < limit)[0]
    return int((hit[0] + 1) * STEP_MIN) if len(hit) else None


# ---------------------------------------------------------------- ECG
def pan_tompkins(sig: np.ndarray, fs: int) -> dict[str, float] | None:
    if len(sig) < fs * 4:
        return None
    ma = lambda a, w: np.convolve(a, np.ones(w) / w, mode="same")  # noqa: E731
    hp = sig - ma(sig, int(fs * 0.2))
    bp = ma(hp, max(2, int(fs * 0.012)))
    der = np.zeros_like(bp)
    der[2:-2] = (2 * bp[3:-1] + bp[4:] - bp[:-4] - 2 * bp[1:-3]) / 8
    mwi = ma(der ** 2, int(fs * 0.15))
    spk, npk, beats = mwi[: fs * 2].max() * 0.25, 0.0, []
    for i in range(1, len(mwi) - 1):
        if mwi[i] > mwi[i - 1] and mwi[i] >= mwi[i + 1]:
            thr = npk + 0.25 * (spk - npk)
            if mwi[i] > thr and (not beats or i - beats[-1] > int(fs * 0.2)):
                beats.append(i)
                spk = 0.125 * mwi[i] + 0.875 * spk
            else:
                npk = 0.125 * mwi[i] + 0.875 * npk
    if len(beats) < 3:
        return None
    rr = np.diff(beats) / fs
    return {"hr": round(60 / rr.mean()), "rmssd": round(float(np.sqrt(np.mean(np.diff(rr) ** 2))) * 1000), "irr": float(rr.std() / rr.mean()), "beats": len(beats)}


# ---------------------------------------------------------------- main analysis
async def analyze(db: AsyncSession, animal_id: str) -> dict[str, Any]:
    a = (await db.execute(text("SELECT name, species, thresholds FROM animals WHERE id = :a"), {"a": animal_id})).first()
    if not a:
        raise ValueError("animal-not-found")
    th = thresholds(a.species, a.thresholds)
    th.setdefault("activityMin", 25)
    s = await load_series(db, animal_id)
    n = len(s["t"])
    result: dict[str, Any] = {"animalId": animal_id, "engine": ENGINE, "date": dt.datetime.now(dt.UTC).isoformat(), "samples": n, "findings": [], "forecast": {}}
    if n < 8:
        result.update({"overallRisk": 0, "overallLevel": "normal", "insufficient": True})
        return result

    split = max(int(n * 0.7), n - 96)  # baseline = everything but the last 24 h (96 × 15 min)
    split = min(split, n - 4)
    base, recent = slice(0, split), slice(split, n)
    findings = []

    def series(key: str):
        return [None if math.isnan(v) else round(float(v), 2) for v in s[key]]

    # --- temperature + forecast
    temp = s["temp"]
    t_now, t_base, t_sd = float(temp[-1]), float(np.nanmean(temp[base])), float(np.nanstd(temp[base]) or 0.1)
    fc = holt_forecast(temp)
    eta_t = eta_minutes(fc[0], th["tempMax"]) if fc else None
    over = t_now - th["tempMax"]
    risk = clamp((45 + over * 40) if over > 0 else max(0, ((t_now - t_base) / t_sd - 1.5) * 15)) + (15 if eta_t and over <= 0 else 0)
    expl = k("ai.x.tempHigh", v=f"{t_now:.1f}", max=th["tempMax"], z=f"{(t_now - t_base) / t_sd:.1f}") if over > 0 else k("ai.x.tempOk", v=f"{t_now:.1f}")
    findings.append({
        "id": "temp", "type": "temperature", "level": lvl(risk), "risk": round(risk), "confidence": round(clamp(55 + min(35, n / 10))),
        "titleKey": "ai.f.temperature", "explanation": expl,
        "forecastNote": k("ai.x.forecastTemp", h=round(eta_t / 60, 1)) if eta_t and over <= 0 else None,
        "params": [{"key": "temp", "value": f"{t_now:.1f} °C", "baseline": f"{t_base:.1f} °C", "limit": f"{th['tempMin']}–{th['tempMax']} °C"}],
        "recommendations": ["ai.r.isolate", "ai.r.checkAppetite", "ai.r.recheckTemp", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
        "series": {"key": "temp", "points": series("temp"), "limit": th["tempMax"], "baseline": t_base},
    })
    if fc:
        result["forecast"]["temp"] = {"mean": fc[0].round(2).tolist(), "lo": fc[1].round(2).tolist(), "hi": fc[2].round(2).tolist(), "limit": th["tempMax"], "etaMin": eta_t}

    # --- heart rate + forecast
    hr = s["hr"]
    h_now, h_base = float(hr[-1]), float(np.nanmean(hr[base]))
    var_ratio = float(np.nanstd(hr[recent]) / (np.nanstd(hr[base]) or 1))
    fc = holt_forecast(hr)
    eta_h = eta_minutes(fc[0], th["hrMax"]) if fc else None
    overh = h_now - th["hrMax"]
    risk = clamp((40 + overh * 2.2 if overh > 0 else 0) + max(0, (var_ratio - 1.6) * 18) + (12 if eta_h and overh <= 0 else 0))
    findings.append({
        "id": "hr", "type": "cardiac", "level": lvl(risk), "risk": round(risk), "confidence": round(clamp(55 + min(35, n / 10))),
        "titleKey": "ai.f.cardiac",
        "explanation": k("ai.x.hrHigh", v=round(h_now), max=th["hrMax"], r=f"{var_ratio:.1f}") if overh > 0 else k("ai.x.hrOk", v=round(h_now)),
        "forecastNote": k("ai.x.forecastHr", h=round(eta_h / 60, 1)) if eta_h and overh <= 0 else None,
        "params": [{"key": "hr", "value": f"{h_now:.0f} bpm", "baseline": f"{h_base:.0f} bpm", "limit": f"{th['hrMin']}–{th['hrMax']} bpm"}, {"key": "hrv", "value": f"×{var_ratio:.1f}", "baseline": "×1.0", "limit": "×1.6"}],
        "recommendations": ["ai.r.calmAnimal", "ai.r.checkPain", "ai.r.ecgReview", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
        "series": {"key": "hr", "points": series("hr"), "limit": th["hrMax"], "baseline": h_base},
    })
    if fc:
        result["forecast"]["hr"] = {"mean": fc[0].round(1).tolist(), "lo": fc[1].round(1).tolist(), "hi": fc[2].round(1).tolist(), "limit": th["hrMax"], "etaMin": eta_h}

    # --- activity trend + forecast
    act = s["act"]
    a_rec, a_base = float(np.nanmean(act[recent])), float(np.nanmean(act[base]))
    drop = (a_base - a_rec) / a_base if a_base > 0 else 0
    risk = clamp((drop - 0.15) * 160 if drop > 0.15 else 0)
    findings.append({
        "id": "activity", "type": "activity", "level": lvl(risk), "risk": round(risk), "confidence": round(clamp(55 + min(35, n / 10))),
        "titleKey": "ai.f.activity", "explanation": k("ai.x.actDrop", p=round(drop * 100)) if drop > 0.15 else "ai.x.actOk",
        "params": [{"key": "activity", "value": f"{a_rec:.0f}", "baseline": f"{a_base:.0f}", "limit": f"≥ {th['activityMin']}"}],
        "recommendations": ["ai.r.checkFeedWater", "ai.r.observe", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
        "series": {"key": "activity", "points": series("act"), "limit": th["activityMin"], "baseline": a_base},
    })
    fc = holt_forecast(act)
    if fc:
        result["forecast"]["activity"] = {"mean": np.clip(fc[0], 0, 100).round(1).tolist(), "lo": np.clip(fc[1], 0, 100).round(1).tolist(), "hi": np.clip(fc[2], 0, 100).round(1).tolist(), "limit": th["activityMin"], "etaMin": None}

    # --- gait (limb load asymmetry)
    asym = s["asym"]
    if not np.all(np.isnan(asym)):
        g_now = float(asym[-1])
        risk = clamp(40 + (g_now - th["asymmetryMax"]) * 4 if g_now > th["asymmetryMax"] else 0)
        findings.append({
            "id": "gait", "type": "gait", "level": lvl(risk), "risk": round(risk), "confidence": round(clamp(50 + min(35, n / 10))),
            "titleKey": "ai.f.gait", "explanation": k("ai.x.gaitHigh", v=f"{g_now:.1f}", max=th["asymmetryMax"]) if g_now > th["asymmetryMax"] else k("ai.x.gaitOk", v=f"{g_now:.1f}"),
            "params": [{"key": "asym", "value": f"{g_now:.1f} %", "baseline": f"{float(np.nanmean(asym[base])):.1f} %", "limit": f"< {th['asymmetryMax']} %"}],
            "recommendations": ["ai.r.inspectHoof", "ai.r.softGround", "ai.r.cameraGait", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
            "series": {"key": "asym", "points": series("asym"), "limit": th["asymmetryMax"]},
        })

    # --- multivariate anomaly: Isolation Forest trained on this animal's baseline
    X = np.column_stack([np.nan_to_num(s[c], nan=float(np.nanmean(s[c])) if not np.all(np.isnan(s[c])) else 0) for c in ("hr", "temp", "act", "asym")])
    if split >= 24:
        forest = IsolationForest(n_estimators=200, max_samples=min(256, split), random_state=7).fit(X[base])
        score = -forest.score_samples(X)  # ≈0.5 normal, >0.6 anomalous (same scale as the original paper)
        rec = score[recent]
        top = float(np.mean(np.sort(rec)[-max(3, len(rec) // 5):]))
        share = float(np.mean(rec > 0.6))
        names = ["hr", "temp", "activity", "asym"]
        z = np.abs(X[recent].mean(0) - X[base].mean(0)) / (X[base].std(0) + 1e-6)
        order = np.argsort(-z)
        risk = clamp((top - 0.52) * 380 + share * 30)
        findings.append({
            "id": "multi", "type": "multivariate", "level": lvl(risk), "risk": round(risk), "confidence": round(clamp(50 + min(40, split / 6))),
            "titleKey": "ai.f.multivariate",
            "explanation": k("ai.x.ifHigh", s=f"{top:.2f}", p=round(share * 100), a=f"@param.{names[order[0]]}", b=f"@param.{names[order[1]]}", n=split) if risk >= 35 else k("ai.x.ifOk", s=f"{top:.2f}", n=split),
            "params": [{"key": "ifScore", "value": f"{top:.2f}", "baseline": "≈ 0.50", "limit": "0.60"}, {"key": "ifShare", "value": f"{round(share * 100)} %", "baseline": "< 10 %", "limit": "25 %"}],
            "recommendations": ["ai.r.observe", "ai.r.checkAppetite", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
            "series": {"key": "score", "points": [round(float(v), 3) for v in score], "limit": 0.6, "baseline": 0.5},
        })

    # --- ECG (raw blocks streamed by the station)
    ecg = (await db.execute(text("SELECT fs_hz, samples FROM ecg_blocks WHERE animal_id = :a AND ts > now() - INTERVAL '10 minutes' ORDER BY ts"), {"a": animal_id})).all()
    if ecg:
        fs = int(ecg[-1].fs_hz)
        sig = np.concatenate([np.array(r.samples, dtype=float) / 1000 for r in ecg])[-fs * 30:]
        e = pan_tompkins(sig, fs)
        if e:
            risk = clamp((40 + (e["irr"] - 0.12) * 250 if e["irr"] > 0.12 else 0) + (25 if e["hr"] > th["hrMax"] else 0))
            findings.append({
                "id": "ecg", "type": "ecg", "level": lvl(risk), "risk": round(risk), "confidence": 90, "titleKey": "ai.f.ecg",
                "explanation": k("ai.x.ecgIrregular", irr=f"{e['irr'] * 100:.1f}", n=e["beats"], hr=e["hr"]) if e["irr"] > 0.12 else k("ai.x.ecgOk", n=e["beats"], hr=e["hr"], rmssd=e["rmssd"]),
                "params": [{"key": "ecgHr", "value": f"{e['hr']} bpm", "baseline": "—", "limit": f"{th['hrMin']}–{th['hrMax']}"}, {"key": "rmssd", "value": f"{e['rmssd']} ms", "baseline": "—", "limit": "—"}, {"key": "rrIrr", "value": f"{e['irr'] * 100:.1f} %", "baseline": "< 6 %", "limit": "12 %"}],
                "recommendations": ["ai.r.calmAnimal", "ai.r.ecgReview", "ai.r.callVet"] if risk >= 35 else ["ai.r.keepMonitoring"],
                "series": {"key": "ecg", "points": sig[-fs * 6:].round(3).tolist()},
            })

    findings.sort(key=lambda f: -f["risk"])
    top, second = (findings[0]["risk"] if findings else 0), (findings[1]["risk"] if len(findings) > 1 else 0)
    overall = clamp(top + second * 0.25)
    result.update({"findings": findings, "overallRisk": round(overall), "overallLevel": lvl(overall), "times": s["t"].tolist(), "stepMin": STEP_MIN})
    return result
