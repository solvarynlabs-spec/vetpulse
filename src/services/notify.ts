// Notification system:
//  • phone (Android / iOS): local system notifications via expo-notifications — appear in the notification
//    tray, on the lock screen, with sound and vibration (critical alerts use a high-priority channel);
//  • web: the browser Notification API (system notification of Windows / macOS / Android Chrome);
//  • in-app: an animated banner shown on top of any screen (see components/NotificationBanner).
//  Remote push when the app is closed is sent by the backend through Firebase Cloud Messaging.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';

export interface Banner { id: string; title: string; body: string; level: 'normal' | 'watch' | 'critical'; photo?: string; alertId?: string; threadId?: string }

export const useBanner = create<{ queue: Banner[]; push: (b: Banner) => void; pop: () => void }>()((set, get) => ({
  queue: [],
  push: (b) => set({ queue: [...get().queue.filter((x) => x.id !== b.id), b].slice(-4) }),
  pop: () => set({ queue: get().queue.slice(1) }),
}));

let ready = false;

export async function initNotifications() {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission === 'granted') return (ready = true);
    if (Notification.permission !== 'denied') ready = (await Notification.requestPermission()) === 'granted';
    return ready;
  }
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('alerts-critical', { name: 'Alertes critiques', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400], lightColor: '#DC2626', sound: 'default' });
      await Notifications.setNotificationChannelAsync('alerts', { name: 'Alertes', importance: Notifications.AndroidImportance.HIGH, sound: 'default' });
    }
    const cur = await Notifications.getPermissionsAsync();
    const { status } = cur.granted ? cur : await Notifications.requestPermissionsAsync();
    ready = status === 'granted';
  } catch {
    ready = false;
  }
  return ready;
}

export function notificationsReady() { return ready; }

/** Shows the alert in-app and as a system notification on the phone / computer. */
export async function notify(title: string, body: string, level: Banner['level'], data?: Record<string, string>, photo?: string) {
  useBanner.getState().push({ id: `${Date.now()}-${Math.random()}`, title, body, level, photo, alertId: data?.alertId, threadId: data?.threadId });
  if (!ready) return;
  if (Platform.OS === 'web') {
    try {
      const n = new Notification(title, { body, tag: data?.alertId ?? title, requireInteraction: level === 'critical' });
      n.onclick = () => { window.focus(); if (data?.alertId) window.location.assign(`/alerts/${data.alertId}`); else if (data?.threadId) window.location.assign(`/messages/${data.threadId}`); };
    } catch {}
    return;
  }
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data, sound: 'default', priority: level === 'critical' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH },
      trigger: Platform.OS === 'android' ? ({ channelId: level === 'critical' ? 'alerts-critical' : 'alerts' } as never) : null,
    });
  } catch {}
}

/** Expo push token → registered on the backend (/devices/push-token) to receive FCM/APNs pushes when the app is closed. */
export async function getPushToken(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const tok = await Notifications.getDevicePushTokenAsync();
    return typeof tok.data === 'string' ? tok.data : JSON.stringify(tok.data);
  } catch { return null; }
}
