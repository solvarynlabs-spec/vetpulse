// Reproduction monitoring from the station data.
//  - Heat (oestrus): activity rises to ~1.5–2× the animal's own level at the same hours of the previous days
//    (pedometry principle used by commercial activity meters). Best insemination time: 12–18 h after onset in cattle
//    ("AM/PM rule"), 12–24 h in small ruminants.
//  - Calving / lambing: body temperature drops ~0.3–0.6 °C 12–24 h before birth (well documented in cattle and ewes).
import type { Animal } from '@/types';
import { fetchHistory } from './api';

export interface SeriesPoint { t: number; activity: number; temp: number }
export interface EstrusResult { state: 'n/a' | 'insufficient' | 'none' | 'heat'; ratio: number; onset?: number; windowStart?: number; windowEnd?: number; hourly: { t: number; ratio: number }[] }
export interface CalvingResult { state: 'n/a' | 'insufficient' | 'notYet' | 'watch' | 'imminent'; drop: number; daysTo?: number; expected?: string }

const H = 3.6e6;

function hourly(series: SeriesPoint[]) {
  const bins = new Map<number, { a: number; t: number; n: number }>();
  for (const p of series) {
    const k = Math.floor(p.t / H);
    const b = bins.get(k) ?? { a: 0, t: 0, n: 0 };
    b.a += p.activity; b.t += p.temp; b.n++;
    bins.set(k, b);
  }
  return [...bins.entries()].sort((x, y) => x[0] - y[0]).map(([k, b]) => ({ t: k * H, activity: b.a / b.n, temp: b.t / b.n }));
}

export function detectEstrus(a: Animal, series: SeriesPoint[]): EstrusResult {
  if (a.sex !== 'F' || a.species === 'horse' || a.reproduction.status === 'pregnant' || a.reproduction.status === 'n/a') return { state: 'n/a', ratio: 0, hourly: [] };
  const hs = hourly(series);
  if (hs.length < 36) return { state: 'insufficient', ratio: 0, hourly: [] };
  const byT = new Map(hs.map((p) => [p.t, p.activity]));
  const overall = hs.slice(0, -24).reduce((s, p) => s + p.activity, 0) / Math.max(1, hs.length - 24);
  const ratios = hs.slice(-24).map((p) => {
    const same = [byT.get(p.t - 24 * H), byT.get(p.t - 48 * H)].filter((v): v is number => v != null);
    const base = same.length ? same.reduce((s, v) => s + v, 0) / same.length : overall;
    return { t: p.t, ratio: p.activity / Math.max(5, base) };
  });
  const now = ratios.slice(-2).reduce((s, r) => s + r.ratio, 0) / 2;
  let onsetIdx = -1;
  for (let i = ratios.length - 1; i >= 0 && ratios[i].ratio >= 1.4; i--) onsetIdx = i;
  const peak = Math.max(...ratios.map((r) => r.ratio));
  const heat = now >= 1.5 || (peak >= 1.8 && onsetIdx >= 0);
  if (!heat) return { state: 'none', ratio: Math.round(now * 100) / 100, hourly: ratios };
  const onset = onsetIdx >= 0 ? ratios[onsetIdx].t : ratios[ratios.length - 1].t;
  const [w0, w1] = a.species === 'cattle' ? [12, 18] : [12, 24];
  return { state: 'heat', ratio: Math.round(now * 100) / 100, onset, windowStart: onset + w0 * H, windowEnd: onset + w1 * H, hourly: ratios };
}

export function detectCalving(a: Animal, series: SeriesPoint[]): CalvingResult {
  const r = a.reproduction;
  if (a.sex !== 'F' || r.status !== 'pregnant' || !r.expectedBirth) return { state: 'n/a', drop: 0 };
  const daysTo = (new Date(r.expectedBirth).getTime() - Date.now()) / (24 * H);
  if (daysTo > 15) return { state: 'notYet', drop: 0, daysTo: Math.round(daysTo), expected: r.expectedBirth };
  const hs = hourly(series);
  if (hs.length < 60) return { state: 'insufficient', drop: 0, daysTo: Math.round(daysTo), expected: r.expectedBirth };
  const byT = new Map(hs.map((p) => [p.t, p.temp]));
  const last = hs.slice(-12);
  const lastMean = last.reduce((s, p) => s + p.temp, 0) / last.length;
  const prev = last.flatMap((p) => [byT.get(p.t - 24 * H), byT.get(p.t - 48 * H)]).filter((v): v is number => v != null);
  const prevMean = prev.length ? prev.reduce((s, v) => s + v, 0) / prev.length : lastMean;
  const drop = Math.round((prevMean - lastMean) * 100) / 100;
  return { state: drop >= 0.3 ? 'imminent' : 'watch', drop, daysTo: Math.round(daysTo * 10) / 10, expected: r.expectedBirth };
}

/** 72 h of activity/temperature stored by the server from the station's readings. */
export async function reproSeries(a: Animal): Promise<SeriesPoint[]> {
  const pts = await fetchHistory(a.id, 72);
  return pts.filter((p) => p.activity != null && p.temp_c != null).map((p) => ({ t: new Date(p.ts).getTime(), activity: p.activity!, temp: p.temp_c! }));
}
