import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as SMS from 'expo-sms';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, IconBtn, Input, Notice, Pill, Row, Sheet, T, haptic } from '@/components/ui';
import { OsmMap, type MapData } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp, useCurrentUser, useLive } from '@/store';
import { haversine } from '@/services/geo';
import { declareFire } from '@/services/fire';
import { fetchWeather } from '@/services/weather';
import { NearestPolice } from '@/components/NearestPolice';
import type { Farm, FireEvent } from '@/types';

const M_PER_DEG = 111320;
const move = (lat: number, lng: number, bearingDeg: number, m: number) => {
  const b = (bearingDeg * Math.PI) / 180;
  return { lat: lat + (m * Math.cos(b)) / M_PER_DEG, lng: lng + (m * Math.sin(b)) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180)) };
};
const bearing = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const y = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), x = b.lat - a.lat;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};
const DANGER = 300, WATCH = 800;

/** Safe gathering point: away from the fire and upwind of it (fires spread downwind). */
function autoAssembly(farm: Farm, fire: FireEvent, windFrom?: number) {
  const away = haversine(fire.lat, fire.lng, farm.lat, farm.lng) > 20 ? bearing(fire, farm) : (windFrom ?? 0);
  let b = away;
  if (windFrom != null) {
    const ux = Math.sin((away * Math.PI) / 180) + Math.sin((windFrom * Math.PI) / 180);
    const uy = Math.cos((away * Math.PI) / 180) + Math.cos((windFrom * Math.PI) / 180);
    b = ((Math.atan2(ux, uy) * 180) / Math.PI + 360) % 360;
  }
  return move(farm.lat, farm.lng, b, 600);
}

export default function Evacuation() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const me = useCurrentUser();
  const farms = useApp((s) => s.farms).filter((f) => (me?.role === 'vet' || me?.farmIds.includes(f.id)));
  const fires = useApp((s) => s.fires);
  const weather = useApp((s) => s.weather);
  const neighbours = useApp((s) => s.settings.neighbours);
  const setSettings = useApp((s) => s.setSettings);
  const upsertFarm = useApp((s) => s.upsertFarm);
  const resolveFire = useApp((s) => s.resolveFire);
  const animals = useAnimals().filter((a) => a.deviceId);
  const latest = useLive((s) => s.latest);
  const active = fires.find((f) => f.active && farms.some((x) => x.id === f.farmId));
  const [farmId, setFarmId] = useState(active?.farmId ?? farms[0]?.id);
  const farm = farms.find((f) => f.id === farmId);
  const fire = fires.find((f) => f.active && f.farmId === farmId);
  const [tap, setTap] = useState<null | 'fire' | 'assembly'>(null);
  const [nbOpen, setNbOpen] = useState(false);
  const [nbDraft, setNbDraft] = useState('');
  const [smsInfo, setSmsInfo] = useState<string>();
  const w = farm ? weather[farm.id] : undefined;
  const windFrom = w?.windNow?.dir ?? w?.days[0]?.windDir;

  useEffect(() => { if (farm && !w) fetchWeather(farm).catch(() => {}); }, [farm?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const assembly = farm && fire ? (farm.assembly ?? autoAssembly(farm, fire, windFrom)) : farm?.assembly;
  const herd = animals.filter((a) => a.farmId === farmId && latest[a.id]).map((a) => {
    const r = latest[a.id];
    const dFire = fire ? haversine(fire.lat, fire.lng, r.lat, r.lng) : Infinity;
    const dSafe = assembly ? haversine(assembly.lat, assembly.lng, r.lat, r.lng) : 0;
    return { a, r, dFire, dSafe, risk: dFire < DANGER ? 'danger' : dFire < WATCH ? 'watch' : 'safe' as const };
  }).sort((x, y) => x.dFire - y.dFire);
  const tick = Math.floor(Date.now() / 5000);

  const data: MapData = useMemo(() => ({
    satellite: true,
    markers: [
      ...(farm ? [{ id: `farm-${farm.id}`, lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...(fire ? [{ id: 'fire', lat: fire.lat, lng: fire.lng, label: '', color: '#EF4444', kind: 'fire' as const }] : []),
      ...(assembly ? [{ id: 'assembly', lat: assembly.lat, lng: assembly.lng, label: t('evac.assembly'), color: '#059669', kind: 'safe' as const }] : []),
      ...herd.map((h) => ({ id: h.a.id, lat: h.r.lat, lng: h.r.lng, label: h.a.name, color: h.risk === 'danger' ? '#DC2626' : h.risk === 'watch' ? '#F59E0B' : '#10B981' })),
    ],
    circles: fire ? [
      { id: 'watch', lat: fire.lat, lng: fire.lng, radius: WATCH, color: '#F59E0B', label: t('evac.watchZone'), fill: 0.08 },
      { id: 'danger', lat: fire.lat, lng: fire.lng, radius: DANGER, color: '#DC2626', label: t('evac.dangerZone'), fill: 0.25 },
    ] : [],
    tracks: assembly ? herd.filter((h) => h.risk !== 'safe').map((h) => ({ id: `r-${h.a.id}`, color: '#22C55E', dash: true, pts: [{ lat: h.r.lat, lng: h.r.lng }, assembly] })) : [],
    polygons: [],
    fit: true,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [farmId, fire?.id, assembly?.lat, assembly?.lng, tick, herd.length]);

  const smsText = () => farm ? t('evac.smsText', { farm: farm.name, w: farm.wilaya, url: `https://maps.google.com/?q=${(fire?.lat ?? farm.lat).toFixed(5)},${(fire?.lng ?? farm.lng).toFixed(5)}` }) : '';
  const warnNeighbours = async () => {
    if (!neighbours.length) { setNbOpen(true); return; }
    haptic.impact();
    if (Platform.OS !== 'web' && await SMS.isAvailableAsync()) {
      const r = await SMS.sendSMSAsync(neighbours, smsText());
      setSmsInfo(t(r.result === 'cancelled' ? 'evac.smsCancelled' : 'evac.smsSent'));
    } else {
      Linking.openURL(`sms:${neighbours.join(',')}?body=${encodeURIComponent(smsText())}`).catch(() => setSmsInfo(t('evac.smsUnavailable')));
    }
  };

  const danger = herd.filter((h) => h.risk === 'danger').length;
  const watch = herd.filter((h) => h.risk === 'watch').length;
  const cardinal = (deg: number) => t(`evac.dir.${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]}`);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ height: '46%' }}>
        <OsmMap data={data} onMapPress={(lat, lng) => {
          if (!farm || !tap) return;
          haptic.impact();
          if (tap === 'fire') declareFire(farm, lat, lng, 'manual', 1);
          else upsertFarm({ ...farm, assembly: { lat, lng } });
          setTap(null);
        }} />
        <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          <Row style={{ paddingHorizontal: 14, paddingTop: 6 }} gap={8}>
            <IconBtn icon="arrow-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} label={t('common.back')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flex: 1 }}>
              {farms.map((f) => <Chip key={f.id} icon="business-outline" label={f.name} active={f.id === farmId} onPress={() => setFarmId(f.id)} />)}
            </ScrollView>
          </Row>
          {tap && <Notice tone="warning" icon="hand-left-outline" text={t(tap === 'fire' ? 'evac.tapFire' : 'evac.tapAssembly')} style={{ margin: 14 }} />}
        </SafeAreaView>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
        {fire ? (
          <Card tone="night" style={{ backgroundColor: '#7F1D1D' }}>
            <Row gap={10}>
              <Ionicons name="flame" size={28} color="#FDBA74" />
              <View style={{ flex: 1 }}>
                <T v="h3" color="#fff">{t('evac.active')}</T>
                <T v="caption" color="rgba(255,255,255,0.8)">{t(`fire.src.${fire.source}`)} · {fmt.dateTime(fire.date)} · {Math.round(fire.score * 100)} %</T>
              </View>
            </Row>
            <Row gap={8} style={{ marginTop: 12 }} wrap>
              <Pill text={t('evac.nDanger', { n: danger })} color="#fff" bg="#DC2626" small />
              <Pill text={t('evac.nWatch', { n: watch })} color="#0F172A" bg="#FBBF24" small />
              <Pill text={t('evac.nSafe', { n: herd.length - danger - watch })} color="#fff" bg="#059669" small />
              {windFrom != null && <Pill icon="navigate-outline" text={t('evac.wind', { d: cardinal(windFrom), v: Math.round(w?.windNow?.speed ?? w?.days[0]?.windMax ?? 0) })} color="#fff" bg="rgba(255,255,255,0.18)" small />}
            </Row>
          </Card>
        ) : (
          <Card>
            <Row gap={10}>
              <Ionicons name="shield-checkmark" size={26} color={p.success} />
              <View style={{ flex: 1 }}>
                <T v="h3">{t('evac.noFire')}</T>
                <T v="caption">{t('evac.noFireSub')}</T>
              </View>
            </Row>
          </Card>
        )}

        <Row gap={10}>
          <Pressable onPress={() => { haptic.impact(); Linking.openURL('tel:14'); }} style={{ flex: 1, height: 64, borderRadius: 18, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }}>
            <Ionicons name="call" size={22} color="#fff" />
            <View>
              <T v="bodyStrong" color="#fff">{t('evac.call14')}</T>
              <T v="caption" color="rgba(255,255,255,0.85)">{t('evac.civil')}</T>
            </View>
          </Pressable>
          <Pressable onPress={warnNeighbours} style={{ flex: 1, height: 64, borderRadius: 18, backgroundColor: p.surface, borderWidth: 1.5, borderColor: '#F59E0B', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }}>
            <Ionicons name="chatbubbles" size={22} color="#D97706" />
            <View>
              <T v="bodyStrong">{t('evac.sms')}</T>
              <T v="caption">{t('evac.nNeighbours', { n: neighbours.length })}</T>
            </View>
          </Pressable>
        </Row>
        {!!smsInfo && <Notice tone="success" text={smsInfo} />}
        {farm && <NearestPolice lat={fire?.lat ?? farm.lat} lng={fire?.lng ?? farm.lng} n={1} compact />}

        {fire && herd.length > 0 && (
          <Card>
            <T v="title" style={{ marginBottom: 8 }}>{t('evac.order')}</T>
            {herd.map((h, i) => (
              <Row key={h.a.id} gap={10} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: p.border }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: h.risk === 'danger' ? '#DC2626' : h.risk === 'watch' ? '#F59E0B' : '#10B981' }} />
                <T v="bodyStrong" style={{ flex: 1 }}>{h.a.name}</T>
                <T v="caption">{t('evac.dist', { f: Math.round(h.dFire), s: Math.round(h.dSafe) })}</T>
              </Row>
            ))}
          </Card>
        )}

        <Row gap={10}>
          {fire ? (
            <Button small variant="outline" icon="checkmark-done" title={t('evac.contained')} onPress={() => { haptic.success(); resolveFire(fire.id); }} style={{ flex: 1 }} />
          ) : (
            <Button small icon="flame-outline" title={t('evac.declare')} onPress={() => setTap('fire')} style={{ flex: 1, backgroundColor: '#EA580C' }} />
          )}
          <Button small variant="outline" icon="flag-outline" title={t('evac.setAssembly')} onPress={() => setTap('assembly')} style={{ flex: 1 }} />
        </Row>
        <Button small variant="secondary" icon="videocam-outline" title={t('evac.openWatch')} onPress={() => router.push('/surveillance')} />
        <Notice icon="information-circle-outline" text={t('evac.note')} />
      </ScrollView>

      <Sheet visible={nbOpen} onClose={() => setNbOpen(false)} title={t('evac.neighbours')}>
        <T v="small" style={{ marginBottom: 10 }}>{t('evac.neighboursSub')}</T>
        {neighbours.map((n) => (
          <Row key={n} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <T v="bodyStrong">{n}</T>
            <IconBtn icon="trash-outline" size={34} onPress={() => setSettings({ neighbours: neighbours.filter((x) => x !== n) })} label={t('common.delete')} />
          </Row>
        ))}
        <Input label={t('evac.phone')} icon="call-outline" keyboardType="phone-pad" value={nbDraft} onChangeText={setNbDraft} placeholder="+213 6xx xx xx xx" />
        <Button title={t('evac.addNeighbour')} icon="add" disabled={nbDraft.replace(/\D/g, '').length < 9} onPress={() => { setSettings({ neighbours: [...neighbours, nbDraft.trim()] }); setNbDraft(''); haptic.success(); }} />
      </Sheet>
    </View>
  );
}
