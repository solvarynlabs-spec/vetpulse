import React, { useMemo } from 'react';
import { Image as RNImage, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, Row, T, haptic } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { OsmMap } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp, useCurrentUser, useLive } from '@/store';
import { photoSource } from '@/data/photos';
import { isOutside } from '@/services/geo';

function photoUri(photo: string) {
  if (!photo.startsWith('asset:')) return photo;
  const src = photoSource(photo) as number;
  return RNImage.resolveAssetSource?.(src)?.uri ?? '';
}

/** "Zone géographique" card for the home screen: live satellite map of the main farm. */
export function ZoneMapCard() {
  const p = useTheme();
  const router = useRouter();
  const { t, wil } = useI18n();
  const me = useCurrentUser();
  const farms = useApp((s) => s.farms);
  const fences = useApp((s) => s.geofences);
  const latest = useLive((s) => s.latest);
  const animals = useAnimals().filter((a) => a.deviceId);
  const farm = farms.find((f) => me?.farmIds.includes(f.id)) ?? farms[0];
  const tick = Math.floor(Date.now() / 15000);
  const inFarm = animals.filter((a) => a.farmId === farm?.id && latest[a.id]);
  const outside = inFarm.filter((a) => fences.some((g) => g.active && g.farmId === a.farmId && isOutside(g, latest[a.id])));

  const data = useMemo(() => ({
    satellite: true,
    markers: [
      ...(farm ? [{ id: 'farm', lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...inFarm.map((a) => ({ id: a.id, lat: latest[a.id].lat, lng: latest[a.id].lng, label: a.name, photo: photoUri(a.photo), color: outside.includes(a) ? '#DC2626' : '#10B981' })),
    ],
    tracks: [],
    circles: fences.filter((g) => g.farmId === farm?.id && g.active && g.shape !== 'polygon').map((g) => ({ id: g.id, lat: g.lat, lng: g.lng, radius: g.radiusM, color: '#10B981', label: g.name })),
    polygons: fences.filter((g) => g.farmId === farm?.id && g.active && g.shape === 'polygon' && g.points).map((g) => ({ id: g.id, pts: g.points!, color: '#10B981', label: g.name })),
    fit: true,
  }), [tick, farm?.id, inFarm.length, fences.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!farm) return null;
  return (
    <Card pad={0} style={{ overflow: 'hidden' }}>
      <Pressable onPress={() => { haptic.tap(); router.push('/map'); }}>
        <View style={{ height: 190 }} pointerEvents="none">
          <OsmMap data={data} />
        </View>
        <View style={{ position: 'absolute', top: 10, left: 10, backgroundColor: 'rgba(15,23,42,0.75)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="location" size={13} color="#6EE7B7" />
          <T v="caption" color="#fff">{farm.name} · {wil(farm.wilaya)}</T>
        </View>
      </Pressable>
      <Row style={{ padding: 14 }} gap={12}>
        <View style={{ flex: 1 }}>
          <T v="bodyStrong">{t('zone.tracked', { n: inFarm.length })}</T>
          <T v="caption" color={outside.length ? p.danger : p.textMuted}>{outside.length ? t('zone.outside', { n: outside.length, names: outside.map((a) => a.name).join(', ') }) : t('zone.allInside')}</T>
        </View>
        <Pressable onPress={() => router.push('/map')} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: p.primarySoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="map" size={16} color={p.primary} />
          <T v="caption" color={p.primary} style={{ fontSize: 13 }}>{t('zone.open')}</T>
        </Pressable>
      </Row>
    </Card>
  );
}
