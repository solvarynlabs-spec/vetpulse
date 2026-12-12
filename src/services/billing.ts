// Plans paid by Edahabia or CIB card. The card is typed on the payment page, never in the app, and only the server
// says which plan is active: nothing here can start one.
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useApp } from '@/store';
import type { Lang } from '@/types';
import { api } from './api';

export interface PlanState { ready: boolean; test: boolean; plan: 'free' | 'pro' | 'coop'; until: string | null; last: 'pending' | 'paid' | 'failed' | null }

export async function fetchPlan(): Promise<PlanState> {
  const s = await api<PlanState>('/billing', { timeoutMs: 30000 });
  if (useApp.getState().settings.plan !== s.plan) useApp.getState().setSettings({ plan: s.plan });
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
