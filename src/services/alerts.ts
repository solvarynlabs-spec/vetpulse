import type { Alert, Animal, Geofence, Reading, Thresholds } from '@/types';
import { haversine, outsideBy } from './geo';
import { uid } from '@/store';

/** Alert texts are stored as "i18n.key|{json params}" so they follow the user's language. */
export const k = (key: string, params?: Record<string, string | number>) => (params ? `${key}|${JSON.stringify(params)}` : key);
export function tk(t: (k: string, p?: Record<string, string | number>) => string, s: string) {
  const i = s.indexOf('|');
  if (i < 0) return t(s);
  try {
    const params = JSON.parse(s.slice(i + 1)) as Record<string, string | number>;
    for (const key of Object.keys(params)) { const v = params[key]; if (typeof v === 'string' && v.startsWith('@')) params[key] = t(v.slice(1)); }
    return t(s.slice(0, i), params);
  } catch { return t(s.slice(0, i)); }
}

export function evaluateReading(a: Animal, r: Reading, th: Thresholds, fences: Geofence[], prev?: Reading): Alert[] {
  const out: Alert[] = [];
  const base = { id: '', animalId: a.id, date: new Date(r.t).toISOString(), read: false, source: r.source };
  const push = (x: Omit<Alert, keyof typeof base>) => out.push({ ...base, ...x, id: uid('al') });

  if (r.temp >= th.tempMax + 0.6) push({ level: 'critical', param: 'temp', value: `${r.temp.toFixed(1)} °C`, message: k('alert.msg.tempHigh', { v: r.temp.toFixed(1) }), evidence: k('alert.ev.temp', { v: r.temp.toFixed(1), max: th.tempMax }), action: 'alert.act.fever' });
  else if (r.temp > th.tempMax) push({ level: 'watch', param: 'temp', value: `${r.temp.toFixed(1)} °C`, message: k('alert.msg.tempHigh', { v: r.temp.toFixed(1) }), evidence: k('alert.ev.temp', { v: r.temp.toFixed(1), max: th.tempMax }), action: 'alert.act.recheck' });
  else if (!r.station && r.temp < th.tempMin - 0.5) push({ level: 'watch', param: 'temp', value: `${r.temp.toFixed(1)} °C`, message: k('alert.msg.tempLow', { v: r.temp.toFixed(1) }), evidence: k('alert.ev.tempLow', { v: r.temp.toFixed(1), min: th.tempMin }), action: 'alert.act.recheck' });

  if (r.hr > th.hrMax * 1.25) push({ level: 'critical', param: 'hr', value: `${r.hr} bpm`, message: k('alert.msg.hrHigh', { v: r.hr }), evidence: k('alert.ev.hr', { v: r.hr, max: th.hrMax }), action: 'alert.act.cardiac' });
  else if (r.hr > th.hrMax) push({ level: 'watch', param: 'hr', value: `${r.hr} bpm`, message: k('alert.msg.hrHigh', { v: r.hr }), evidence: k('alert.ev.hr', { v: r.hr, max: th.hrMax }), action: 'alert.act.calm' });
  else if (r.hr < th.hrMin * 0.85) push({ level: 'watch', param: 'hr', value: `${r.hr} bpm`, message: k('alert.msg.hrLow', { v: r.hr }), evidence: k('alert.ev.hrLow', { v: r.hr, min: th.hrMin }), action: 'alert.act.calm' });

  const asym = Math.abs(r.pressure[2] - r.pressure[3]) + Math.abs(r.pressure[0] - r.pressure[1]);
  if (asym > th.asymmetryMax) push({ level: asym > th.asymmetryMax * 1.5 ? 'critical' : 'watch', param: 'gait', value: `${asym.toFixed(1)} %`, message: k('alert.msg.gait'), evidence: k('alert.ev.gait', { v: asym.toFixed(1), max: th.asymmetryMax }), action: 'alert.act.hoof' });

  const h = new Date(r.t).getHours();
  if (!r.station && h >= 7 && h <= 19 && r.activity < th.activityMin * 0.6) push({ level: 'watch', param: 'activity', value: `${r.activity}`, message: k('alert.msg.activity'), evidence: k('alert.ev.activity', { v: r.activity, min: th.activityMin }), action: 'alert.act.observe' });

  for (const g of fences.filter((f) => f.active && f.farmId === a.farmId)) {
    const dist = outsideBy(g, { lat: r.lat, lng: r.lng });
    if (dist > 0) {
      const scale = g.shape === 'polygon' ? 60 : g.radiusM * 0.3;
      push({ level: dist > scale ? 'critical' : 'watch', param: 'geofence', value: `${Math.round(dist)} m`, message: k('alert.msg.fence', { z: g.name }), evidence: g.shape === 'polygon' ? k('alert.ev.fencePoly', { d: Math.round(dist) }) : k('alert.ev.fence', { d: Math.round(dist + g.radiusM), r: g.radiusM }), action: 'alert.act.fence' });
    }
  }
  // theft: fast movement in the middle of the night (animals rest at night; > 1.2 m/s ≈ being driven or loaded)
  if (prev && (h >= 23 || h < 5) && r.t > prev.t) {
    const v = haversine(prev.lat, prev.lng, r.lat, r.lng) / ((r.t - prev.t) / 1000);
    if (v > 1.2 && v < 40) push({ level: 'critical', param: 'theft', value: `${v.toFixed(1)} m/s`, message: k('alert.msg.theftNight'), evidence: k('alert.ev.theftNight', { v: v.toFixed(1) }), action: 'alert.act.theft' });
  }
  return out;
}
