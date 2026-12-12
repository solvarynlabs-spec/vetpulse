import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '@/store';
import { api, setToken } from './api';
import type { Role, User } from '@/types';

export const hashPassword = (pwd: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `vetpulse:${pwd}`);
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
export const passwordScore = (p: string) => [p.length >= 8, /[A-Z]/.test(p), /[0-9]/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;

export async function login(email: string, pwd: string): Promise<User> {
  const s = useApp.getState();
  const e = email.trim().toLowerCase();
  try {
    const r = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', json: { email: e, password: pwd } });
    setToken(r.token);
    s.upsertUser({ ...r.user, passwordHash: await hashPassword(pwd) });
    useApp.setState({ userId: r.user.id });
    return r.user;
  } catch (err) {
    if (err instanceof Error && err.message.includes('401')) throw new Error('auth.err.password');
    // server unreachable: an account already used on this phone can still open offline
  }
  const u = s.users.find((x) => x.email.toLowerCase() === e);
  if (!u) throw new Error('auth.err.unknown');
  if (u.passwordHash !== (await hashPassword(pwd))) throw new Error('auth.err.password');
  useApp.setState({ userId: u.id });
  await AsyncStorage.setItem('vp-last-user', u.id).catch(() => {});
  s.log(`login:${u.email}`);
  return u;
}

export async function register(data: { name: string; email: string; phone?: string; password: string; role: Role }) {
  const s = useApp.getState();
  const e = data.email.trim().toLowerCase();
  if (s.users.some((u) => u.email.toLowerCase() === e)) throw new Error('auth.err.exists');
  const passwordHash = await hashPassword(data.password);
  try {
    const r = await api<{ token: string; user: User }>('/auth/register', { method: 'POST', json: { name: data.name.trim(), email: e, phone: data.phone, password: data.password, role: data.role } });
    setToken(r.token);
    s.upsertUser({ ...r.user, passwordHash });
    useApp.setState({ userId: r.user.id, pendingVerify: undefined });
  } catch (err) {
    if (err instanceof Error && err.message.includes('409')) throw new Error('auth.err.exists');
    throw new Error('auth.err.server'); // an account is always created on the VetPulse server
  }
}

/** Password reset: 6-digit code sent by the server by e-mail. The code never comes back to the app. */
export async function sendCode(email: string) {
  let r: { sent?: boolean };
  try {
    r = await api<{ sent?: boolean }>('/auth/send-code', { method: 'POST', json: { email } });
  } catch (err) {
    throw new Error(err instanceof Error && err.message.includes('502') ? 'verify.mailFailed' : 'auth.err.server');
  }
  useApp.setState({ pendingVerify: { email, code: '', sentAt: new Date().toISOString(), server: true, emailSent: !!r.sent } });
}

export async function resetPassword(email: string, code: string, newPwd: string) {
  const s = useApp.getState();
  try {
    await api('/auth/reset', { method: 'POST', json: { email: email.trim().toLowerCase(), code: code.trim(), password: newPwd } });
  } catch (err) {
    throw new Error(err instanceof Error && err.message.includes('400') ? 'auth.err.code' : 'auth.err.server');
  }
  const u = s.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
  if (u) s.upsertUser({ ...u, passwordHash: await hashPassword(newPwd) });
  useApp.setState({ pendingVerify: undefined });
}

export async function biometricAvailable() {
  if (Platform.OS === 'web') return false;
  try { return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()); } catch { return false; }
}

export async function biometricLogin(prompt: string) {
  const last = await AsyncStorage.getItem('vp-last-user');
  if (!last) throw new Error('auth.err.noBio');
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: prompt, disableDeviceFallback: false });
  if (!r.success) throw new Error('auth.err.bioFail');
  useApp.setState({ userId: last });
}

export function logout() {
  setToken(null);
  useApp.setState({ userId: undefined });
}

/** Sign-up form waiting for the role choice. Kept in memory only: a password must never be in a page address. */
export const signUp: { draft?: { name: string; email: string; phone?: string; password: string } } = {};
