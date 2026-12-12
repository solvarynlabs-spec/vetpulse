import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { confirmAsk } from '@/components/Confirm';
import { Ionicons } from '@/components/icons';
import { Button, Card, Field, Header, Input, Notice, Pill, ProgressBar, Row, Screen, SectionTitle, Sheet, T, haptic, type IonName } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { StationEcg, StationPhoto, StationPressure, StationRhythm, Trend } from '@/components/StationCards';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp } from '@/store';
import { cleanHost, fetchStation, stationVitals, tareStation, useStations } from '@/services/station';
import type { Device } from '@/types';

const MODULES = ['ad8232', 'mlx90614', 'fsr', 'gps', 'battery', 'camera', 'oled'] as const;
const DASH = '—';
const num = (x: number | null | undefined, n = 0) => (x == null ? DASH : x.toFixed(n));

/** Live sheet of the ESP32-C3 station: every value comes from its /info JSON, nothing is filled in. */
export function StationView({ d }: { d: Device }) {
  const p = useTheme();
  const router = useRouter();
  const { t, fmt } = useI18n();
  const live = useStations((s) => s.live[d.id]);
  const animal = useApp((s) => s.animals.find((a) => a.id === d.animalId));
  const thMap = useApp((s) => s.thresholds);
  const patch = useApp((s) => s.patchDevice);
  const pair = useApp((s) => s.pairDevice);
  const [pairOpen, setPairOpen] = useState(false);
  const [pairWith, setPairWith] = useState(d.animalId);
  const [ipOpen, setIpOpen] = useState(false);
  const [ip, setIp] = useState(d.ip ?? '');
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string }>();

  const j = live?.json;
  const online = !!live?.online;
  const v = j ? stationVitals(j) : undefined;
  const th = animal ? thresholdsFor(animal, thMap) : undefined;
  const ecg = j?.sensors.ad8232;
  const fsr = j?.sensors.fsr;
  const gps = j?.sensors.gps;
  const bat = j?.sensors.battery;
  const faults = new Set(j?.health?.faults ?? []);

  const silent = d.cloud ? t('st.cloudSilent') : t('st.unreachable', { ip: d.ip ?? '' });

  const tare = async () => {
    if (!(d.ip || d.cloud) || !(await confirmAsk({ title: t('st.tare'), message: t('st.tareAsk'), confirmLabel: t('st.tare') }))) return;
    setBusy('tare'); setMsg(undefined);
    try { await tareStation(d); haptic.success(); setMsg({ tone: 'success', text: t('st.tareOk') }); }
    catch { haptic.error(); setMsg({ tone: 'danger', text: silent }); }
    finally { setBusy(undefined); }
  };
  const saveIp = async () => {
    const host = cleanHost(ip);
    setBusy('ip'); setMsg(undefined);
    try { await fetchStation(host); patch(d.id, { ip: host, state: 'connected' }); haptic.success(); setIpOpen(false); }
    catch { haptic.error(); setMsg({ tone: 'danger', text: t('st.unreachable', { ip: host }) }); }
    finally { setBusy(undefined); }
  };
  const remove = async () => {
    if (!(await confirmAsk({ title: t('dev.remove'), message: t('dev.removeQ'), danger: true, confirmLabel: t('dev.remove') }))) return;
    pair(d.id, undefined);
    useApp.setState({ devices: useApp.getState().devices.filter((x) => x.id !== d.id) });
    router.back();
  };

  const hrOut = !!(v?.hr != null && th && (v.hr > th.hrMax || v.hr < th.hrMin));
  const hot = !!(v?.skin != null && th && v.skin > th.tempMax);
  const tiles: { icon: IonName; color: string; label: string; value: string; unit: string; note?: string; alert?: boolean }[] = [
    { icon: 'heart', color: '#EF4444', label: t('st.tile.hr'), value: num(v?.hr), unit: 'bpm', alert: hrOut, note: ecg && v?.hr == null ? t(`st.q.${ecg.signal_quality}`) : th ? t('st.normal', { a: th.hrMin, b: th.hrMax }) : undefined },
    { icon: 'thermometer', color: '#F59E0B', label: t('st.tile.skin'), value: num(j?.sensors.mlx90614.object_c, 1), unit: '°C', alert: hot, note: j ? (v?.skin == null ? t('st.noAnimal') : t('st.ambient', { v: num(j.sensors.mlx90614.ambient_c, 1) })) : undefined },
    { icon: 'footsteps', color: '#F97316', label: t('st.tile.pressure'), value: num(fsr?.pressure_kpa, 2), unit: 'kPa', note: fsr ? t(fsr.estimated ? 'st.estimated' : 'st.fsrCount', { n: fsr.valid_sensors }) : undefined },
    { icon: bat?.charging ? 'battery-charging' : 'battery-half', color: '#10B981', label: t('dev.battery'), value: num(bat?.percent), unit: '%', alert: bat?.percent != null && bat.percent < 20, note: bat?.voltage_v != null ? `${bat.voltage_v.toFixed(2)} V` : undefined },
  ];

  return (
    <Screen>
      <Header title={d.name} subtitle={`ESP32-C3 · ${d.cloud ?? d.ip ?? ''}`} />
      <Row gap={8} wrap style={{ marginBottom: 12 }}>
        <Pill icon={online ? 'radio-button-on' : 'cloud-offline-outline'} level={online ? 'normal' : 'watch'} text={online ? t('st.live') : t('st.offline')} small />
        <Pill small icon={d.cloud ? 'cloud-outline' : 'wifi'} text={t(d.cloud ? 'st.viaServer' : 'st.viaWifi')} />
        {live?.at ? <T v="caption">{t('st.received', { t: fmt.time(live.at) })}</T> : null}
      </Row>
      {!online && <Notice tone="warning" icon="cloud-offline-outline" text={live ? silent : t('common.loading')} style={{ marginBottom: 12 }} />}
      {msg && !ipOpen && <Notice tone={msg.tone} text={msg.text} style={{ marginBottom: 12 }} />}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, opacity: online ? 1 : 0.5 }}>
        {tiles.map((x) => (
          <View key={x.label} style={{ flexBasis: '46%', flexGrow: 1 }}>
            <Card pad={14}>
              <Row gap={6}><Ionicons name={x.icon} size={16} color={x.color} /><T v="caption" style={{ flex: 1 }} numberOfLines={1}>{x.label}</T></Row>
              <Row gap={4} style={{ alignItems: 'flex-end', marginTop: 6 }}>
                <T v="metric" color={x.alert ? p.danger : p.text}>{x.value}</T><T v="small" color={p.textMuted} style={{ marginBottom: 4 }}>{x.unit}</T>
              </Row>
              <T v="caption" numberOfLines={1}>{x.note ?? ' '}</T>
            </Card>
          </View>
        ))}
      </View>

      <SectionTitle title={t('dev.animal')} />
      <Card pad={14}>
        <Row gap={10}>
          <Ionicons name="paw" size={20} color={p.primary} />
          <T v="bodyStrong" style={{ flex: 1 }}>{animal ? `${animal.name} · ${animal.tag}` : t('dev.unpaired')}</T>
          <Button small full={false} variant="secondary" title={animal ? t('dev.change') : t('dev.pair')} onPress={() => { setPairWith(d.animalId); setPairOpen(true); }} />
        </Row>
        <T v="caption" style={{ marginTop: 8 }}>{animal ? t('st.pairedNote', { a: animal.name }) : t('st.unpairedNote')}</T>
      </Card>

      <SectionTitle title={t('mon.ecg')} />
      <StationEcg live={live} />
      <StationRhythm live={live} />

      {(live?.trend.length ?? 0) > 2 && (<>
        <SectionTitle title={t('st.trends')} />
        <Card>
          <T v="bodyStrong">{t('st.tile.hr')}</T>
          <Trend live={live} k="hr" color="#EF4444" unit="bpm" limit={th?.hrMax} limitLow={th?.hrMin} />
          <T v="bodyStrong" style={{ marginTop: 12 }}>{t('st.skin')}</T>
          <Trend live={live} k="skin" color="#F59E0B" unit="°C" decimals={1} limit={th?.tempMax} />
          <T v="bodyStrong" style={{ marginTop: 12 }}>{t('st.air')}</T>
          <Trend live={live} k="air" color="#0EA5E9" unit="°C" decimals={1} />
        </Card>
      </>)}

      {fsr && <SectionTitle title={t('st.m.fsr')} />}
      <StationPressure live={live} />

      <SectionTitle title={t('st.camera')} />
      <StationPhoto live={live} host={d.cloud ? undefined : d.ip} />

      <SectionTitle title={t('st.m.gps')} />
      <Card>
        <Field label={t('st.gpsState')} value={gps ? t(`st.gps.${gps.status}`) : DASH} />
        <Field label={t('st.position')} value={gps?.latitude != null && gps.longitude != null ? `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}` : DASH} />
        <Field label={t('st.satellites')} value={gps ? gps.satellites : DASH} />
        <Field label={t('st.fixAge')} value={gps?.fix_age_s != null ? `${gps.fix_age_s} s` : DASH} />
        {animal && v?.pos && <Button small variant="secondary" icon="map-outline" title={t('mon.openMap')} onPress={() => router.push({ pathname: '/map', params: { focus: animal.id } })} style={{ marginTop: 10 }} />}
      </Card>

      <SectionTitle title={t('dev.battery')} />
      <Card>
        <ProgressBar value={bat?.percent ?? 0} color={bat?.percent != null && bat.percent < 20 ? p.danger : p.success} />
        <Field label={t('st.charge')} value={bat?.percent == null ? DASH : `${bat.percent} %`} />
        <Field label={t('st.voltage')} value={bat?.voltage_v == null ? DASH : `${bat.voltage_v.toFixed(2)} V`} />
        <Field label={t('st.charging')} value={bat ? t(bat.charging ? 'st.yes' : 'st.no') : DASH} />
      </Card>

      <SectionTitle title={t('st.alarm')} />
      <Card>
        <Field label={t('st.led')} value={j ? <Pill small level={j.alert.bpm_alert ? 'critical' : 'normal'} text={t(j.alert.bpm_alert ? 'st.ledOn' : 'st.ledOff')} /> : DASH} />
        <Field label={t('st.ledRange')} value={j ? `${j.alert.bpm_min} – ${j.alert.bpm_max} ${t('unit.bpm')}` : DASH} />
        <Field label={t('st.recorded')} value={j?.recorded_at ? `${fmt.date(j.recorded_at)} ${fmt.time(j.recorded_at)}` : DASH} />
        <Field label={t('st.uptime')} value={j ? `${Math.floor(j.uptime_s / 3600)} h ${Math.floor((j.uptime_s % 3600) / 60)} min` : DASH} />
        <Field label={t('st.images')} value={j?.id ?? DASH} />
      </Card>

      <SectionTitle title={t('st.modules')} />
      <Card>
        {MODULES.map((m) => {
          const bad = faults.has(m);
          return <Field key={m} label={t(`st.m.${m}`)} value={j ? <Row gap={6}><T v="small" color={bad ? p.danger : p.text}>{bad ? t('st.fault') : t('dev.diag.ok')}</T><Ionicons name={bad ? 'close-circle' : 'checkmark-circle'} size={16} color={bad ? p.danger : p.success} /></Row> : DASH} />;
        })}
      </Card>

      <Button title={t('st.tare')} icon="scale-outline" variant="secondary" onPress={tare} loading={busy === 'tare'} disabled={!online} style={{ marginTop: 16 }} />
      {!d.cloud && <Button title={t('st.report')} icon="code-slash-outline" variant="outline" onPress={() => Linking.openURL(`http://${cleanHost(d.ip ?? '')}/report`)} disabled={!online} style={{ marginTop: 8 }} />}
      {!d.cloud && <Button title={t('st.changeIp')} icon="globe-outline" variant="outline" onPress={() => { setIp(d.ip ?? ''); setMsg(undefined); setIpOpen(true); }} style={{ marginTop: 8 }} />}
      <Button title={t('dev.remove')} icon="trash-outline" variant="ghost" onPress={remove} style={{ marginTop: 8 }} />

      <Sheet visible={pairOpen} onClose={() => setPairOpen(false)} title={t('dev.pairTitle')}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}><AnimalPicker value={pairWith} onChange={setPairWith} allowNone /></ScrollView>
        <Button title={t('common.save')} icon="link" style={{ marginTop: 16 }} onPress={() => { pair(d.id, pairWith); haptic.success(); setPairOpen(false); }} />
      </Sheet>
      <Sheet visible={ipOpen} onClose={() => setIpOpen(false)} title={t('st.changeIp')}>
        <T v="small" style={{ marginBottom: 12 }}>{t('st.ipHint')}</T>
        <Input icon="globe-outline" label={t('wifi.ip')} value={ip} onChangeText={setIp} placeholder="192.168.100.41" autoCapitalize="none" keyboardType="url" />
        {msg && <Notice tone={msg.tone} text={msg.text} style={{ marginBottom: 12 }} />}
        <Button title={t('wifi.connect')} icon="link" onPress={saveIp} loading={busy === 'ip'} disabled={!ip.trim()} />
      </Sheet>
    </Screen>
  );
}
