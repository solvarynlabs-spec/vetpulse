// VetPulse measurement station (ESP32-C3 + ESP32-CAM). The C3 publishes its readings itself, on the farm Wi-Fi:
//   GET http://<ip>/info   → the JSON below (vitals, 2 s of ECG, GPS, battery, module health)
//   GET http://<ip>/photo  → last JPEG received from the ESP32-CAM
//   GET http://<ip>/tare   → zero of the 4 pressure sensors (EMPTY plate)
// Two ways to receive it: directly from /info on the same Wi-Fi (the app then relays it to the VetPulse server), or
// from the server, where the station pushes the same JSON over the Internet (device.cloud = its code, VP-XXXXXXXX).
// The backend applies the same validity rules: backend/app/station.py.
import { Platform } from 'react-native';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useApp, useLive } from '@/store';
import type { Device, Reading, SensorStatus } from '@/types';
import { api } from './api';
import { handleReading } from './engine';

type N = number | null;
export interface StationJson {
  device: string; recorded_at: string | null; id: number; uptime_s: number;
  sensors: {
    mlx90614: { status: string; ambient_c: N; object_c: N };
    fsr: { status: string; pressure_kpa: N; pressed: boolean; valid_sensors: number; estimated: boolean };
    gps: { status: string; valid: boolean; latitude: N; longitude: N; satellites: number; fix_age_s: N };
    battery: { status: string; voltage_v: N; percent: N; charging: boolean };
    ad8232: {
      signal_quality: string;
      electrodes: { leads_off: boolean; lo_plus_off: boolean; lo_minus_off: boolean };
      rhythm: { heart_rate_bpm: N; heart_rate_min_bpm: N; heart_rate_max_bpm: N; beats_analysed: number; rr_mean_ms: N; sdnn_ms: N; rmssd_ms: N; regularity: string; rr_intervals_ms: number[] };
      recording: { sample_rate_hz: number; samples: number; ecg_last_index: number; r_peaks_ms: number[]; ecg_mv: number[] };
    };
  };
  alert: { bpm_alert: boolean; bpm_min: number; bpm_max: number };
  health: { all_ok: boolean; faults: string[] };
  camera: { status: string; image_bytes: number; image_age_s: number };
}

export const isStationJson = (x: unknown): x is StationJson => {
  const j = x as StationJson | null;
  const s = j?.sensors;
  return !!s && !!j.camera && !!s.mlx90614 && !!s.fsr && !!s.gps && !!s.battery && !!s.ad8232?.rhythm && !!s.ad8232.electrodes && Array.isArray(s.ad8232.recording?.ecg_mv);
};
export const isStation = (d?: Pick<Device, 'model'>) => d?.model === 'VP-Station';
export const cleanHost = (h: string) => h.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** Infrared skin temperature that can belong to an animal; an empty plate reads the ground. */
const SKIN_MIN = 28, SKIN_MAX = 45;
const within = (v: N | undefined, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
export function stationVitals(j: StationJson) {
  const { ad8232: e, mlx90614: m, gps } = j.sensors;
  return {
    hr: e.signal_quality === 'good' ? within(e.rhythm.heart_rate_bpm, 15, 300) : null,
    skin: m.status === 'ok' ? within(m.object_c, SKIN_MIN, SKIN_MAX) : null,
    pos: gps.valid && gps.latitude != null && gps.longitude != null ? { lat: gps.latitude, lng: gps.longitude } : null,
  };
}

export function stationSensors(j: StationJson): SensorStatus[] {
  const bad = new Set(j.health?.faults ?? []);
  return [{ key: 'ecg', ok: !bad.has('ad8232') }, { key: 'temp', ok: !bad.has('mlx90614') }, { key: 'pressure', ok: !bad.has('fsr') }, { key: 'gps', ok: !bad.has('gps') }];
}

// ---------------------------------------------------------------- live state (not persisted)
export interface TrendPoint { t: number; hr: N; skin: N; air: N; kpa: N }
export interface StationLive { json?: StationJson; at?: number; online: boolean; ecg: number[]; ecgEnd: number; fs: number; peaks: number[]; trend: TrendPoint[]; photo?: string; photoN?: number }
const EMPTY: StationLive = { online: false, ecg: [], ecgEnd: 0, fs: 250, peaks: [], trend: [] };
const TREND_POINTS = 150; // about 5 minutes
export const useStations = create<{ live: Record<string, StationLive> }>()(() => ({ live: {} }));
const setLive = (id: string, v: StationLive) => useStations.setState((s) => ({ live: { ...s.live, [id]: v } }));

const ECG_SECONDS = 8;
/** Joins the overlapping windows of successive documents into one continuous strip (mV), with its R peaks (sample indexes). */
export function stitchEcg(prev: StationLive, j: StationJson): Pick<StationLive, 'ecg' | 'ecgEnd' | 'fs' | 'peaks'> {
  const { signal_quality: q, recording: r } = j.sensors.ad8232;
  const fs = r.sample_rate_hz || 250;
  const end = r.ecg_last_index;
  if (q !== 'good') return { ecg: [], ecgEnd: end, fs, peaks: [] };
  const fresh = end - prev.ecgEnd;
  // after a reboot (index went back) or a gap longer than the window, start again: never draw a false continuity
  const joined = prev.ecg.length > 0 && fs === prev.fs && fresh >= 0 && fresh <= r.ecg_mv.length;
  const ecg = (joined ? [...prev.ecg, ...r.ecg_mv.slice(r.ecg_mv.length - fresh)] : r.ecg_mv.slice()).slice(-fs * ECG_SECONDS);
  const first = end - ecg.length;
  const got = (r.r_peaks_ms ?? []).map((ms) => Math.round((ms * fs) / 1000));
  const peaks = [...new Set([...(joined ? prev.peaks : []), ...got])].filter((k) => k >= first && k < end).sort((a, b) => a - b);
  return { ecg, ecgEnd: end, fs, peaks };
}

const web = Platform.OS === 'web';
/** The app opened from its https address (hosted version). */
export const hostedPage = web && typeof window !== 'undefined' && window.location?.protocol === 'https:';
/** iPhone and iPad: every browser there (Chrome included) refuses http://<ip> from an https page. */
export const ipBlocked = hostedPage && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
/** An https page may only read http://<ip> in Chrome and Edge, once the user has allowed access to the local network. */
let space = 'local'; // Chrome before version 142 calls it 'private'
const lan = (host: string) => (hostedPage ? { targetAddressSpace: /^(localhost|127\.)/.test(cleanHost(host)) ? 'loopback' : space } : {}) as RequestInit;

async function get(host: string, path: string, ms: number) {
  try { return await read(host, path, ms); }
  catch (e) {
    if (!hostedPage || (e as Error).name === 'AbortError') throw e;
    const old = space;
    space = old === 'local' ? 'private' : 'local';
    try { return await read(host, path, ms); } catch { space = old; throw e; }
  }
}

async function read(host: string, path: string, ms: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(`http://${cleanHost(host)}${path}`, { signal: ctrl.signal, ...lan(host) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as unknown;
  } finally { clearTimeout(timer); }
}

export async function fetchStation(host: string, ms = 4000): Promise<StationJson> {
  const j = await get(host, '/info', ms);
  if (!isStationJson(j)) throw new Error('not-a-station');
  return j;
}

// ---------------------------------------------------------------- through the server (station on another network)
export const CODE_RE = /^VP-[A-Z2-9]{8}$/;
export const cleanCode = (c: string) => { const x = c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^VP/, ''); return `VP-${x}`; };
interface CloudLive { ageMs: number | null; photo: number; station: StationJson | null }
export const fetchCloud = (code: string, after = 0) => api<CloudLive>(`/stations/${code}/live?after=${after}`, { timeoutMs: 8000 });
/** The https site is not always allowed to open http://<ip>: the server then says which station has this address, on the same Internet box. */
export const findByIp = (host: string) => api<{ code: string; exact: boolean }>(`/stations/nearby?ip=${encodeURIComponent(cleanHost(host))}`, { timeoutMs: 15000 });
const fetchCloudPhoto = (code: string) => api<{ n: number; jpeg: string }>(`/stations/${code}/photo`, { timeoutMs: 10000 });
const CLOUD_STALE_MS = 12_000; // the station pushes every 2 s

/** /photo has no CORS header, a browser cannot read it: the same image is in the full document (GET /data). */
async function lanPhoto(host: string): Promise<string | undefined> {
  const b64 = ((await get(host, '/data', 10_000)) as { camera?: { image?: string } }).camera?.image;
  return b64 ? `data:image/jpeg;base64,${b64}` : undefined;
}

export const tareStation = (d: Pick<Device, 'ip' | 'cloud'>) => (d.cloud ? api(`/stations/${d.cloud}/tare`, { method: 'POST' }) : get(d.ip ?? '', '/tare', 6000));
/** `id` counts the images received by the C3: the URL only changes when there is a new photo. */
export const photoUrl = (host: string, j: StationJson) => `http://${cleanHost(host)}/photo?n=${j.id}`;

/** Latest camera image of the station as a data: URL, so that it can be analysed and kept in the history. */
export async function stationPhoto(d: Pick<Device, 'ip'>, live?: StationLive): Promise<string | undefined> {
  if (live?.photo) return live.photo;
  if (!d.ip || !live?.json?.camera.image_bytes) return undefined;
  const blob = await (await fetch(photoUrl(d.ip, live.json))).blob();
  return new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^;,]*/, 'data:image/jpeg'));
    r.onerror = no;
    r.readAsDataURL(blob);
  });
}

// ---------------------------------------------------------------- polling
const POLL_MS = 1500;        // the C3 keeps 2 s of ECG: poll faster than that to miss nothing
const RETRY_MS = 8000;       // station unreachable
const RELAY_MS = 10_000;     // telemetry to the server
const ECG_RELAY_MS = 60_000; // 8 s strip to the server
const OFFLINE_AFTER = 3;     // failures in a row

/** True while this phone reads the animal's station itself: the copy coming back from the server is then ignored. */
export const readsDirectly = (deviceId?: string) => !!deviceId && !!useStations.getState().live[deviceId]?.online;

function toReading(d: Device, j: StationJson, prev?: Reading): Reading | null {
  const v = stationVitals(j);
  if (v.hr == null || v.skin == null) return null; // incomplete measure: shown on the station screen only
  const s = useApp.getState();
  const farm = s.farms.find((f) => f.id === s.animals.find((a) => a.id === d.animalId)?.farmId);
  const pos = v.pos ?? (prev ? { lat: prev.lat, lng: prev.lng } : { lat: farm?.lat ?? 0, lng: farm?.lng ?? 0 });
  return {
    t: Date.now(), hr: Math.round(v.hr), temp: v.skin, activity: 0, steps: 0, accel: [0, 0, 1], gyro: [0, 0, 0], pressure: [25, 25, 25, 25],
    restMin: 0, distanceM: 0, ...pos, source: 'real', station: true,
  };
}

/** Same document, with the 2 s ECG window replaced by the 8 s strip (or left out). */
const relay = (animalId: string, j: StationJson, strip: number[]) => {
  const e = j.sensors.ad8232;
  return api(`/animals/${animalId}/station`, {
    method: 'POST',
    json: { ...j, sensors: { ...j.sensors, ad8232: { ...e, recording: { ...e.recording, samples: strip.length, ecg_mv: strip } } } },
  });
};

function watch(deviceId: string) {
  let stopped = false, fails = 0, relayAt = 0, ecgAt = 0, patchAt = 0, photoAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    const d = useApp.getState().devices.find((x) => x.id === deviceId);
    if (stopped || !(d?.ip || d?.cloud)) return;
    const before = useStations.getState().live[deviceId] ?? EMPTY;
    try {
      let j: StationJson;
      let { photo, photoN } = before;
      if (d.cloud) {
        const c = await fetchCloud(d.cloud, before.ecg.length ? before.ecgEnd : 0);
        if (!c.station || !isStationJson(c.station) || c.ageMs == null || c.ageMs > CLOUD_STALE_MS) throw new Error('station-silent');
        j = c.station;
        if (c.photo && c.photo !== photoN) await fetchCloudPhoto(d.cloud).then((x) => { photo = `data:image/jpeg;base64,${x.jpeg}`; photoN = x.n; }).catch(() => {});
      } else {
        try {
          if (ipBlocked) throw new Error('http-refused');
          j = await fetchStation(d.ip!);
        } catch (e) { // same station, read through the server from now on
          const r = hostedPage ? await findByIp(d.ip!).catch(() => null) : null;
          if (r?.exact && !stopped) useApp.getState().patchDevice(deviceId, { cloud: r.code });
          throw e;
        }
        if (web && j.camera.image_bytes > 0 && j.id !== photoN && Date.now() - photoAt > 4000) {
          photoAt = Date.now();
          const n = j.id;
          await lanPhoto(d.ip!).then((x) => { if (x) { photo = x; photoN = n; } }).catch(() => {});
        }
      }
      if (stopped) return;
      const now = Date.now();
      fails = 0;
      const v = stationVitals(j);
      const point: TrendPoint = { t: now, hr: v.hr, skin: v.skin, air: j.sensors.mlx90614.ambient_c, kpa: j.sensors.fsr.pressure_kpa };
      const live: StationLive = { json: j, at: now, online: true, photo, photoN, trend: [...before.trend, point].slice(-TREND_POINTS), ...stitchEcg(before, j) };
      setLive(deviceId, live);
      if (!before.online || now - patchAt > 10_000) {
        patchAt = now;
        const b = j.sensors.battery;
        useApp.getState().patchDevice(deviceId, { state: 'connected', lastSync: new Date(now).toISOString(), sensors: stationSensors(j), charging: b.charging, ...(b.percent != null ? { battery: b.percent } : {}) });
      }
      if (d.animalId) {
        const r = toReading(d, j, useLive.getState().latest[d.animalId]);
        if (r) handleReading(d.animalId, r);
        if (d.cloud !== d.id && now - relayAt >= RELAY_MS) { // added by its code: the server already has everything
          relayAt = now;
          const strip = live.ecg.length >= live.fs * ECG_SECONDS && now - ecgAt >= ECG_RELAY_MS;
          if (strip) ecgAt = now;
          relay(d.animalId, j, strip ? live.ecg : []).catch(() => { if (strip) ecgAt = 0; }); // server unreachable: the live view goes on
        }
      }
    } catch {
      if (stopped) return;
      fails++;
      if (fails === OFFLINE_AFTER || (!before.json && fails === 1)) {
        setLive(deviceId, { ...before, online: false, ecg: [], peaks: [] });
        useApp.getState().patchDevice(deviceId, { state: 'disconnected' });
      }
    }
    if (!stopped) timer = setTimeout(tick, fails >= OFFLINE_AFTER ? RETRY_MS : POLL_MS);
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}

/** Keeps every station of the account connected while the app is open. */
export function useStationLinks(enabled: boolean) {
  // string key: restarts only when a station is added, removed, moved to another address or paired
  // a vet follows many farms: 5 stations live at most, the others every few seconds through the server
  const vet = useApp((s) => s.users.find((u) => u.id === s.userId)?.role === 'vet');
  const key = useApp((s) => s.devices.filter((d) => isStation(d) && (d.ip || d.cloud)).slice(0, vet ? 5 : undefined).map((d) => `${d.id}|${d.cloud ?? d.ip}|${d.animalId ?? ''}`).join(','));
  useEffect(() => {
    if (!enabled || !key) return;
    const stops = key.split(',').map((x) => watch(x.split('|')[0]));
    return () => { stops.forEach((f) => f()); useStations.setState({ live: {} }); };
  }, [enabled, key]);
}
