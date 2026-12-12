import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { Card, Field, Heartbeat, Pill, Row, T } from '@/components/ui';
import { BarChart, EcgStrip, LineChart } from '@/components/charts';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { photoUrl, stationVitals, type StationLive } from '@/services/station';

const DASH = '—';
const num = (x: number | null | undefined, n = 0) => (x == null ? DASH : x.toFixed(n));

/** Live ECG with its R peaks, as received in sensors.ad8232.recording. */
export function StationEcg({ live }: { live?: StationLive }) {
  const { t } = useI18n();
  const e = live?.json?.sensors.ad8232;
  const v = live?.json ? stationVitals(live.json) : undefined;
  const first = live ? live.ecgEnd - live.ecg.length : 0;
  return (
    <Card tone="night">
      <Row style={{ marginBottom: 10 }}>
        <Heartbeat bpm={v?.hr ?? undefined} size={18} color="#34D399" />
        <T v="bodyStrong" color="#fff" style={{ flex: 1 }}>{e ? t(`st.q.${e.signal_quality}`) : DASH}</T>
        <T v="caption" color="rgba(255,255,255,0.6)">{live?.fs ?? 250} Hz</T>
      </Row>
      {live && live.ecg.length > 10
        ? <EcgStrip samples={live.ecg.map((x) => x * 1000)} fs={live.fs} height={150} peaks={live.peaks.map((k) => k - first)} />
        : <View style={{ height: 150, borderRadius: 14, backgroundColor: '#06120E', alignItems: 'center', justifyContent: 'center', padding: 16 }}><T v="small" color="rgba(255,255,255,0.7)" center>{e?.electrodes.leads_off ? t('st.leadsOff') : t('st.noEcg')}</T></View>}
      {live && live.ecg.length > 10 && (
        <Row style={{ marginTop: 8, justifyContent: 'space-between' }}>
          <T v="caption" color="rgba(255,255,255,0.6)">{t('st.peaks')}</T>
          <T v="caption" color="rgba(255,255,255,0.6)">{t('st.ecgScale', { s: (live.ecg.length / live.fs).toFixed(0), a: Math.min(...live.ecg).toFixed(2), b: Math.max(...live.ecg).toFixed(2) })}</T>
        </Row>
      )}
    </Card>
  );
}

/** sensors.ad8232.rhythm and electrodes. */
export function StationRhythm({ live }: { live?: StationLive }) {
  const p = useTheme();
  const { t } = useI18n();
  const e = live?.json?.sensors.ad8232;
  if (!e) return null;
  const r = e.rhythm;
  const off = (x: boolean) => <T v="small" color={x ? p.danger : p.success}>{t(x ? 'st.detached' : 'st.attached')}</T>;
  return (
    <Card style={{ marginTop: 10 }}>
      <Field label={t('st.hrRange')} value={r.heart_rate_min_bpm == null ? DASH : `${r.heart_rate_min_bpm} – ${num(r.heart_rate_max_bpm)} ${t('unit.bpm')}`} />
      <Field label={t('st.regularity')} value={t(`st.r.${r.regularity}`)} />
      <Field label={t('st.beats')} value={r.beats_analysed} />
      <Field label={t('st.rrMean')} value={r.rr_mean_ms == null ? DASH : `${r.rr_mean_ms} ms`} />
      <Field label="SDNN" value={r.sdnn_ms == null ? DASH : `${r.sdnn_ms} ms`} />
      <Field label="RMSSD" value={r.rmssd_ms == null ? DASH : `${r.rmssd_ms} ms`} />
      <Field label={t('st.loPlus')} value={off(e.electrodes.lo_plus_off)} />
      <Field label={t('st.loMinus')} value={off(e.electrodes.lo_minus_off)} />
      {r.rr_intervals_ms.length > 1 && (
        <View style={{ marginTop: 12 }}>
          <T v="bodyStrong" style={{ marginBottom: 8 }}>{t('st.rrChart')}</T>
          <BarChart data={r.rr_intervals_ms.map((x, i) => ({ label: `${i + 1}`, value: x }))} color="#EF4444" height={130} />
        </View>
      )}
      <T v="caption" style={{ marginTop: 8 }}>{t('st.ecgNote')}</T>
    </Card>
  );
}

/** Last photo of the ESP32-CAM. */
export function StationPhoto({ live, host }: { live?: StationLive; host?: string }) {
  const p = useTheme();
  const { t } = useI18n();
  const c = live?.json?.camera;
  const uri = live?.photo ?? (host && live?.json && c && c.image_bytes > 0 ? photoUrl(host, live.json) : undefined);
  return (
    <Card pad={0} style={{ overflow: 'hidden' }}>
      {uri
        ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: p.surface2 }} contentFit="cover" cachePolicy="none" accessibilityLabel={t('st.camera')} />
        : <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', padding: 16 }}><T v="small" center>{t('st.noPhoto')}</T></View>}
      {uri && c && c.image_bytes > 0 && (
        <Row style={{ padding: 12 }}>
          <T v="caption" style={{ flex: 1 }} color={c.status === 'ok' ? p.textMuted : p.warning}>{t(c.status === 'ok' ? 'st.photoAge' : 'st.photoStale', { s: c.image_age_s })}</T>
          <T v="caption">{(c.image_bytes / 1024).toFixed(1)} Ko</T>
        </Row>
      )}
    </Card>
  );
}

/** Pressure of the plate and whether an animal is on it. */
export function StationPressure({ live }: { live?: StationLive }) {
  const { t } = useI18n();
  const f = live?.json?.sensors.fsr;
  if (!f) return null;
  return (
    <Card>
      <Row gap={8} style={{ marginBottom: 6 }}>
        <T v="metric" style={{ flex: 1 }}>{num(f.pressure_kpa, 2)} <T v="small">kPa</T></T>
        <Pill small level={f.pressed ? 'normal' : undefined} text={t(f.pressed ? 'st.pressed' : 'st.notPressed')} />
      </Row>
      <Trend live={live} k="kpa" color="#F97316" unit="kPa" decimals={2} />
      <Field label={t('st.fsrState')} value={t(f.estimated ? 'st.estimated' : 'st.fsrCount', { n: f.valid_sensors })} />
    </Card>
  );
}

/** Curve of the last minutes received from the station. */
export function Trend({ live, k, color, unit, decimals = 0, limit, limitLow, height = 130 }: { live?: StationLive; k: 'hr' | 'skin' | 'air' | 'kpa'; color: string; unit: string; decimals?: number; limit?: number; limitLow?: number; height?: number }) {
  const pts = (live?.trend ?? []).filter((x) => x[k] != null);
  if (pts.length < 3) return null;
  return <LineChart data={pts.map((x) => x[k] as number)} times={pts.map((x) => x.t)} color={color} unit={unit} decimals={decimals} limit={limit} limitLow={limitLow} height={height} />;
}
