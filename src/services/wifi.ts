// Finds the VetPulse stations on the farm Wi-Fi: each one answers GET http://<ip>/info with its JSON.
import NetInfo from '@react-native-community/netinfo';
import { cleanHost, fetchStation, type StationJson } from './station';

export interface WifiFound { ip: string; station: StationJson }
export interface PhoneNet { type: string; connected: boolean; ssid?: string | null; ip?: string | null; strength?: number | null }

export async function phoneNetwork(): Promise<PhoneNet> {
  try {
    const s = await NetInfo.fetch();
    const d = (s.details ?? {}) as { ssid?: string | null; ipAddress?: string | null; strength?: number | null };
    return { type: s.type, connected: !!s.isConnected, ssid: d.ssid, ip: d.ipAddress, strength: d.strength };
  } catch {
    return { type: 'unknown', connected: false };
  }
}

/** Probe one address for a VetPulse station. */
export async function probe(host: string, ms?: number): Promise<WifiFound> {
  const ip = cleanHost(host);
  try { return { ip, station: await fetchStation(ip, ms) }; } catch { throw new Error('wifi-unreachable'); }
}

/** Scan the /24 subnet of the phone for stations answering /info. */
export async function scanLan(onFound: (d: WifiFound) => void, onProgress?: (pct: number) => void) {
  const net = await phoneNetwork();
  if (net.type !== 'wifi' || !net.ip) throw new Error('wifi-not-on-lan');
  const prefix = net.ip.split('.').slice(0, 3).join('.');
  const hosts = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`);
  let done = 0;
  const worker = async () => {
    while (hosts.length) {
      const h = hosts.shift()!;
      try { onFound(await probe(h, 2500)); } catch {}
      onProgress?.((++done / 254) * 100);
    }
  };
  await Promise.all(Array.from({ length: 24 }, worker));
}

export function wifiErrorKey(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (m.includes('not-on-lan')) return 'wifi.err.notOnLan';
  if (m.includes('unreachable')) return 'wifi.err.unreachable';
  return 'wifi.err.generic';
}
