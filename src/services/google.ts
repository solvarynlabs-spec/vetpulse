// "Continue with Google". The server does the exchange with Google (/auth/google/start, /auth/google/callback), so one
// Google client and one redirect address serve the web site, iPhone and the Android app.
// What comes back to the app is a single-use code; only the device that started holds the secret that opens it.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { useApp } from '@/store';
import { api, setToken } from './api';
import type { Role, User } from '@/types';

const KEY = 'vp-google';
const web = Platform.OS === 'web';
export type GoogleResult = { user: User; isNew: boolean } | null;

/** The page was reopened by Google with its answer: do not send the visitor elsewhere. */
export const backFromGoogle = () => web && typeof window !== 'undefined' && /[?&]g=/.test(window.location?.search ?? '');

/** Opens Google. On the web the page leaves and comes back on /login?g=…; in the app the answer is returned here. */
export async function startGoogle(): Promise<GoogleResult> {
  const { on } = await api<{ on: boolean }>('/auth/google/config', { timeoutMs: 15000 });
  if (!on) throw new Error('auth.googleNotConfigured');
  const verifier = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await AsyncStorage.setItem(KEY, verifier);
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  const { apiUrl, lang } = useApp.getState().settings;
  const url = `${apiUrl.replace(/\/$/, '')}/auth/google/start?challenge=${challenge}&to=${web ? 'web' : 'app'}&lang=${lang}`;
  if (web) { window.location.assign(url); return null; }
  const r = await WebBrowser.openAuthSessionAsync(url, 'vetpulse://login');
  if (r.type !== 'success') return null;
  const code = /[?&]g=([^&#]+)/.exec(r.url)?.[1];
  return code ? finishGoogle(code) : null;
}

/** Opens the session. null: cancelled, or this answer has already been used. */
export async function finishGoogle(code: string): Promise<GoogleResult> {
  const verifier = await AsyncStorage.getItem(KEY);
  if (!verifier) return null;
  await AsyncStorage.removeItem(KEY);
  if (code === 'cancel') return null;
  if (code === 'error') throw new Error('auth.googleFailed');
  const r = await api<{ token: string; user: User; isNew: boolean }>('/auth/google/finish', { method: 'POST', json: { code, verifier }, timeoutMs: 15000 });
  const s = useApp.getState();
  setToken(r.token);
  s.upsertUser({ ...r.user, passwordHash: '' });
  useApp.setState({ userId: r.user.id });
  s.log(`login:google:${r.user.email}`);
  return { user: r.user, isNew: r.isNew };
}

/** Role chosen after a first Google sign-in (the server re-issues the session with the new role). */
export async function setGoogleRole(role: Role) {
  const s = useApp.getState();
  const u = s.users.find((x) => x.id === s.userId);
  if (!u) return;
  s.upsertUser({ ...u, role });
  const r = await api<{ token: string; user: User }>('/me/role', { method: 'PUT', json: { role } });
  setToken(r.token);
  s.upsertUser({ ...r.user, passwordHash: '' });
}
