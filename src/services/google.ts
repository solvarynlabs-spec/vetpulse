// "Continue with Google" (Gmail account) sign-in.
// The app gets a Google ID token through expo-auth-session (OAuth 2.0 / OpenID Connect).
// The VetPulse server verifies the token with Google (/auth/google) and returns its own session.
// Client IDs are created in Google Cloud Console (APIs & Services › Credentials) and set in vetpulse/.env:
//   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
import { Platform } from 'react-native';
import { useApp } from '@/store';
import { api, setToken } from './api';
import type { Role, User } from '@/types';

export const GOOGLE_IDS = {
  web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
};

export const googleConfigured = () =>
  !!(Platform.OS === 'web' ? GOOGLE_IDS.web : Platform.OS === 'android' ? GOOGLE_IDS.android : GOOGLE_IDS.ios);


/** Opens the VetPulse session from a Google ID token. `isNew` → the user still has to choose a role. */
export async function signInWithGoogle(idToken: string): Promise<{ user: User; isNew: boolean }> {
  const s = useApp.getState();
  const r = await api<{ token: string; user: User; isNew: boolean }>('/auth/google', { method: 'POST', json: { idToken }, timeoutMs: 15000 });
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
