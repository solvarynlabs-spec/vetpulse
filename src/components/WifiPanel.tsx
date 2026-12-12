import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { Button, Card, Input, Notice, ProgressBar, Row, SectionTitle, T, haptic } from '@/components/ui';
import { confirmAsk } from '@/components/Confirm';
import { Ionicons } from '@/components/icons';
import { api } from '@/services/api';
import { useRights } from '@/services/billing';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, uid } from '@/store';
import { phoneNetwork, probe, scanLan, wifiErrorKey, type PhoneNet, type WifiFound } from '@/services/wifi';
import { CODE_RE, cleanCode, cleanHost, fetchCloud, hostedPage, ipBlocked, stationSensors } from '@/services/station';
import type { Device } from '@/types';

const native = Platform.OS !== 'web';
const NAME = 'Station VetPulse';

function WifiWaves({ active }: { active: boolean }) {
  const p = useTheme();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    const l = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: native }));
    l.start();
    return () => { l.stop(); a.setValue(0); };
  }, [active, a]);
  return (
    <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 0.33, 0.66].map((d) => (
        <Animated.View key={d} style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: p.primary, opacity: active ? a.interpolate({ inputRange: [0, 1], outputRange: [0.8 - d, 0] }) : 0, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.3 + d * 0.3, 1 + d * 0.2] }) }] }} />
      ))}
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: p.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="wifi" size={30} color="#fff" />
      </View>
    </View>
  );
}

/** Wi-Fi discovery: stations already connected to the farm network. */
export function WifiPanel({ onAdded }: { onAdded: (d: Device) => void }) {
  const p = useTheme();
  const { t } = useI18n();
  const all = useApp((s) => s.devices);
  const upsertDevice = useApp((s) => s.upsertDevice);
  const [net, setNet] = useState<PhoneNet | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<WifiFound[]>([]);
  const [host, setHost] = useState('');
  const [err, setErr] = useState<string>();
  const [code, setCode] = useState('');
  const [cloudErr, setCloudErr] = useState<string>();
  const { full, max } = useRights();
  const [adding, setAdding] = useState<string>();

  useEffect(() => { phoneNetwork().then(setNet); }, []);

  const known = (d: WifiFound) => all.find((x) => x.model === 'VP-Station' && x.ip === d.ip);

  const scan = async () => {
    setErr(undefined); setFound([]); setProgress(0); setScanning(true); haptic.tap();
    try { await scanLan((d) => setFound((f) => (f.some((x) => x.ip === d.ip) ? f : [...f, d])), setProgress); }
    catch (e) { setErr(t(wifiErrorKey(e))); }
    finally { setScanning(false); }
  };

  const add = async (d: WifiFound) => {
    if (!known(d) && full('devices')) { haptic.error(); return setErr(t('lock.devices', { n: max.devices })); }
    setAdding(d.ip);
    try {
      const existing = known(d);
      const id = uid('d');
      const link = { ip: d.ip, ssid: net?.ssid ?? undefined, state: 'connected' as const, lastSync: new Date().toISOString(), sensors: stationSensors(d.station) };
      const dev: Device = existing ? { ...existing, ...link } : {
        // the C3 JSON has no unique identifier: the station is recognised by its address
        id, mac: id, name: NAME, model: 'VP-Station', firmware: d.station.device, battery: d.station.sensors.battery.percent ?? 0, solar: false,
        sampleRateHz: d.station.sensors.ad8232.recording.sample_rate_hz, uploadEverySec: 10, source: 'real', ...link,
      };
      upsertDevice(dev);
      useApp.getState().log(`device:${dev.name} Wi-Fi ${d.ip}`);
      haptic.success();
      setFound((f) => f.filter((x) => x.ip !== d.ip));
      onAdded(dev);
    } finally { setAdding(undefined); }
  };

  const manual = async () => {
    setErr(undefined);
    if (!host.trim()) return;
    setAdding('manual');
    if (ipBlocked) { // the browser of an iPhone refuses this address: the server finds the station on the same Internet box
      try {
        const r = await api<{ code: string }>(`/stations/nearby?ip=${encodeURIComponent(cleanHost(host))}`, { timeoutMs: 15000 });
        setAdding(undefined);
        if (await confirmAsk({ title: t('wifi.foundTitle', { c: r.code }), message: t('wifi.foundSub') })) { setHost(''); await addCloud(r.code); }
      } catch { haptic.error(); setErr(t('wifi.err.ios')); setAdding(undefined); }
      return;
    }
    try { const d = await probe(host, hostedPage ? 30_000 : undefined); await add(d); setHost(''); }
    catch (e) { haptic.error(); setErr(t(hostedPage ? 'wifi.err.hosted' : wifiErrorKey(e))); }
    finally { setAdding(undefined); }
  };

  const addCloud = async (value = code) => {
    const c = cleanCode(value);
    setCloudErr(undefined);
    if (!CODE_RE.test(c)) { haptic.error(); return setCloudErr(t('st.codeBad')); }
    if (!all.some((x) => x.id === c) && full('devices')) { haptic.error(); return setCloudErr(t('lock.devices', { n: max.devices })); }
    setAdding('cloud');
    try {
      const r = await fetchCloud(c);
      const old = all.find((x) => x.id === c);
      const dev: Device = {
        ...(old ?? { id: c, mac: c, name: NAME, model: 'VP-Station' as const, firmware: r.station?.device ?? 'c3', battery: r.station?.sensors.battery.percent ?? 0, solar: false, sampleRateHz: 250, uploadEverySec: 2, source: 'real' as const }),
        cloud: c, state: 'connected', lastSync: new Date().toISOString(), sensors: r.station ? stationSensors(r.station) : [],
      };
      upsertDevice(dev); haptic.success(); setCode(''); onAdded(dev);
    } catch (e) { haptic.error(); setCloudErr(t((e as Error).message.includes('404') ? 'st.codeUnknown' : 'auth.err.server')); }
    finally { setAdding(undefined); }
  };

  const onWifi = net?.type === 'wifi';
  return (
    <View>
      <Card style={{ marginBottom: 12 }}>
        <Row gap={10} style={{ marginBottom: 10 }}><Ionicons name="cloud-outline" size={22} color={p.primary} /><T v="title" style={{ flex: 1 }}>{t('st.addCode')}</T></Row>
        <Input icon="key-outline" label={t('st.code')} value={code} onChangeText={setCode} placeholder="VP-XXXXXXXX" autoCapitalize="characters" />
        {!!cloudErr && <Notice tone="danger" text={cloudErr} style={{ marginBottom: 10 }} />}
        <Button small icon="link" title={t('wifi.connect')} loading={adding === 'cloud'} onPress={() => addCloud()} disabled={!code.trim()} />
        <T v="caption" style={{ marginTop: 10 }}>{t('st.codeHint')}</T>
      </Card>
      <Card style={{ marginBottom: 12 }}>
        <Row gap={10} style={{ marginBottom: 10 }}><Ionicons name="wifi" size={22} color={p.primary} /><T v="title" style={{ flex: 1 }}>{t('wifi.manual')}</T></Row>
        <Input icon="globe-outline" label={t('wifi.ipLabel')} value={host} onChangeText={setHost} placeholder="192.168.100.41" autoCapitalize="none" keyboardType="url" />
        {!!err && <Notice tone="danger" icon="alert-circle-outline" text={err} style={{ marginBottom: 10 }} />}
        <Button small icon="link" title={t('wifi.connect')} loading={adding === 'manual'} onPress={manual} disabled={!host.trim()} />
        <T v="caption" style={{ marginTop: 10 }}>{t(ipBlocked ? 'wifi.ios' : hostedPage ? 'wifi.hostedHint' : 'wifi.manualHint')}</T>
      </Card>
      {!hostedPage && <>
      <Card pad={14} style={{ marginBottom: 12 }}>
        <Row gap={12}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: onWifi ? p.primarySoft : p.warningSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={onWifi ? 'wifi' : 'cellular'} size={20} color={onWifi ? p.primary : p.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">{net?.ssid ?? (net?.type === 'wifi' ? t('wifi.connectedLan') : t('wifi.noLan'))}</T>
            <T v="caption">{net?.ip ? `${net.ip} · ${t('wifi.phoneOnLan')}` : t('wifi.phoneHint')}</T>
          </View>
        </Row>
      </Card>

      <Card style={{ alignItems: 'center' }}>
        <WifiWaves active={scanning} />
        <T v="title" style={{ marginTop: 8 }}>{scanning ? t('wifi.scanning') : t('wifi.scanTitle')}</T>
        <T v="caption" center style={{ marginBottom: 12 }}>{t('wifi.scanSub')}</T>
        {scanning && <View style={{ alignSelf: 'stretch', marginBottom: 12 }}><ProgressBar value={progress} /></View>}
        <Button title={t('wifi.scan')} icon="search" onPress={scan} loading={scanning} disabled={!onWifi} />
      </Card>

      {found.length > 0 && <SectionTitle title={t('wifi.found', { n: found.length })} />}
      {found.map((d) => (
        <Card key={d.ip} pad={12} style={{ marginBottom: 8 }}>
          <Row gap={12}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="wifi" size={20} color={p.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{NAME}</T>
              <T v="caption">{d.ip} · ESP32-C3{known(d) ? ` · ${t('dev.known')}` : ''}</T>
            </View>
            <Button small full={false} title={t('wifi.add')} loading={adding === d.ip} onPress={() => add(d)} />
          </Row>
        </Card>
      ))}

      </>}
    </View>
  );
}
