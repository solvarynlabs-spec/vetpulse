// VetPulse Intelligence — decision-support analysis.
// The current engine is a transparent statistical rules engine (z-scores against the animal's own
// baseline + species thresholds). It is NOT a validated diagnostic model. A trained model
// (TensorFlow Lite on device, or PyTorch on the FastAPI server) can be plugged in through `AiEngine`.
import type { Animal, Level, Reading, Thresholds } from '@/types';
/** one point of an animal's history (from the readings received from its station) */
export interface PhysioPoint { t: number; hr: number; temp: number; activity: number; rest: number; asym: number; steps: number }
import { IsolationForest, cusumDown, cusumUp, panTompkins } from './ml';

export type FindingType = 'temperature' | 'cardiac' | 'gait' | 'activity' | 'behavior' | 'ecg' | 'multivariate';
export interface Finding {
  id: string;
  type: FindingType;
  level: Level;
  risk: number; // 0..100
  confidence: number; // 0..100
  titleKey: string;
  params: { key: string; value: string; baseline: string; limit: string }[];
  explanation: string; // already localized by caller via t()
  recommendations: string[];
  series: { key: 'hr' | 'temp' | 'activity' | 'asym' | 'rest' | 'ecg' | 'score'; points: number[]; limit?: number; baseline?: number };
}
export interface Analysis {
  animalId: string;
  date: string;
  engine: string;
  overallRisk: number;
  overallLevel: Level;
  findings: Finding[];
}

export interface AiEngine {
  id: string;
  analyze(input: { animal: Animal; thresholds: Thresholds; history: PhysioPoint[]; latest?: Reading; ecg?: { samples: number[]; fs: number } }, t: (k: string, p?: Record<string, string | number>) => string): Analysis;
}

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a: number[]) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2))) || 1e-6;
};
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const lvl = (risk: number): Level => (risk >= 65 ? 'critical' : risk >= 35 ? 'watch' : 'normal');
const f1 = (n: number) => n.toFixed(1);

export const ML_ENGINE_ID = 'VetPulse ML v1 · Isolation Forest + Pan-Tompkins + CUSUM';

export const rulesEngine: AiEngine = {
  id: ML_ENGINE_ID,
  analyze({ animal, thresholds: th, history, latest, ecg }, t) {
    const n = history.length;
    const recent = history.slice(Math.floor(n * (6 / 7))); // last 24h of a 7-day window
    const base = history.slice(0, Math.floor(n * (6 / 7)));
    const conf = (extra = 0) => clamp(55 + Math.min(30, n / 8) + extra);
    const findings: Finding[] = [];

    // --- Temperature ---
    const tempNow = latest?.temp ?? recent[recent.length - 1]?.temp ?? 0;
    const tBase = mean(base.map((p) => p.temp));
    const tZ = (tempNow - tBase) / std(base.map((p) => p.temp));
    const overT = tempNow - th.tempMax;
    const underT = latest?.station ? 0 : th.tempMin - tempNow; // skin is always cooler than the rectal range
    const tSd = std(base.map((p) => p.temp));
    const tDrift = cusumUp(recent.map((p) => p.temp), tBase, tSd);
    const tRisk = clamp((overT > 0 ? 45 + overT * 40 : underT > 0 ? 40 + underT * 40 : Math.max(0, (tZ - 1.5) * 15)) + (tDrift >= 0 ? 8 : 0));
    const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const driftTxt = tDrift >= 0 && recent[tDrift] ? ' ' + t('ai.x.cusum', { h: hhmm(recent[tDrift].t) }) : '';
    findings.push({
      id: 'temp', type: 'temperature', level: lvl(tRisk), risk: Math.round(tRisk), confidence: Math.round(conf(5)),
      titleKey: 'ai.f.temperature',
      params: [{ key: 'temp', value: `${f1(tempNow)} °C`, baseline: `${f1(tBase)} °C`, limit: `${th.tempMin}–${th.tempMax} °C` }],
      explanation: (overT > 0 ? t('ai.x.tempHigh', { v: f1(tempNow), max: th.tempMax, z: f1(tZ) }) : underT > 0 ? t('ai.x.tempLow', { v: f1(tempNow), min: th.tempMin }) : t('ai.x.tempOk', { v: f1(tempNow) })) + driftTxt,
      recommendations: overT > 0 ? [t('ai.r.isolate'), t('ai.r.checkAppetite'), t('ai.r.recheckTemp'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
      series: { key: 'temp', points: history.map((p) => p.temp), limit: th.tempMax, baseline: tBase },
    });

    // --- Cardiac ---
    const hrNow = latest?.hr ?? recent[recent.length - 1]?.hr ?? 0;
    const hrRecent = recent.map((p) => p.hr);
    const hrBase = mean(base.map((p) => p.hr));
    const varRatio = std(hrRecent) / std(base.map((p) => p.hr));
    const overH = hrNow - th.hrMax;
    const hRisk = clamp((overH > 0 ? 40 + overH * 2.2 : hrNow < th.hrMin ? 40 + (th.hrMin - hrNow) * 2.5 : 0) + Math.max(0, (varRatio - 1.6) * 18));
    findings.push({
      id: 'hr', type: 'cardiac', level: lvl(hRisk), risk: Math.round(hRisk), confidence: Math.round(conf(animal.deviceId ? 0 : -25)),
      titleKey: 'ai.f.cardiac',
      params: [
        { key: 'hr', value: `${hrNow} bpm`, baseline: `${Math.round(hrBase)} bpm`, limit: `${th.hrMin}–${th.hrMax} bpm` },
        { key: 'hrv', value: `×${f1(varRatio)}`, baseline: '×1.0', limit: '×1.6' },
      ],
      explanation: overH > 0 ? t('ai.x.hrHigh', { v: hrNow, max: th.hrMax, r: f1(varRatio) }) : hrNow < th.hrMin ? t('ai.x.hrLow', { v: hrNow, min: th.hrMin }) : t('ai.x.hrOk', { v: hrNow }),
      recommendations: hRisk >= 35 ? [t('ai.r.calmAnimal'), t('ai.r.checkPain'), t('ai.r.ecgReview'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
      series: { key: 'hr', points: history.map((p) => p.hr), limit: th.hrMax, baseline: hrBase },
    });

    // --- Gait / lameness (limb load asymmetry) ---
    const asymNow = latest ? Math.abs(latest.pressure[2] - latest.pressure[3]) + Math.abs(latest.pressure[0] - latest.pressure[1]) : recent[recent.length - 1]?.asym ?? 0;
    const asymBase = mean(base.map((p) => p.asym));
    const gRisk = clamp(asymNow > th.asymmetryMax ? 40 + (asymNow - th.asymmetryMax) * 4 : Math.max(0, (asymNow - asymBase) * 3));
    findings.push({
      id: 'gait', type: 'gait', level: lvl(gRisk), risk: Math.round(gRisk), confidence: Math.round(conf(-5)),
      titleKey: 'ai.f.gait',
      params: [{ key: 'asym', value: `${f1(asymNow)} %`, baseline: `${f1(asymBase)} %`, limit: `< ${th.asymmetryMax} %` }],
      explanation: asymNow > th.asymmetryMax ? t('ai.x.gaitHigh', { v: f1(asymNow), max: th.asymmetryMax }) : t('ai.x.gaitOk', { v: f1(asymNow) }),
      recommendations: gRisk >= 35 ? [t('ai.r.inspectHoof'), t('ai.r.softGround'), t('ai.r.cameraGait'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
      series: { key: 'asym', points: history.map((p) => p.asym), limit: th.asymmetryMax, baseline: asymBase },
    });

    // --- Activity change ---
    const aRecent = mean(recent.map((p) => p.activity));
    const aBase = mean(base.map((p) => p.activity));
    const drop = aBase > 0 ? (aBase - aRecent) / aBase : 0;
    const aRisk = clamp(drop > 0.15 ? (drop - 0.15) * 160 : 0);
    findings.push({
      id: 'activity', type: 'activity', level: lvl(aRisk), risk: Math.round(aRisk), confidence: Math.round(conf()),
      titleKey: 'ai.f.activity',
      params: [{ key: 'activity', value: `${Math.round(aRecent)}`, baseline: `${Math.round(aBase)}`, limit: `≥ ${th.activityMin}` }],
      explanation: drop > 0.15 ? t('ai.x.actDrop', { p: Math.round(drop * 100) }) : t('ai.x.actOk'),
      recommendations: aRisk >= 35 ? [t('ai.r.checkFeedWater'), t('ai.r.observe'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
      series: { key: 'activity', points: history.map((p) => p.activity), limit: th.activityMin, baseline: aBase },
    });

    // --- Behaviour (rest pattern vs baseline) ---
    const rRecent = mean(recent.map((p) => p.rest));
    const rBase = mean(base.map((p) => p.rest));
    const rZ = (rRecent - rBase) / std(base.map((p) => p.rest));
    const bRisk = clamp(Math.abs(rZ) > 1.2 ? (Math.abs(rZ) - 1.2) * 30 : 0);
    findings.push({
      id: 'behavior', type: 'behavior', level: lvl(bRisk), risk: Math.round(bRisk), confidence: Math.round(conf(-10)),
      titleKey: 'ai.f.behavior',
      params: [{ key: 'rest', value: `${Math.round(rRecent)} %`, baseline: `${Math.round(rBase)} %`, limit: 'z < 1.2' }],
      explanation: Math.abs(rZ) > 1.2 ? t('ai.x.behUnusual', { z: f1(rZ) }) : t('ai.x.behOk'),
      recommendations: bRisk >= 35 ? [t('ai.r.observe'), t('ai.r.cameraBehavior')] : [t('ai.r.keepMonitoring')],
      series: { key: 'rest', points: history.map((p) => p.rest), baseline: rBase },
    });

    // --- Activity drop onset (CUSUM) ---
    const aDrift = cusumDown(recent.map((p) => p.activity), mean(base.map((p) => p.activity)), std(base.map((p) => p.activity)));
    const actF = findings.find((f) => f.id === 'activity');
    if (actF && aDrift >= 0 && recent[aDrift]) actF.explanation += ' ' + t('ai.x.cusumAct', { h: hhmm(recent[aDrift].t) });

    // --- ECG: Pan-Tompkins QRS detection on the raw signal ---
    if (ecg && ecg.samples.length > ecg.fs * 4) {
      const e = panTompkins(ecg.samples, ecg.fs);
      const irr = e.irregularity;
      const eRisk = clamp((irr > 0.12 ? 40 + (irr - 0.12) * 250 : 0) + (e.hr > th.hrMax ? 25 + (e.hr - th.hrMax) * 1.5 : e.hr && e.hr < th.hrMin ? 25 : 0));
      findings.push({
        id: 'ecg', type: 'ecg', level: lvl(eRisk), risk: Math.round(eRisk), confidence: Math.round(clamp(40 + e.quality * 55)),
        titleKey: 'ai.f.ecg',
        params: [
          { key: 'ecgHr', value: `${e.hr} bpm`, baseline: `${Math.round(hrBase)} bpm`, limit: `${th.hrMin}–${th.hrMax}` },
          { key: 'rmssd', value: `${e.rmssd} ms`, baseline: '—', limit: '—' },
          { key: 'rrIrr', value: `${(irr * 100).toFixed(1)} %`, baseline: '< 6 %', limit: '12 %' },
          { key: 'beats', value: `${e.beats.length}`, baseline: '—', limit: '—' },
        ],
        explanation: irr > 0.12 ? t('ai.x.ecgIrregular', { irr: (irr * 100).toFixed(1), n: e.beats.length, hr: e.hr }) : t('ai.x.ecgOk', { n: e.beats.length, hr: e.hr, rmssd: e.rmssd }),
        recommendations: eRisk >= 35 ? [t('ai.r.calmAnimal'), t('ai.r.ecgReview'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
        series: { key: 'ecg', points: ecg.samples.slice(-ecg.fs * 6) },
      });
    }

    // --- Multivariate anomaly: Isolation Forest trained on THIS animal's own baseline ---
    const feats = (p: PhysioPoint) => [p.hr, p.temp, p.activity, p.asym, p.rest];
    if (base.length >= 24 && recent.length >= 4) {
      const seed = [...animal.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      const forest = new IsolationForest(100, 64, seed).fit(base.map(feats));
      const scores = history.map((p) => forest.score(feats(p)));
      const recentScores = scores.slice(base.length);
      const ranked = [...recentScores].sort((a, b) => b - a);
      const top = mean(ranked.slice(0, Math.max(3, Math.round(ranked.length * 0.2))));
      const share = recentScores.filter((x) => x > 0.6).length / recentScores.length;
      const names = ['hr', 'temp', 'activity', 'asym', 'rest'];
      const shifts = names
        .map((k, j) => ({ k, z: Math.abs(mean(recent.map((p) => feats(p)[j])) - mean(base.map((p) => feats(p)[j]))) / std(base.map((p) => feats(p)[j])) }))
        .sort((a, b) => b.z - a.z);
      const mRisk = clamp((top - 0.52) * 380 + share * 30);
      findings.push({
        id: 'multi', type: 'multivariate', level: lvl(mRisk), risk: Math.round(mRisk), confidence: Math.round(clamp(50 + Math.min(40, base.length / 4))),
        titleKey: 'ai.f.multivariate',
        params: [
          { key: 'ifScore', value: top.toFixed(2), baseline: '≈ 0.50', limit: '0.60' },
          { key: 'ifShare', value: `${Math.round(share * 100)} %`, baseline: '< 10 %', limit: '25 %' },
          { key: shifts[0].k, value: `${shifts[0].z.toFixed(1)} σ`, baseline: '0 σ', limit: '2 σ' },
          { key: shifts[1].k, value: `${shifts[1].z.toFixed(1)} σ`, baseline: '0 σ', limit: '2 σ' },
        ],
        explanation: mRisk >= 35
          ? t('ai.x.ifHigh', { s: top.toFixed(2), p: Math.round(share * 100), a: t(`param.${shifts[0].k}`), b: t(`param.${shifts[1].k}`), n: base.length })
          : t('ai.x.ifOk', { s: top.toFixed(2), n: base.length }),
        recommendations: mRisk >= 35 ? [t('ai.r.observe'), t('ai.r.checkAppetite'), t('ai.r.callVet')] : [t('ai.r.keepMonitoring')],
        series: { key: 'score', points: scores, limit: 0.6, baseline: 0.5 },
      });
    }

    // the station measures neither gait nor activity: give no opinion on them
    if (latest?.station) findings.splice(0, findings.length, ...findings.filter((f) => !['gait', 'activity', 'behavior'].includes(f.id)));
    findings.sort((a, b) => b.risk - a.risk);
    const top = findings[0]?.risk ?? 0;
    const second = findings[1]?.risk ?? 0;
    const overall = Math.round(clamp(top + second * 0.25));
    return {
      animalId: animal.id,
      date: new Date().toISOString(),
      engine: this.id,
      overallRisk: overall,
      overallLevel: lvl(overall),
      findings,
    };
  },
};

export function analyzeAnimal(animal: Animal, th: Thresholds, latest: Reading | undefined, t: (k: string, p?: Record<string, string | number>) => string, buffer: Reading[] = [], ecg?: { samples: number[]; fs: number }): Analysis {
  // only the readings actually received from the station; the ECG strip (8 s @ 125 Hz) when the station has sent one
  const history: PhysioPoint[] = buffer.map((r) => ({ t: r.t, hr: r.hr, temp: r.temp, activity: r.activity, rest: 100 - r.activity, steps: r.steps, asym: Math.abs(r.pressure[2] - r.pressure[3]) + Math.abs(r.pressure[0] - r.pressure[1]) }));
  return rulesEngine.analyze({ animal, thresholds: th, history, latest, ecg }, t);
}
