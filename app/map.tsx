import React, { useMemo, useState } from 'react';
import { Image as RNImage, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, FadeIn, IconBtn, Input, Notice, Pill, Row, Sheet, T, Toggle, haptic } from '@/components/ui';
import { centroid, fmtArea, isOutside, polygonStats } from '@/services/geo';
import { OsmMap, type MapData } from '@/components/map/OsmMap';
import { useTheme, levelColor, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp, useCurrentUser, useLive, uid } from '@/store';
import { useHerdStats } from '@/components/herd';
import { photoSource } from '@/data/photos';

function photoUri(photo: string) {
  if (!photo.startsWith('asset:')) return photo;
  const src = photoSource(photo) as number;
  const r = RNImage.resolveAssetSource?.(src);
  return r?.uri ?? (typeof src === 'object' ? (src as { uri?: string }).uri : undefined) ?? '';
}

export default function MapScreen() {
  const params = useLocalSearchParams<{ focus?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, fmt } = useI18n();
  const me = useCurrentUser();
  const animals = useAnimals().filter((a) => a.deviceId);
  const latest = useLive((s) => s.latest);
  const buffer = useLive((s) => s.buffer);
  const farmsAll = useApp((s) => s.farms);
  const fences = useApp((s) => s.geofences);
  const upsertFence = useApp((s) => s.upsertGeofence);
  const removeFence = useApp((s) => s.removeGeofence);
  const { levels } = useHerdStats();
  const farms = me?.role === 'vet' ? farmsAll : farmsAll.filter((f) => me?.farmIds.includes(f.id));
  const [farmId, setFarmId] = useState(() => animals.find((a) => a.id === params.focus)?.farmId ?? farms[0]?.id);
  const [satellite, setSatellite] = useState(true);
  const [tracks, setTracks] = useState(true);
  const [sel, setSel] = useState<string | undefined>(params.focus);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [drawing, setDrawing] = useState<{ lat: number; lng: number } | null | 'pick'>(null);
  const [fencePts, setFencePts] = useState<{ lat: number; lng: number }[] | null>(null);
  const [chooser, setChooser] = useState(false);
  const [zoneName, setZoneName] = useState('');
  const [radius, setRadius] = useState(400);
  const [offline, setOffline] = useState(false);
  const farm = farms.find((f) => f.id === farmId);
  const inFarm = animals.filter((a) => a.farmId === farmId);
  const tick = Math.floor(Date.now() / 5000);

  const outside = (id: string) => {
    const r = latest[id];
    const a = animals.find((x) => x.id === id);
    if (!r || !a) return false;
    return fences.some((g) => g.active && g.farmId === a.farmId && isOutside(g, r));
  };

  const data: MapData = useMemo(() => ({
    satellite,
    focus: sel,
    markers: [
      ...(farm ? [{ id: `farm-${farm.id}`, lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...inFarm.filter((a) => latest[a.id]).map((a) => ({ id: a.id, lat: latest[a.id].lat, lng: latest[a.id].lng, label: a.name, photo: photoUri(a.photo), color: outside(a.id) ? '#DC2626' : levels[a.id] === 'critical' ? '#DC2626' : levels[a.id] === 'watch' ? '#F59E0B' : '#10B981' })),
    ],
    tracks: tracks && farm ? inFarm.filter((a) => a.id === sel).map((a) => ({ id: a.id, color: '#FBBF24', pts: (buffer[a.id] ?? []).map((r) => ({ lat: r.lat, lng: r.lng })) })) : [],
    circles: [
      ...fences.filter((g) => g.farmId === farmId && g.active && g.shape !== 'polygon').map((g) => ({ id: g.id, lat: g.lat, lng: g.lng, radius: g.radiusM, color: '#10B981', label: g.name })),
      ...(drawing && drawing !== 'pick' ? [{ id: 'draft', lat: drawing.lat, lng: drawing.lng, radius, color: '#FBBF24', label: zoneName || t('map.newZone') }] : []),
    ],
    polygons: [
      ...fences.filter((g) => g.farmId === farmId && g.active && g.shape === 'polygon' && g.points).map((g) => ({ id: g.id, pts: g.points!, color: '#10B981', label: g.name })),
      ...(fencePts ? [{ id: 'draft-fence', pts: fencePts, color: '#FBBF24', label: zoneName || t('map.newFence'), draft: true }] : []),
    ],
    fit: !!fencePts && fencePts.length === 0 ? false : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [satellite, tracks, farmId, sel, fences, drawing, radius, zoneName, tick, inFarm.length, levels, fencePts]);

  const selAnimal = animals.find((a) => a.id === sel);
  const selR = sel ? latest[sel] : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <OsmMap
        data={data}
        onMarkerPress={(id) => { if (!id.startsWith('farm-')) { haptic.tap(); setSel(id); } }}
        onMapPress={(lat, lng) => {
          if (fencePts) { haptic.tap(); setFencePts((f) => (f ? [...f, { lat, lng }] : f)); return; }
          if (drawing === 'pick' || drawing) { haptic.tap(); setDrawing({ lat, lng }); }
        }}
        onOffline={() => setOffline(true)}
      />
      <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <Row style={{ paddingHorizontal: 14, paddingTop: 6 }} gap={8}>
          <IconBtn icon="arrow-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} label={t('common.back')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flex: 1 }}>
            {farms.map((f) => <Chip key={f.id} icon="business-outline" label={f.name} active={farmId === f.id} onPress={() => { setFarmId(f.id); setSel(undefined); }} />)}
          </ScrollView>
        </Row>
        <View style={{ position: 'absolute', right: 14, top: 64, gap: 10 }}>
          <IconBtn icon={satellite ? 'map-outline' : 'earth'} onPress={() => setSatellite(!satellite)} label={t('map.satellite')} />
          <IconBtn icon="git-commit-outline" onPress={() => setTracks(!tracks)} label={t('map.tracks')} tone={tracks ? 'primary' : undefined} />
          <IconBtn icon="radio-button-on-outline" onPress={() => setZonesOpen(true)} label={t('map.zones')} />
        </View>
        {offline && <Notice tone="warning" text={t('map.offline')} style={{ margin: 14 }} />}
        {drawing && (
          <Notice tone="info" icon="hand-left-outline" text={drawing === 'pick' ? t('map.tapCenter') : t('map.adjustZone')} style={{ margin: 14, marginRight: 70 }} />
        )}
        {fencePts && (
          <FadeIn><Notice tone="info" icon="hand-left-outline" text={t(fencePts.length < 3 ? 'map.fenceTap' : 'map.fenceTapMore', { n: fencePts.length })} style={{ margin: 14, marginRight: 70 }} /></FadeIn>
        )}
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        {fencePts ? (
          <FadeIn style={[{ margin: 12, backgroundColor: p.surface, borderRadius: 22, padding: 16 }, shadow(p, 3)]}>
            <Row gap={10} style={{ marginBottom: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#FBBF2426', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="git-commit-outline" size={20} color="#D97706" /></View>
              <View style={{ flex: 1 }}>
                <T v="title">{t('map.newFence')}</T>
                <T v="caption">{t('map.fenceStats', { n: fencePts.length, a: fmtArea(polygonStats(fencePts).areaM2), p: Math.round(polygonStats(fencePts).perimeterM) })}</T>
              </View>
              <IconBtn icon="arrow-undo-outline" size={38} onPress={() => setFencePts(fencePts.slice(0, -1))} label={t('map.undoPoint')} />
            </Row>
            <Input label={t('map.zoneName')} value={zoneName} onChangeText={setZoneName} placeholder={t('map.fenceNamePh')} />
            <Row gap={10}>
              <Button variant="outline" title={t('common.cancel')} onPress={() => { setFencePts(null); setZoneName(''); }} style={{ flex: 1 }} />
              <Button title={t('map.closeFence')} icon="checkmark" disabled={fencePts.length < 3} onPress={() => {
                if (!farmId || fencePts.length < 3) return;
                const c = centroid(fencePts);
                upsertFence({ id: uid('g'), farmId, name: zoneName.trim() || t('map.newFence'), lat: c.lat, lng: c.lng, radiusM: 0, active: true, shape: 'polygon', points: fencePts });
                haptic.success(); setFencePts(null); setZoneName('');
              }} style={{ flex: 1.3 }} />
            </Row>
          </FadeIn>
        ) : drawing && drawing !== 'pick' ? (
          <View style={[{ margin: 12, backgroundColor: p.surface, borderRadius: 22, padding: 16 }, shadow(p, 3)]}>
            <Input label={t('map.zoneName')} value={zoneName} onChangeText={setZoneName} placeholder={t('map.zoneNamePh')} />
            <T v="caption" style={{ marginBottom: 6 }}>{t('map.radius')} : {radius} m</T>
            <Row wrap gap={8} style={{ marginBottom: 12 }}>{[150, 250, 400, 600, 900, 1500].map((r) => <Chip key={r} label={`${r} m`} active={radius === r} onPress={() => setRadius(r)} />)}</Row>
            <Row gap={10}>
              <Button variant="outline" title={t('common.cancel')} onPress={() => setDrawing(null)} style={{ flex: 1 }} />
              <Button title={t('common.save')} icon="checkmark" onPress={() => { if (!farmId) return; upsertFence({ id: uid('g'), farmId, name: zoneName.trim() || t('map.newZone'), lat: (drawing as any).lat, lng: (drawing as any).lng, radiusM: radius, active: true }); haptic.success(); setDrawing(null); setZoneName(''); }} style={{ flex: 1 }} />
            </Row>
          </View>
        ) : selAnimal ? (
          <Pressable onPress={() => router.push(`/animal/${selAnimal.id}`)} style={[{ margin: 12, backgroundColor: p.surface, borderRadius: 22, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }, shadow(p, 3)]}>
            <Image source={photoSource(selAnimal.photo)} style={{ width: 64, height: 64, borderRadius: 16 }} contentFit="cover" />
            <View style={{ flex: 1, gap: 3 }}>
              <Row gap={6}><T v="title">{selAnimal.name}</T>{outside(selAnimal.id) && <Pill small level="critical" icon="exit-outline" text={t('map.outside')} />}</Row>
              <T v="caption">{selAnimal.tag}</T>
              <T v="caption">{selR ? `${t('map.lastPos')} ${fmt.time(selR.t)} · ${selR.lat.toFixed(5)}, ${selR.lng.toFixed(5)}` : '—'}</T>
            </View>
            <IconBtn icon="close" size={34} onPress={() => setSel(undefined)} label={t('common.close')} />
          </Pressable>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, padding: 12 }}>
            {inFarm.map((a) => (
              <Pressable key={a.id} onPress={() => { haptic.tap(); setSel(a.id); }} style={[{ width: 150, backgroundColor: p.surface, borderRadius: 18, padding: 8, flexDirection: 'row', gap: 8, alignItems: 'center' }, shadow(p, 2)]}>
                <Image source={photoSource(a.photo)} style={{ width: 40, height: 40, borderRadius: 12 }} contentFit="cover" />
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong" numberOfLines={1} style={{ fontSize: 13 }}>{a.name}</T>
                  <Row gap={4}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: outside(a.id) ? p.danger : levelColor(p, levels[a.id] ?? 'normal') }} /><T v="caption" style={{ fontSize: 10.5 }}>{outside(a.id) ? t('map.outside') : latest[a.id] ? fmt.time(latest[a.id].t) : '—'}</T></Row>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>

      <Sheet visible={zonesOpen} onClose={() => setZonesOpen(false)} title={t('map.zones')}>
        {fences.filter((g) => g.farmId === farmId).map((g) => (
          <Row key={g.id} gap={10} style={{ paddingVertical: 10 }}>
            <Ionicons name={g.shape === 'polygon' ? 'git-commit-outline' : 'radio-button-on'} size={20} color={g.active ? p.primary : p.textFaint} />
            <View style={{ flex: 1 }}><T v="bodyStrong">{g.name}</T><T v="caption">{g.shape === 'polygon' && g.points ? `${t('map.fence')} · ${g.points.length} ${t('map.points')} · ${fmtArea(polygonStats(g.points).areaM2)}` : `${t('map.radius')} ${g.radiusM} m`}</T></View>
            <Toggle value={g.active} onChange={(v) => upsertFence({ ...g, active: v })} />
            <IconBtn icon="trash-outline" size={34} onPress={() => removeFence(g.id)} label={t('common.delete')} />
          </Row>
        ))}
        <Notice text={t('map.zoneAlertNote')} style={{ marginVertical: 10 }} />
        {!chooser ? (
          <Button title={t('map.addZone')} icon="add" onPress={() => setChooser(true)} />
        ) : (
          <FadeIn>
            <Row gap={10}>
              <Pressable onPress={() => { setZonesOpen(false); setChooser(false); setDrawing(null); setFencePts([]); }} style={{ flex: 1, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: p.primary, backgroundColor: p.primarySoft, gap: 6 }}>
                <Ionicons name="git-commit-outline" size={24} color={p.primary} />
                <T v="bodyStrong">{t('map.drawFence')}</T>
                <T v="caption">{t('map.drawFenceSub')}</T>
              </Pressable>
              <Pressable onPress={() => { setZonesOpen(false); setChooser(false); setFencePts(null); setDrawing('pick'); }} style={{ flex: 1, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: p.border, gap: 6 }}>
                <Ionicons name="radio-button-on" size={24} color={p.textMuted} />
                <T v="bodyStrong">{t('map.circleZone')}</T>
                <T v="caption">{t('map.circleZoneSub')}</T>
              </Pressable>
            </Row>
          </FadeIn>
        )}
      </Sheet>
    </View>
  );
}
