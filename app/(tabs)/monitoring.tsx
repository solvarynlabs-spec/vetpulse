import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { AnimatedNumber, FadeIn, Heartbeat, Card, EmptyState, IconBtn, LevelPill, Notice, Pill, Row, Screen, Segmented, StatusDot, T, type IonName } from '@/components/ui';
import { AnimalPicker, DeviceBadge, useAnimalStatus } from '@/components/animal';
import { PageHero, GlassIcon } from '@/components/PageHero';
import { photoSource } from '@/data/photos';
import { AxisTrace, EcgStrip, LineChart, PressureMap } from '@/components/charts';
import { LiveCameraCard } from '@/components/LiveCamera';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp, useLive } from '@/store';
import { MeasureReport } from '@/components/MeasureReport';
import { fetchEcgStrip, fetchHistory } from '@/services/api';
import { useStations } from '@/services/station';
import { StationPhoto, StationPressure, StationRhythm } from '@/components/StationCards';
import type { Animal, Level } from '@/types';

type Range = 'live' | '24h' | '7d' | '30d';
const HOURS: Record<Exclude<Range, 'live'>, number> = { '24h': 24, '7d': 168, '30d': 720 };

export default function Monitoring() {
  const params = useLocalSearchParams<{ id?: string }>();
  const animals = useAnimals().filter((a) => a.deviceId);
  const [id, setId] = useState<string | undefined>(params.id ?? animals[0]?.id);
  useEffect(() => { if (params.id) setId(params.id); }, [params.id]);
  const { t } = useI18n();
  const router = useRouter();
  const animal = animals.find((a) => a.id === id) ?? animals[0];
  return (
    <Screen>
      <PageHero
        source={photoSource(animal?.photo)}
        eyebrow={t('mon.title')}
        title={animal?.name ?? t('mon.title')}
        subtitle={animal ? `${animal.tag} · ${t(`species.${animal.species}`)} ${animal.breed}` : t('mon.sub')}
        right={animal ? <Pressable onPress={() => router.push({ pathname: '/thresholds', params: { id: animal.id } })}><GlassIcon><Ionicons name="options" size={19} color="#fff" /></GlassIcon></Pressable> : undefined}
      >
        {animal && <HeroVitals animal={animal} />}
      </PageHero>
      <Card pad={10} style={{ marginTop: 14, marginBottom: 14 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <AnimalPicker value={animal?.id} onChange={(x) => x && setId(x)} withDevice />
        </ScrollView>
      </Card>
      {animal ? <AnimalMonitor key={animal.id} animal={animal} /> : <EmptyState icon="pulse-outline" title={t('mon.noDevice')} text={t('mon.noDeviceSub')} action={t('dev.pair')} onAction={() => router.push('/devices')} />}
    </Screen>
  );
}

function HeroVitals({ animal }: { animal: Animal }) {
  const p = useTheme();
  const { t } = useI18n();
  const { latest: r, level } = useAnimalStatus(animal);
  const items = [
    { icon: 'heart' as const, c: '#EF4444', n: r?.hr, d: 0, u: 'bpm' },
    { icon: 'thermometer' as const, c: '#F59E0B', n: r?.temp, d: 1, u: '°C' },
    { icon: 'walk' as const, c: '#10B981', n: r?.station ? undefined : r?.activity, d: 0, u: '/100' },
  ];
  return (
    <Card pad={14}>
      <Row style={{ justifyContent: 'space-between' }}>
        {items.map((x) => (
          <View key={x.icon} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: x.c + (p.dark ? '26' : '14'), alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
              {x.icon === 'heart' ? <Heartbeat bpm={r?.hr} size={17} /> : <Ionicons name={x.icon} size={17} color={x.c} />}
            </View>
            <Row gap={3} style={{ alignItems: 'flex-end' }}>{x.n !== undefined ? <AnimatedNumber v="h2" value={x.n} decimals={x.d} duration={600} /> : <T v="h2">—</T>}<T v="caption" style={{ marginBottom: 3 }}>{x.u}</T></Row>
          </View>
        ))}
        <View style={{ alignItems: 'center', justifyContent: 'center', flex: 1 }}>
          <LevelPill level={level} small />
          {r ? <T v="caption" style={{ marginTop: 6 }}>{t('common.real')}</T> : null}
        </View>
      </Row>
    </Card>
  );
}

function ParamCard({ icon, color, title, value, unit, level, children, right }: { icon: IonName; color: string; title: string; value: string; unit: string; level?: Level; children?: React.ReactNode; right?: React.ReactNode }) {
  const p = useTheme();
  return (
    <FadeIn>
    <Card style={{ marginBottom: 12 }}>
      <Row style={{ marginBottom: 10 }}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={17} color={color} />
        </View>
        <T v="title" style={{ flex: 1 }}>{title}</T>
        {right}
        {level && <LevelPill level={level} small />}
      </Row>
      <Row gap={4} style={{ alignItems: 'flex-end', marginBottom: 6 }}>
        <T v="metric">{value}</T>
        <T v="small" color={p.textMuted} style={{ marginBottom: 4 }}>{unit}</T>
      </Row>
      {children}
    </Card>
    </FadeIn>
  );
}

function AnimalMonitor({ animal }: { animal: Animal }) {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const [range, setRange] = useState<Range>('live');
  const { latest: r, th, device, level } = useAnimalStatus(animal);
  const buffer = useLive((s) => s.buffer[animal.id]) ?? [];
  // stored telemetry from the server (TimescaleDB)
  const [srv, setSrv] = useState<{ t: number; hr: number; temp: number; activity: number; rest: number }[] | null>(null);
  const [srvState, setSrvState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  useEffect(() => {
    if (range === 'live') { setSrv(null); setSrvState('idle'); return; }
    let alive = true;
    setSrvState('loading');
    fetchHistory(animal.id, HOURS[range])
      .then((rows) => { if (!alive) return; setSrv(rows.filter((r) => r.temp_c != null).map((r) => ({ t: new Date(r.ts).getTime(), hr: r.hr ?? NaN, temp: r.temp_c ?? NaN, activity: r.activity ?? NaN, rest: 100 - (r.activity ?? 0) }))); setSrvState('ok'); })
      .catch(() => { if (alive) setSrvState('error'); });
    return () => { alive = false; };
  }, [animal.id, range]);
  const hist = srv && srv.length ? srv : null;
  // last 8-second ECG strip sent by the station (once a minute)
  const direct = useStations((s) => (device ? s.live[device.id] : undefined));
  const [stored, setEcg] = useState<{ ts: string; fs: number; samples: number[] } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => fetchEcgStrip(animal.id).then((e) => { if (alive) setEcg(e); }).catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => { alive = false; clearInterval(id); };
  }, [animal.id]);
  // a station on the same Wi-Fi gives its ECG live; otherwise the last strip stored on the server
  const ecg = direct?.online && direct.ecg.length > 10 ? { ts: new Date(direct.at ?? 0).toISOString(), fs: direct.fs, samples: direct.ecg.map((x) => x * 1000) } : stored;
  const minuteKey = Math.floor(Date.now() / 60000); // refresh history each minute
  void minuteKey;

  const series = (k: 'hr' | 'temp' | 'activity' | 'rest') => (hist ? hist.map((x) => x[k]) : buffer.map((x) => (k === 'rest' ? 100 - x.activity : x[k])));
  const times = hist ? hist.map((x) => x.t) : buffer.map((x) => x.t);
  const lvl = (bad: boolean, warn: boolean): Level => (bad ? 'critical' : warn ? 'watch' : 'normal');

  if (!r) return (
    <Card><Row gap={10}><StatusDot color={p.warning} pulse /><T v="small">{device?.state === 'connected' ? t('mon.waiting') : t('mon.deviceOff')}</T></Row>
      {device && device.state !== 'connected' && <T v="caption" color={p.primary} style={{ marginTop: 10 }} onPress={() => router.push(`/devices/${device.id}`)}>{t('dev.manage')} ›</T>}
    </Card>
  );

  const asym = Math.abs(r.pressure[2] - r.pressure[3]) + Math.abs(r.pressure[0] - r.pressure[1]);

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <Row gap={8}><LevelPill level={level} /><DeviceBadge device={device} /></Row>
        <Pill small level="normal" text={t('common.real')} />
      </Row>
      <Segmented<Range> value={range} onChange={setRange} options={[{ key: 'live', label: t('range.live') }, { key: '24h', label: '24 h' }, { key: '7d', label: t('range.7d') }, { key: '30d', label: t('range.30d') }]} />
      {range !== 'live' && srvState === 'error' && <Notice tone="warning" text={t('mon.realHistory')} style={{ marginTop: 10 }} />}
      {range !== 'live' && srvState === 'ok' && <Notice tone={srv?.length ? 'success' : 'info'} icon="server-outline" text={srv?.length ? t('mon.serverHistory', { n: srv.length }) : t('mon.noHistory')} style={{ marginTop: 10 }} />}
      <View style={{ height: 12 }} />

      {(r.station || direct?.json) && <MeasureReport animal={animal} live={direct} ready />}

      {/* ECG */}
      <Card tone="night" style={{ marginBottom: 12 }}>
        <Row style={{ marginBottom: 10 }}>
          <Heartbeat bpm={r.hr} size={18} color="#34D399" />
          <T v="title" color="#fff" style={{ flex: 1 }}>{t('mon.ecg')}</T>
          <T v="caption" color="rgba(255,255,255,0.6)">{ecg ? `${ecg.fs} Hz · ${fmt.time(ecg.ts)}` : '125 Hz'}</T>
        </Row>
        {ecg && ecg.samples.length > 10 ? <EcgStrip samples={ecg.samples} fs={ecg.fs} height={140} /> : <View style={{ height: 140, borderRadius: 14, backgroundColor: '#06120E', alignItems: 'center', justifyContent: 'center', padding: 16 }}><T v="small" color="rgba(255,255,255,0.7)" center>{t('mon.noEcg')}</T></View>}
        <Row style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <View>
            <T v="caption" color="rgba(255,255,255,0.6)">{t('param.hr')}</T>
            <Row gap={6} style={{ alignItems: 'flex-end' }}><T v="metric" color={r.hr > th.hrMax ? '#F87171' : '#fff'}>{r.hr}</T><T v="small" color="rgba(255,255,255,0.6)" style={{ marginBottom: 4 }}>{t('unit.bpm')}</T></Row>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="caption" color="rgba(255,255,255,0.6)">{t('mon.normalRange')}</T>
            <T v="bodyStrong" color="#fff">{th.hrMin}–{th.hrMax} {t('unit.bpm')}</T>
          </View>
        </Row>
      </Card>

      {direct?.json && (
        <View style={{ marginBottom: 12 }}>
          <StationRhythm live={direct} />
          <T v="title" style={{ marginTop: 16, marginBottom: 8 }}>{t('st.camera')}</T>
          <StationPhoto live={direct} host={device?.cloud ? undefined : device?.ip} />
          <T v="title" style={{ marginTop: 16, marginBottom: 8 }}>{t('st.m.fsr')}</T>
          <StationPressure live={direct} />
        </View>
      )}

      <LiveCameraCard animal={animal} />

      <ParamCard icon="heart" color="#EF4444" title={t('param.hr')} value={`${r.hr}`} unit="bpm" level={lvl(r.hr > th.hrMax * 1.25, r.hr > th.hrMax || r.hr < th.hrMin)}>
        <LineChart data={series('hr')} times={times} color="#EF4444" limit={th.hrMax} limitLow={th.hrMin} unit="bpm" />
      </ParamCard>

      <ParamCard icon="thermometer" color="#F59E0B" title={t(r.station ? 'st.skin' : 'param.temp')} value={r.temp.toFixed(1)} unit="°C" level={lvl(r.temp >= th.tempMax + 0.6, r.temp > th.tempMax || (!r.station && r.temp < th.tempMin - 0.5))}>
        <LineChart data={series('temp')} times={times} color="#F59E0B" limit={th.tempMax} limitLow={r.station ? undefined : th.tempMin} unit="°C" decimals={1} />
        {r.station && <T v="caption" style={{ marginTop: 8 }}>{t('st.skinNote')}</T>}
      </ParamCard>

      {!r.station && (<>
      <ParamCard icon="footsteps" color="#F97316" title={t('param.pressure')} value={asym.toFixed(1)} unit={t('mon.asymUnit')} level={lvl(asym > th.asymmetryMax * 1.5, asym > th.asymmetryMax)}>
        <View style={{ alignItems: 'center' }}><PressureMap pressure={r.pressure} size={200} /></View>
        <T v="caption" center>{t('mon.pressureHint', { max: th.asymmetryMax })}</T>
      </ParamCard>

      <ParamCard icon="walk" color="#10B981" title={t('param.activity')} value={`${r.activity}`} unit={`/100 · ${r.steps} ${t('mon.steps')}`} level={lvl(false, r.activity < th.activityMin * 0.6)}>
        <LineChart data={series('activity')} times={times} color="#10B981" limitLow={th.activityMin} unit="/100" />
      </ParamCard>

      <ParamCard icon="speedometer" color="#EF4444" title={t('mon.accel')} value={Math.hypot(...r.accel).toFixed(2)} unit="g">
        <AxisTrace samples={buffer.slice(-60).map((x) => x.accel)} unit="g" />
      </ParamCard>

      <ParamCard icon="sync" color="#3B82F6" title={t('mon.gyro')} value={Math.hypot(...r.gyro).toFixed(1)} unit="°/s">
        <AxisTrace samples={buffer.slice(-60).map((x) => x.gyro)} unit="°/s" />
      </ParamCard>

      <ParamCard icon="bed" color="#8B5CF6" title={t('mon.rest')} value={`${Math.floor(r.restMin / 60)} h ${String(r.restMin % 60).padStart(2, '0')}`} unit={t('mon.today')} level={lvl(false, r.restMin > th.restMaxMin)}>
        <LineChart data={series('rest')} times={times} color="#8B5CF6" unit="%" />
      </ParamCard>

      </>)}

      <ParamCard icon="navigate" color="#0EA5E9" title={r.station ? t('st.m.gps') : t('mon.moves')} value={r.station ? '' : (r.distanceM / 1000).toFixed(2)} unit={r.station ? '' : `km ${t('mon.today')}`} right={<T v="caption" color={p.primary} onPress={() => router.push({ pathname: '/map', params: { focus: animal.id } })}>{t('mon.openMap')} ›</T>}>
        <T v="caption">{t('st.m.gps')} {r.lat.toFixed(5)}, {r.lng.toFixed(5)} · {fmt.time(r.t)}</T>
      </ParamCard>
    </View>
  );
}
