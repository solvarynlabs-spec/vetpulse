// Plans paid by Edahabia or CIB card. The card is typed on the payment page, never in the app, and only the server
// says which plan is active: nothing here can start one.
import { Platform } from 'react-native';
import { useEffect } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { useApp, useCurrentUser } from '@/store';
import type { Lang } from '@/types';
import { api } from './api';

export interface PlanState { ready: boolean; test: boolean; plan: 'free' | 'pro' | 'coop'; until: string | null; last: 'pending' | 'paid' | 'failed' | null; limited: boolean }

export type PlanFeat = 'ai' | 'vision' | 'reports' | 'vet';
export type PlanRoom = 'animals' | 'devices' | 'farms';
const ALL: PlanFeat[] = ['ai', 'vision', 'reports', 'vet'];
/** Same table as the server (backend/app/billing.py), which has the last word. */
export const LIMITS: Record<'free' | 'pro' | 'coop' | 'enterprise', Record<PlanRoom, number> & { feats: PlanFeat[] }> = {
  free: { animals: 10, devices: 2, farms: 1, feats: [] },
  pro: { animals: 200, devices: 50, farms: 1, feats: ALL },
  coop: { animals: 1500, devices: 300, farms: Infinity, feats: ALL },
  enterprise: { animals: Infinity, devices: Infinity, farms: Infinity, feats: ALL },
};

/** What the current plan allows. Everything, as long as payment is not open. */
export function useRights() {
  const { plan, limited } = useApp((s) => s.settings);
  const me = useCurrentUser();
  const animals = useApp((s) => s.animals);
  const devices = useApp((s) => s.devices.length);
  const free = !limited || me?.role !== 'breeder';
  const used = { animals: animals.filter((a) => !a.archived && me?.farmIds.includes(a.farmId)).length, devices, farms: me?.farmIds.length ?? 0 };
  return { can: (f: PlanFeat) => free || LIMITS[plan].feats.includes(f), full: (r: PlanRoom) => !free && used[r] >= LIMITS[plan][r], max: LIMITS[plan] };
}

/** Keeps the plan of the signed-in account up to date: it can end, or be paid on another phone. */
export function usePlan(userId?: string) {
  useEffect(() => {
    if (!userId) return;
    let id: ReturnType<typeof setTimeout>;
    let on = true;
    const tick = () => fetchPlan().then(() => 30 * 60_000, () => 15_000).then((ms) => { if (on) id = setTimeout(tick, ms); });
    tick();
    return () => { on = false; clearTimeout(id); };
  }, [userId]);
}

export async function fetchPlan(): Promise<PlanState> {
  const s = await api<PlanState>('/billing', { timeoutMs: 30000 });
  const old = useApp.getState().settings;
  if (old.plan !== s.plan || !!old.limited !== s.limited) useApp.getState().setSettings({ plan: s.plan, limited: s.limited });
  return s;
}

/** Opens the payment page. On the web the page is left (null); in the app it comes back here with the result. */
export async function buyPlan(plan: 'pro' | 'coop', lang: Lang): Promise<PlanState | null> {
  const web = Platform.OS === 'web';
  const { url } = await api<{ url: string }>('/billing/checkout', { method: 'POST', json: { plan, lang, app: !web }, timeoutMs: 30000 });
  if (!url.startsWith('https://') && !__DEV__) throw new Error('unsafe payment page');
  if (web) { window.location.assign(url); return null; }
  await WebBrowser.openAuthSessionAsync(url, 'vetpulse://profile/subscription');
  return fetchPlan();
}
