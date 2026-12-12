// HTTP + JSON client for the VetPulse server (/backend): stations POST their readings to the server,
// the app reads them back with plain GET requests.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '@/store';
import type { Reading } from '@/types';

let token: string | null = null;
AsyncStorage.getItem('vp-token').then((t) => { token = t; }).catch(() => {});

export const getToken = () => token;

export function setToken(t: string | null) {
  token = t;
  if (t) AsyncStorage.setItem('vp-token', t).catch(() => {});
  else AsyncStorage.removeItem('vp-token').catch(() => {});
}

const base = () => useApp.getState().settings.apiUrl.replace(/\/$/, '');

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 8000);
  try {
    const res = await fetch(base() + path, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function health(): Promise<boolean> {
  try { await api('/health', { timeoutMs: 3000 }); return true; } catch { return false; }
}

/** Push offline changes queued while the farm had no connectivity. */
export async function flushQueue(): Promise<number> {
  const s = useApp.getState();
  if (s.syncQueue.length === 0) return 0;
  let done = 0;
  for (const op of s.syncQueue) {
    try {
      await api(op.path, { method: op.method, json: op.body });
      done++;
    } catch { break; }
  }
  if (done) useApp.setState({ syncQueue: useApp.getState().syncQueue.slice(done) });
  return done;
}

/** Newest reading of each animal received by the server since `since` (ISO date). Polled every few seconds. */
export async function fetchLatest(since?: string) {
  return api<{ animalId: string; reading: Omit<Reading, 'restMin' | 'distanceM' | 'source'> & { battery?: number | null } }[]>(
    `/telemetry/latest${since ? `?since=${encodeURIComponent(since)}` : ''}`, { timeoutMs: 8000 });
}

/** Last 8-second ECG strip sent by the station (null until one has arrived). */
export async function fetchEcgStrip(animalId: string) {
  return api<{ ts: string; fs: number; samples: number[] } | null>(`/animals/${animalId}/ecg/latest`, { timeoutMs: 8000 });
}

export interface ServerPoint { ts: string; hr: number | null; temp_c: number | null; activity: number | null }
/** Real stored telemetry (TimescaleDB): raw for ≤ 48 h, hourly aggregates beyond. */
export async function fetchHistory(animalId: string, hours: number) {
  return api<ServerPoint[]>(`/animals/${animalId}/telemetry?hours=${hours}`, { timeoutMs: 10000 });
}

export interface ServerForecast { mean: number[]; lo: number[]; hi: number[]; limit: number; etaMin: number | null }
export interface ServerAnalysis {
  animalId: string; engine: string; date: string; samples: number; insufficient?: boolean;
  overallRisk: number; overallLevel: 'normal' | 'watch' | 'critical'; stepMin?: number; times?: number[];
  findings: { id: string; type: string; level: 'normal' | 'watch' | 'critical'; risk: number; confidence: number; titleKey: string; explanation: string; forecastNote?: string | null;
    params: { key: string; value: string; baseline: string; limit: string }[]; recommendations: string[]; series: { key: string; points: (number | null)[]; limit?: number; baseline?: number } }[];
  forecast: Partial<Record<'temp' | 'hr' | 'activity', ServerForecast>>;
}
/** Server AI: scikit-learn Isolation Forest + Holt forecast + Pan-Tompkins on the animal's real data. */
export async function fetchServerAnalysis(animalId: string) {
  return api<ServerAnalysis>(`/ai/analyze/${animalId}`, { timeoutMs: 20000 });
}
