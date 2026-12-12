import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, Header, Notice, Row, Screen, SectionTitle, T, haptic } from '@/components/ui';
import { OsmMap, type MapData } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { directionsUrl, EMERGENCY, loadStations, nearestStations, refreshStations, stationsInfo, type NearStation, type StationKind } from '@/services/police';

const COLOR = { police: '#1D4ED8', gendarmerie: '#15803D', unknown: '#475569' } as const;

export default function Police() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const me = useCurrentUser();
  const farms = useApp((s) => s.farms).filter((f) => (me?.role === 'vet' || me?.farmIds.includes(f.id)));
  const [farmId, setFarmId] = useState(farms[0]?.id);
  const [kind, setKind] = useState<StationKind | 'all'>('all');
  const [list, setList] = useState<NearStation[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const farm = farms.find((f) => f.id === farmId);

  const compute = () => { if (farm) setList(nearestStations(farm.lat, farm.lng, 10, kind === 'all' ? undefined : kind)); };
  useEffect(() => { loadStations().then(compute); }, [farmId, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const data: MapData = useMemo(() => ({
    satellite: false, tracks: [], circles: [], polygons: [], fit: true,
    markers: [
      ...(farm ? [{ id: `farm-${farm.id}`, lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...list.slice(0, 6).map((s, i) => ({ id: `ps-${i}`, lat: s.lat, lng: s.lng, label: s.name || t(`police.kind.${s.kind}`), color: COLOR[s.kind], kind: 'police' as const })),
    ],
  }), [list, farm, t]);

  const call = (num: string) => { haptic.impact(); Linking.openURL(`tel:${num.replace(/\s/g, '')}`).catch(() => {}); };
  const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
  const info = stationsInfo();

  return (
    <Screen>
      <Header title={t('police.screen')} subtitle={t('police.screenSub')} />
      <Row gap={10}>
        <Pressable onPress={() => call(EMERGENCY.gendarmerie)} style={{ flex: 1, height: 60, borderRadius: 16, backgroundColor: '#15803D', alignItems: 'center', justifyContent: 'center' }}>
          <T v="h3" color="#fff">1055</T><T v="caption" color="rgba(255,255,255,0.85)">{t('police.kind.gendarmerie')}</T>
        </Pressable>
        <Pressable onPress={() => call(EMERGENCY.police)} style={{ flex: 1, height: 60, borderRadius: 16, backgroundColor: '#1D4ED8', alignItems: 'center', justifyContent: 'center' }}>
          <T v="h3" color="#fff">17</T><T v="caption" color="rgba(255,255,255,0.85)">{t('police.kind.police')}</T>
        </Pressable>
        <Pressable onPress={() => call(EMERGENCY.civil)} style={{ flex: 1, height: 60, borderRadius: 16, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' }}>
          <T v="h3" color="#fff">14</T><T v="caption" color="rgba(255,255,255,0.85)">{t('evac.civil')}</T>
        </Pressable>
      </Row>

      {farms.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 12 }}>
          {farms.map((f) => <Chip key={f.id} icon="business-outline" label={f.name} active={f.id === farmId} onPress={() => setFarmId(f.id)} />)}
        </ScrollView>
      )}
      <View style={{ height: 260, borderRadius: 22, overflow: 'hidden', marginTop: 12 }}>{farm && <OsmMap data={data} />}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 12 }}>
        {(['all', 'gendarmerie', 'police'] as const).map((k) => <Chip key={k} label={k === 'all' ? t('common.all') : t(`police.kind.${k}`)} active={kind === k} onPress={() => setKind(k)} />)}
      </ScrollView>

      <SectionTitle title={t('police.nearest', { f: farm?.name ?? '' })} />
      {list.map((s, i) => (
        <Card key={`${s.lat},${s.lng}`} style={{ marginBottom: 8 }}>
          <Row gap={12}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: COLOR[s.kind] + '1A', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={s.kind === 'gendarmerie' ? 'shield-half' : 'shield'} size={20} color={COLOR[s.kind]} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong" numberOfLines={1}>{i + 1}. {s.name || t(`police.kind.${s.kind}`)}</T>
              <T v="caption">{t(`police.kind.${s.kind}`)} · {km(s.distM)}</T>
            </View>
          </Row>
          <Row gap={8} style={{ marginTop: 10 }}>
            <Button small icon="call" title={t('police.call', { n: s.number })} onPress={() => call(s.number)} style={{ flex: 1, backgroundColor: COLOR[s.kind] }} />
            <Button small variant="outline" icon="navigate-outline" title={t('police.route')} onPress={() => Linking.openURL(directionsUrl(s)).catch(() => {})} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      <Notice icon="information-circle-outline" text={t('police.note')} style={{ marginTop: 4 }} />
      <Card style={{ marginTop: 12 }}>
        <T v="small">{t('police.data', { n: info.count, d: fmt.date(info.extract) })}</T>
        <T v="caption" style={{ marginTop: 4 }}>{info.attribution}</T>
        <Button small variant="outline" icon="refresh" title={t('police.update')} loading={busy} style={{ marginTop: 10 }}
          onPress={() => { setBusy(true); setMsg(undefined); refreshStations().then((n) => { setMsg(t('police.updated', { n })); compute(); }).catch(() => setMsg(t('police.updateErr'))).finally(() => setBusy(false)); }} />
        {!!msg && <T v="caption" style={{ marginTop: 8 }}>{msg}</T>}
      </Card>
    </Screen>
  );
}
