import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { Button, Card, EmptyState, Field, Header, LevelPill, Notice, Row, Screen, SectionTitle, T } from '@/components/ui';
import { LineChart } from '@/components/charts';
import { useTheme, levelColor } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useCurrentUser, useLive } from '@/store';
import { tk } from '@/services/alerts';
import { photoSource } from '@/data/photos';
import { contactVet } from '@/services/contact';
import { alertText } from '@/services/send';
import { SendButton } from '@/components/SendSheet';
import { NearestPolice } from '@/components/NearestPolice';

export default function AlertDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const me = useCurrentUser();
  const al = useApp((s) => s.alerts.find((a) => a.id === id));
  const a = useApp((s) => s.animals.find((x) => x.id === al?.animalId));
  const thMap = useApp((s) => s.thresholds);
  const farmOfAnimal = useApp((s) => s.farms.find((f) => f.id === a?.farmId));
  const markAlert = useApp((s) => s.markAlert);
  const buffer = useLive((s) => (al ? s.buffer[al.animalId] : undefined)) ?? [];
  useEffect(() => { if (al && !al.read) markAlert(al.id, true); }, [al, markAlert]);

  const series = useMemo(() => {
    if (!al || !a) return null;
    const key = al.param === 'hr' ? 'hr' : al.param === 'temp' ? 'temp' : al.param === 'gait' ? 'asym' : al.param === 'activity' ? 'activity' : null;
    if (!key) return null;
    return { data: buffer.map((x) => (key === 'asym' ? Math.abs(x.pressure[2] - x.pressure[3]) + Math.abs(x.pressure[0] - x.pressure[1]) : x[key])), times: buffer.map((x) => x.t), key };
  }, [al, a, buffer]);

  if (al && !a) return <FarmAlertDetail id={al.id} />;
  if (!al || !a) return <Screen><Header /><EmptyState title={t('alerts.notFound')} /></Screen>;
  const th = thresholdsFor(a, thMap);
  const c = levelColor(p, al.level);
  const limit = al.param === 'hr' ? th.hrMax : al.param === 'temp' ? th.tempMax : al.param === 'gait' ? th.asymmetryMax : al.param === 'activity' ? th.activityMin : undefined;

  return (
    <Screen>
      <Header title={t('alerts.detail')} />
      <Card style={{ borderLeftWidth: 5, borderLeftColor: c }}>
        <Row gap={12}>
          <Image source={photoSource(a.photo)} style={{ width: 58, height: 58, borderRadius: 16 }} contentFit="cover" />
          <View style={{ flex: 1 }}>
            <T v="h3">{a.name}</T>
            <T v="caption">{a.tag}</T>
          </View>
          <LevelPill level={al.level} />
        </Row>
        <T v="h2" style={{ marginTop: 14 }}>{tk(t, al.message)}</T>
        <Field label={t('alerts.param')} value={t(`param.${al.param}`)} />
        <Field label={t('alerts.measured')} value={al.value} />
        <Field label={t('alerts.date')} value={fmt.dateTime(al.date)} />
        <Field label={t('alerts.severity')} value={t(`level.${al.level}`)} />
      </Card>

      <SectionTitle title={t('alerts.evidence')} />
      <Card>
        <T v="body">{tk(t, al.evidence)}</T>
        {series && series.data.length > 1 && (
          <View style={{ marginTop: 12 }}>
            <LineChart data={series.data} times={series.times} color={c} limit={al.param === 'activity' ? undefined : limit} limitLow={al.param === 'activity' ? limit : undefined} decimals={series.key === 'temp' || series.key === 'asym' ? 1 : 0} />
          </View>
        )}
      </Card>

      <SectionTitle title={t('alerts.action')} />
      <Card>
        <Row gap={10} center={false}>
          <Ionicons name="medkit-outline" size={20} color={p.primary} />
          <T v="body" style={{ flex: 1 }}>{t(al.action)}</T>
        </Row>
      </Card>
      {(al.param === 'theft' || al.param === 'geofence') && farmOfAnimal && (
        <View style={{ marginTop: 14 }}><NearestPolice lat={farmOfAnimal.lat} lng={farmOfAnimal.lng} /></View>
      )}
      <Notice tone="warning" icon="shield-half-outline" text={t('ai.disclaimer')} style={{ marginTop: 14 }} />
      <Button title={t('alerts.openMonitoring')} icon="pulse" onPress={() => router.push({ pathname: '/(tabs)/monitoring', params: { id: a.id } })} style={{ marginTop: 14 }} />
      {al.param === 'geofence' && <Button title={t('animal.locate')} icon="navigate" variant="secondary" onPress={() => router.push({ pathname: '/map', params: { focus: a.id } })} style={{ marginTop: 8 }} />}
      <SendButton content={() => ({ title: `${a.name} — ${t(`param.${al.param}`)}`, text: alertText(al, a, farmOfAnimal, t, fmt, wil), animalId: a.id, farmId: a.farmId })} style={{ marginTop: 8 }} />
      {me?.role !== 'vet' && al.level !== 'normal' && <Button title={t('ai.contactVet')} icon="call" variant="danger" onPress={() => contactVet(router, a)} style={{ marginTop: 8 }} />}
      <Button title={t('alerts.markUnread')} variant="ghost" onPress={() => { markAlert(al.id, false); router.back(); }} style={{ marginTop: 8 }} />
    </Screen>
  );
}

/** Alerts that concern the whole farm (fire, intrusion, heatwave, epidemic…). */
function FarmAlertDetail({ id }: { id: string }) {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const al = useApp((s) => s.alerts.find((a) => a.id === id))!;
  const farm = useApp((s) => s.farms.find((f) => `farm:${f.id}` === al.animalId || f.id === al.farmId));
  const c = levelColor(p, al.level);
  const target = al.param === 'fire' ? '/evacuation' : al.param === 'heatwave' ? '/weather' : al.param === 'epidemic' ? '/epidemic' : al.param === 'vaccine' ? '/vaccines' : al.param === 'estrus' || al.param === 'calving' ? '/repro' : '/surveillance';
  return (
    <Screen>
      <Header title={t('alerts.detail')} />
      <Card style={{ borderLeftWidth: 5, borderLeftColor: c }}>
        <Row gap={12}>
          <View style={{ width: 58, height: 58, borderRadius: 16, backgroundColor: c + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={al.param === 'fire' ? 'flame' : al.param === 'heatwave' ? 'sunny' : al.param === 'epidemic' ? 'pulse' : 'shield'} size={28} color={c} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="h3">{farm?.name ?? t('alerts.farm')}</T>
            <T v="caption">{wil(farm?.wilaya)}</T>
          </View>
          <LevelPill level={al.level} />
        </Row>
        {al.photo && <Image source={{ uri: al.photo }} style={{ height: 180, borderRadius: 14, marginTop: 12 }} contentFit="cover" />}
        <T v="h2" style={{ marginTop: 14 }}>{tk(t, al.message)}</T>
        <Field label={t('alerts.param')} value={t(`param.${al.param}`)} />
        <Field label={t('alerts.measured')} value={al.value} />
        <Field label={t('alerts.date')} value={fmt.dateTime(al.date)} />
      </Card>
      <SectionTitle title={t('alerts.evidence')} />
      <Card><T v="body">{tk(t, al.evidence)}</T></Card>
      <SectionTitle title={t('alerts.action')} />
      <Card><Row gap={10} center={false}><Ionicons name="medkit-outline" size={20} color={p.primary} /><T v="body" style={{ flex: 1 }}>{t(al.action)}</T></Row></Card>
      {farm && ['intrusion', 'theft', 'predator', 'fire'].includes(al.param) && (
        <View style={{ marginTop: 14 }}><NearestPolice lat={farm.lat} lng={farm.lng} /></View>
      )}
      <Button title={t(`alerts.open.${al.param === 'fire' ? 'fire' : 'tool'}`)} icon={al.param === 'fire' ? 'navigate' : 'arrow-forward'} onPress={() => router.push(target as never)} style={{ marginTop: 14, ...(al.param === 'fire' ? { backgroundColor: '#DC2626' } : {}) }} />
      <SendButton content={() => ({ title: `${farm?.name ?? 'VetPulse'} — ${t(`param.${al.param}`)}`, text: alertText(al, undefined, farm, t, fmt, wil), image: al.photo, farmId: farm?.id })} style={{ marginTop: 8 }} />
    </Screen>
  );
}
