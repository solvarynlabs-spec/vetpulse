// Water-bowl scales: read-only views of the server (the scale itself posts to /scales/ingest).
// The device secret never reaches the app: it is created by tools/provision_scale.py and kept on the device.
import { api } from './api';

export interface Scale {
  id: string; name: string; animalId: string | null; animalName: string | null; simulated: boolean;
  firmware: string | null; lastSeen: string | null; lastGrams: number | null; online: boolean; offlineAfterSec: number;
}
export type WaterEventType = 'drop' | 'refill' | 'removed' | 'returned' | 'uncertain';
export interface WaterEvent { type: WaterEventType; at: number; fromG: number; toG: number; deltaG?: number }
export interface WaterView {
  scale: Scale; source: 'real' | 'sim';
  points: { t: number; g: number }[];
  summary: { currentG: number | null; bowlPresent: boolean | null; stable: boolean; dropG: number; refills: number; removals: number; events: WaterEvent[]; noiseG: number };
  history: { from: number; to: number; dropG: number; refills: number; removals: number; readings: number }[];
}

export const listScales = () => api<Scale[]>('/scales');
export const attachScale = (id: string, animalId: string | null) => api<Scale>(`/scales/${encodeURIComponent(id)}/animal`, { method: 'PUT', json: { animalId } });
export const waterView = (id: string, days = 7) => api<WaterView>(`/scales/${encodeURIComponent(id)}/water?days=${days}`);

/** Offline is recomputed on the phone so the badge changes even between two polls. */
export const isOnline = (s: Scale, now = Date.now()) => !!s.lastSeen && now - new Date(s.lastSeen).getTime() < s.offlineAfterSec * 1000;
export const POLL_MS = 10_000;
