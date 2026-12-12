// Epidemic watch by wilaya: fever / critical alerts of the last 7 days, counted per wilaya (farms are anonymised).
// Aggregated by the server over every farm using VetPulse (/epidemic).
import { WILAYAS } from '@/data/wilayas';
import { api } from './api';

export interface WilayaCases { wilaya: string; lat: number; lng: number; cases: number; farms: number; critical: number }


const coords = (name: string) => WILAYAS.find((w) => w.name.toLowerCase() === name.toLowerCase());

export async function loadEpidemic(): Promise<WilayaCases[]> {
  const rows = await api<{ wilaya: string; cases: number; farms: number; critical: number }[]>('/epidemic?days=7', { timeoutMs: 10000 });
  return rows.map((r) => ({ ...r, lat: coords(r.wilaya)?.lat ?? 36, lng: coords(r.wilaya)?.lng ?? 3 }));
}

/** "Unusual" when ≥ 3 farms of the wilaya report fever/critical alerts within 7 days. */
export const isOutbreak = (c: WilayaCases) => c.farms >= 3;
