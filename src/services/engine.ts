// Telemetry engine: the station's JSON reaches the VetPulse server over HTTP; the app polls the server's
// JSON every few seconds, feeds the live store, evaluates thresholds and raises alerts and notifications.
import { useEffect } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { thresholdsFor, useApp, useLive } from '@/store';
import { evaluateReading, k, tk } from './alerts';
import { notify } from './notify';
import { translate } from '@/i18n';
import { fetchLatest, flushQueue } from './api';
import { checkHerdForFire } from './fire';
import { readsDirectly } from './station';
import type { Reading } from '@/types';

export function handleReading(animalId: string, r: Reading) {
  const s = useApp.getState();
  const a = s.animals.find((x) => x.id === animalId);
  if (!a) return;
  const prev = useLive.getState().latest[animalId];
  useLive.getState().push(animalId, r);
  // a vet receives the alerts of the breeder's app and of the server (services/share.ts), with the breeder's zones and settings
  if (s.users.find((u) => u.id === s.userId)?.role === 'vet') return;
  const alerts = evaluateReading(a, r, thresholdsFor(a, s.thresholds), s.geofences, prev);
  checkHerdForFire(a.farmId);
  // green "back to normal" alert when a parameter that was alerting has been fine for 10 minutes
  const params = new Set(alerts.map((x) => x.param));
  const lastByParam = new Map<string, (typeof s.alerts)[number]>();
  for (const x of s.alerts) if (x.animalId === animalId && !lastByParam.has(x.param)) lastByParam.set(x.param, x);
  for (const [param, last] of lastByParam) {
    if (last.level !== 'normal' && !params.has(last.param) && Date.now() - new Date(last.date).getTime() > 10 * 60000 && ['hr', 'temp', 'gait', 'geofence', 'activity'].includes(param)) {
      alerts.push({ ...last, id: `${last.id}-ok`, level: 'normal', date: new Date(r.t).toISOString(), read: false, value: '—', message: k('alert.msg.normal', { p: param }), evidence: 'alert.ev.normal', action: 'alert.act.none', source: r.source });
    }
  }
  for (const al of alerts) {
    if (al.level === 'watch' && !s.settings.notif.watch) continue;
    if (al.level === 'normal' && !s.settings.notif.normal) { s.addAlert(al); continue; }
    if (s.addAlert(al)) {
      const t = (k: string, p?: Record<string, string | number>) => translate(s.settings.lang, k, p);
      if (s.settings.notif.push && (al.level === 'critical' ? s.settings.notif.critical : al.level === 'watch' ? s.settings.notif.watch : s.settings.notif.normal)) {
        notify(`${al.level === 'critical' ? '🔴' : al.level === 'watch' ? '🟠' : '🟢'} ${a.name} — ${t(`param.${al.param}`)}`, `${tk(t, al.message)} · ${t(al.action)}`, al.level, { alertId: al.id }, a.photo);
      }
    }
  }
}

const POLL_MS = 5000;

export function useTelemetryEngine(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    useLive.getState().clear();
    let since: string | undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const rows = await fetchLatest(since);
        for (const { animalId, reading } of rows) {
          const prev = useLive.getState().latest[animalId];
          if (prev && prev.t >= reading.t) continue; // already seen
          if (readsDirectly(useApp.getState().animals.find((x) => x.id === animalId)?.deviceId)) continue;
          if ((reading.hr == null || reading.temp == null) && !prev) continue; // never show a missing measure as 0
          const r: Reading = {
            t: reading.t, hr: reading.hr ?? prev?.hr ?? 0, temp: reading.temp ?? prev?.temp ?? 0, activity: reading.activity ?? prev?.activity ?? 0,
            steps: reading.steps ?? prev?.steps ?? 0, accel: reading.accel ?? prev?.accel ?? [0, 0, 1], gyro: reading.gyro ?? prev?.gyro ?? [0, 0, 0],
            pressure: reading.pressure ?? prev?.pressure ?? [25, 25, 25, 25], restMin: prev?.restMin ?? 0, distanceM: prev?.distanceM ?? 0,
            lat: reading.lat ?? prev?.lat ?? 0, lng: reading.lng ?? prev?.lng ?? 0, source: 'real',
            ...(reading.activity == null ? { station: true } : {}), // only the station has no activity
          };
          handleReading(animalId, r);
          const s = useApp.getState();
          const a = s.animals.find((x) => x.id === animalId);
          if (a?.deviceId) s.patchDevice(a.deviceId, { state: 'connected', lastSync: new Date(r.t).toISOString(), ...(reading.battery != null ? { battery: reading.battery } : {}) });
          if (!since || new Date(r.t).toISOString() > since) since = new Date(r.t).toISOString();
        }
      } catch { /* server unreachable: try again at the next tick */ }
    };
    const tick = async () => { if (stopped) return; await poll(); flushQueue().catch(() => {}); };
    tick();
    const id = setInterval(tick, POLL_MS);
    const unsub = NetInfo.addEventListener((st) => { if (st.isConnected) tick(); });
    return () => { stopped = true; clearInterval(id); unsub(); };
  }, [enabled]);
}
