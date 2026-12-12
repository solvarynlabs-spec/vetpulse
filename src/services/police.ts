// Police stations and gendarmerie posts of Algeria (data-dz.com, from OpenStreetMap, ODbL licence).
// A compact copy ships with the app so it works without Internet; it is refreshed from the data-dz API
// at most once a month when the phone is online. Nothing about the user is sent: it is a plain download.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { haversine } from './geo';

export const POLICE_API = 'https://api.data-dz.com/v1/datasets/police-stations';
const DOWNLOAD = `${POLICE_API}/download?format=geojson&file=police_stations&inline=1`;
const CACHE_KEY = 'vp-police-stations';
const MONTH = 30 * 864e5;

export type StationKind = 'police' | 'gendarmerie' | 'unknown';
export interface Station { lat: number; lng: number; kind: StationKind; name: string; phone: string; wilaya: string }
type Row = [number, number, 'p' | 'g' | 'u', string, string, string];
interface Pack { attribution: string; extract: string; rows: Row[]; fetchedAt?: string }

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BUNDLED: Pack = require('@/data/policeStations.json');

/** National numbers: 17 police (DGSN), 1055 gendarmerie, 1548 police green line, 14 civil protection. */
export const EMERGENCY = { police: '17', gendarmerie: '1055', policeGreen: '1548', civil: '14' } as const;

const KIND: Record<Row[2], StationKind> = { p: 'police', g: 'gendarmerie', u: 'unknown' };
let pack: Pack = BUNDLED;
let stations: Station[] = toStations(BUNDLED);
let loaded = false;

function toStations(p: Pack): Station[] {
  return p.rows.map(([lat, lng, k, name, phone, wilaya]) => ({ lat, lng, kind: KIND[k], name, phone, wilaya }));
}

export const stationsInfo = () => ({ count: stations.length, extract: pack.extract, attribution: pack.attribution, fetchedAt: pack.fetchedAt });

/** The number to dial for a station: its own number when OpenStreetMap has one, else the national one of its service. */
export function stationNumber(s: Station) {
  const d = s.phone.replace(/\D/g, '');
  if (d.length >= 9) return s.phone;
  if (d) return d;
  return s.kind === 'gendarmerie' ? EMERGENCY.gendarmerie : EMERGENCY.police;
}

export async function loadStations() {
  if (loaded) return stations;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) { const c = JSON.parse(raw) as Pack; if (c.rows?.length > 100) { pack = c; stations = toStations(c); } }
  } catch { /* keep the bundled copy */ }
  if (!pack.fetchedAt || Date.now() - new Date(pack.fetchedAt).getTime() > MONTH) refreshStations().catch(() => {});
  return stations;
}

const kindOf = (p: Record<string, unknown>): Row[2] => {
  const s = ['operator', 'operator:short', 'operator:fr', 'name', 'name:fr', 'nom_affiche', 'police:type'].map((k) => String(p[k] ?? '')).join(' ').toLowerCase();
  if (/gendarm|درك|mdn/.test(s)) return 'g';
  if (/dgsn|police|شرطة|s[uû]ret[ée]|أمن/.test(s)) return 'p';
  return 'u';
};

/** Downloads the latest monthly extract from data-dz (≈ 1.7 MB) and keeps a compact copy. */
export async function refreshStations() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(DOWNLOAD, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const g = (await r.json()) as { features: { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }[] };
    const rows: Row[] = g.features.filter((f) => f.geometry?.coordinates).map((f) => {
      const p = f.properties;
      const [lng, lat] = f.geometry.coordinates;
      const name = String(p.nom_affiche ?? p['name:fr'] ?? p.name ?? p['name:ar'] ?? '').replace(/;/g, ' · ').trim().slice(0, 60);
      const ph = String(p.telephone_normalise ?? '').split(';')[0].trim();
      const d = ph.replace(/\D/g, '');
      return [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5, kindOf(p), name, d ? (d.length >= 9 && !d.startsWith('0') ? `+${d}` : ph) : '', String(p.code_wilaya ?? '')];
    });
    if (rows.length < 100) throw new Error('too few stations');
    pack = { attribution: BUNDLED.attribution, extract: new Date().toISOString().slice(0, 10), rows, fetchedAt: new Date().toISOString() };
    stations = toStations(pack);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(pack)).catch(() => {});
    return stations.length;
  } finally {
    clearTimeout(timer);
  }
}

export interface NearStation extends Station { distM: number; number: string }

export function nearestStations(lat: number, lng: number, n = 3, kind?: StationKind): NearStation[] {
  return stations
    .filter((s) => !kind || s.kind === kind)
    .map((s) => ({ ...s, distM: haversine(lat, lng, s.lat, s.lng), number: stationNumber(s) }))
    .sort((a, b) => a.distM - b.distM)
    .slice(0, n);
}

/** Directions in the phone's maps app (opens Google Maps on the web). */
export const directionsUrl = (s: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
