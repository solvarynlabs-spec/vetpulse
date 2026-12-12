// Fire & farm-security detection.
//  - Camera: colour + texture fire model (vision page) and COCO-SSD objects (person / dog / vehicle).
//  - Collars: several animals of the same farm heating up, agitated and running the same way at once.
// Every detection becomes a farm-level alert ("farm:<id>") and, for fires, a FireEvent used by the evacuation plan.
import type { Alert, Farm, FireEvent } from '@/types';
import { thresholdsFor, uid, useApp, useLive } from '@/store';
import { translate } from '@/i18n';
import { k, tk } from './alerts';
import { notify } from './notify';
import { haversine } from './geo';
import type { FireResult, RawDetection, VisionResult } from './vision/bridge';

export const FIRE_THRESHOLD = 0.5;
export const isFire = (f?: FireResult | null) => !!f && f.score >= FIRE_THRESHOLD;

/** Relative variation of the fire area across consecutive frames: flames flicker, a red object does not. */
export function flicker(ratios: number[]) {
  const a = ratios.filter((r) => r > 0);
  if (a.length < 3) return 0;
  const d = a.slice(1).map((v, i) => v - a[i]);
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  const md = d.reduce((s, v) => s + v, 0) / d.length;
  const sd = Math.sqrt(d.reduce((s, v) => s + (v - md) ** 2, 0) / d.length);
  return sd / Math.max(1e-6, mean);
}

const EMOJI: Record<Alert['level'], string> = { critical: '🔴', watch: '🟠', normal: '🟢' };

/** Farm-level alert (no single animal): fire, intrusion, heatwave, epidemic… Returns false when de-duplicated. */
export function farmAlert(farm: Farm, param: Alert['param'], level: Alert['level'], message: string, evidence: string, action: string, extra: Partial<Alert> = {}) {
  const s = useApp.getState();
  const al: Alert = {
    id: uid('al'), animalId: `farm:${farm.id}`, farmId: farm.id, date: new Date().toISOString(), level, param, value: '—', message, evidence, action,
    read: false, source: 'real', ...extra,
  };
  if (!s.addAlert(al)) return false;
  const t = (key: string, p?: Record<string, string | number>) => translate(s.settings.lang, key, p);
  if (s.settings.notif.push && (level !== 'watch' || s.settings.notif.watch)) {
    notify(`${EMOJI[level]} ${farm.name} — ${t(`param.${param}`)}`, `${tk(t, message)} · ${t(action)}`, level, { alertId: al.id }, extra.photo);
  }
  return true;
}

/** Registers a fire and raises the critical alert (camera, stations or declared by hand). */
export function declareFire(farm: Farm, lat: number, lng: number, source: FireEvent['source'], score: number, photo?: string): FireEvent {
  const s = useApp.getState();
  const open = s.fires.find((f) => f.active && f.farmId === farm.id && haversine(f.lat, f.lng, lat, lng) < 400);
  const ev: FireEvent = open ?? { id: uid('fire'), farmId: farm.id, lat, lng, date: new Date().toISOString(), source, score, photo, active: true };
  if (!open) s.addFire(ev);
  farmAlert(farm, 'fire', 'critical', k('alert.msg.fire', { src: `@fire.src.${source}` }), k('alert.ev.fire', { s: Math.round(score * 100) }), 'alert.act.fire',
    { value: `${Math.round(score * 100)} %`, photo });
  return ev;
}

const NIGHT = (d = new Date()) => d.getHours() >= 21 || d.getHours() < 5;
const VEHICLES = ['car', 'truck', 'motorcycle', 'bus'];

export interface FrameAssessment {
  fire: boolean; fireScore: number; flicker: number;
  hazards: { kind: 'intrusion' | 'predator' | 'theft'; label: string; score: number; level: Alert['level'] }[];
}

/** Reads one camera analysis (and the previous fire ratios for the flicker check). */
export function assessFrame(r: VisionResult, prevRatios: number[] = [], now = new Date()): FrameAssessment {
  const night = NIGHT(now);
  const fl = flicker([...prevRatios, r.fire?.ratio ?? 0]);
  // a single photo is judged on colour + texture; on a live stream a steady red object (no flicker) is not a fire
  const steadyObject = prevRatios.length >= 3 && (r.fire?.ratio ?? 0) > 0 && fl < 0.05;
  const fire = isFire(r.fire) && !steadyObject;
  const hazards: FrameAssessment['hazards'] = [];
  for (const d of (r.detections ?? []) as RawDetection[]) {
    if (d.score < 0.5) continue;
    if (d.label === 'person' && night) hazards.push({ kind: 'intrusion', label: d.label, score: d.score, level: 'critical' });
    if (d.label === 'dog') hazards.push({ kind: 'predator', label: d.label, score: d.score, level: night ? 'critical' : 'watch' });
    if (VEHICLES.includes(d.label) && night) hazards.push({ kind: 'theft', label: d.label, score: d.score, level: 'watch' });
  }
  return { fire, fireScore: r.fire?.score ?? 0, flicker: fl, hazards };
}

/** Raises the alerts of a camera frame for the given farm. */
export function raiseFrameAlerts(farm: Farm, a: FrameAssessment, photo?: string) {
  if (a.fire) declareFire(farm, farm.lat, farm.lng, 'camera', a.fireScore, photo);
  for (const h of a.hazards) {
    farmAlert(farm, h.kind, h.level, k(`alert.msg.${h.kind}`, { o: `@cv.class.${h.label}` }), k('alert.ev.camera', { o: `@cv.class.${h.label}`, s: Math.round(h.score * 100) }),
      `alert.act.${h.kind}`, { value: `${Math.round(h.score * 100)} %`, photo });
  }
}

// ---------------------------------------------------------------- stations → possible fire
const lastHerdCheck: Record<string, number> = {};

/**
 * Herd-level inference: animals of one farm that heat up, are agitated and all move the same way
 * (mean resultant length R of their headings ≥ 0.7) are probably fleeing something — often a fire.
 * The fire is placed behind them, opposite to where they run.
 */
export function checkHerdForFire(farmId: string) {
  const now = Date.now();
  if (now - (lastHerdCheck[farmId] ?? 0) < 15000) return;
  lastHerdCheck[farmId] = now;
  const s = useApp.getState();
  const farm = s.farms.find((f) => f.id === farmId);
  if (!farm) return;
  const live = useLive.getState().buffer;
  const herd = s.animals.filter((a) => a.farmId === farmId && a.deviceId && !a.archived && (live[a.id]?.length ?? 0) >= 20);
  if (herd.length < 3) return;
  const signs: { ux: number; uy: number; lat: number; lng: number }[] = [];
  for (const a of herd) {
    const b = live[a.id];
    const recent = b.slice(-5);
    const older = b.slice(-20, -10);
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    const th = thresholdsFor(a, s.thresholds);
    const rise = mean(recent.map((r) => r.temp)) - mean(older.map((r) => r.temp));
    const agitated = mean(recent.map((r) => r.activity)) > 70;
    const hot = rise >= 0.4 || recent[recent.length - 1].temp > th.tempMax + 0.3;
    const p0 = older[0], p1 = recent[recent.length - 1];
    const dist = haversine(p0.lat, p0.lng, p1.lat, p1.lng);
    if (hot && agitated && dist > 15) {
      const ux = (p1.lng - p0.lng) * Math.cos((p0.lat * Math.PI) / 180), uy = p1.lat - p0.lat;
      const n = Math.hypot(ux, uy) || 1;
      signs.push({ ux: ux / n, uy: uy / n, lat: p0.lat, lng: p0.lng });
    }
  }
  if (signs.length < Math.max(3, Math.ceil(herd.length * 0.5))) return;
  const sx = signs.reduce((x, v) => x + v.ux, 0), sy = signs.reduce((x, v) => x + v.uy, 0);
  const R = Math.hypot(sx, sy) / signs.length;
  if (R < 0.7) return;
  const cLat = signs.reduce((x, v) => x + v.lat, 0) / signs.length, cLng = signs.reduce((x, v) => x + v.lng, 0) / signs.length;
  const back = 300 / 111320; // ~300 m behind the herd
  const fLat = cLat - (sy / Math.hypot(sx, sy)) * back;
  const fLng = cLng - (sx / Math.hypot(sx, sy)) * back / Math.cos((cLat * Math.PI) / 180);
  declareFire(farm, fLat, fLng, 'collars', Math.min(1, (signs.length / herd.length) * R));
}
