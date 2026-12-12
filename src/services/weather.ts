// Weather & heat stress (Open-Meteo, free, no key). Coordinates are rounded to ~1 km before leaving the phone.
// Heat stress uses the Temperature-Humidity Index (NRC 1971): THI = (1.8T + 32) − (0.55 − 0.0055·RH)(1.8T − 26).
// Dairy-cattle reference: < 72 comfort · 72–78 mild · 79–88 moderate · ≥ 89 severe (sheep/goats tolerate a little more).
import type { Farm, WeatherCache, WeatherDay } from '@/types';
import { useApp } from '@/store';
import { k } from './alerts';
import { farmAlert } from './fire';

export const thi = (t: number, rh: number) => Math.round(((1.8 * t + 32) - (0.55 - 0.0055 * rh) * (1.8 * t - 26)) * 10) / 10;
export type HeatLevel = 'comfort' | 'mild' | 'moderate' | 'severe';
export const heatLevel = (x: number): HeatLevel => (x >= 89 ? 'severe' : x >= 79 ? 'moderate' : x >= 72 ? 'mild' : 'comfort');

export async function fetchWeather(farm: Farm): Promise<WeatherCache> {
  const lat = farm.lat.toFixed(2), lng = farm.lng.toFixed(2);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}`
    + '&daily=temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,wind_speed_10m_max,wind_direction_10m_dominant'
    + '&current=wind_speed_10m,wind_direction_10m&timezone=auto&forecast_days=4';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const d = j.daily;
    const days: WeatherDay[] = d.time.map((date: string, i: number) => ({
      date, tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], rhMax: d.relative_humidity_2m_mean[i],
      thi: thi(d.temperature_2m_max[i], d.relative_humidity_2m_mean[i]), windMax: d.wind_speed_10m_max[i], windDir: d.wind_direction_10m_dominant[i],
    }));
    const cache: WeatherCache = { farmId: farm.id, fetchedAt: new Date().toISOString(), days, windNow: j.current ? { speed: j.current.wind_speed_10m, dir: j.current.wind_direction_10m } : undefined };
    useApp.setState({ weather: { ...useApp.getState().weather, [farm.id]: cache } });
    return cache;
  } finally {
    clearTimeout(timer);
  }
}

/** Raises a heatwave alert for the coming 3 days when the THI reaches "moderate" or worse. */
export function checkHeat(farm: Farm, w: WeatherCache) {
  const worst = w.days.slice(0, 3).reduce((m, d) => (d.thi > m.thi ? d : m), w.days[0]);
  if (!worst) return;
  const lvl = heatLevel(worst.thi);
  if (lvl !== 'moderate' && lvl !== 'severe') return;
  farmAlert(farm, 'heatwave', lvl === 'severe' ? 'critical' : 'watch', k('alert.msg.heat', { t: Math.round(worst.tmax), d: worst.date }),
    k('alert.ev.heat', { thi: worst.thi, rh: Math.round(worst.rhMax) }), 'alert.act.heat', { value: `THI ${worst.thi}` });
}

/** Fire spreads with the wind: a gathering point upwind of the fire is safer. Returns a bearing in degrees (0 = north). */
export const upwindBearing = (windFromDeg: number) => windFromDeg % 360;
