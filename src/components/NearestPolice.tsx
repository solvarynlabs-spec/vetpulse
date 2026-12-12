import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Card, Row, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { directionsUrl, EMERGENCY, loadStations, nearestStations, stationsInfo, type NearStation } from '@/services/police';

const COLOR = { police: '#1D4ED8', gendarmerie: '#15803D', unknown: '#475569' } as const;

/** Nearest police station / gendarmerie post to a place, with a call button and directions. Works offline. */
export function NearestPolice({ lat, lng, n = 2, compact }: { lat: number; lng: number; n?: number; compact?: boolean }) {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const [list, setList] = useState<NearStation[]>(() => nearestStations(lat, lng, n));
  useEffect(() => { loadStations().then(() => setList(nearestStations(lat, lng, n))); }, [lat, lng, n]);
  const call = (num: string) => { haptic.impact(); Linking.openURL(`tel:${num.replace(/\s/g, '')}`).catch(() => {}); };
  const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

  return (
    <Card>
      <Row gap={10} style={{ marginBottom: 6 }}>
        <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: '#1D4ED81A', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="shield" size={19} color="#1D4ED8" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="title">{t('police.title')}</T>
          <T v="caption">{t('police.sub')}</T>
        </View>
      </Row>
      {list.map((s, i) => (
        <View key={`${s.lat},${s.lng}`} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: p.border }}>
          <Row gap={10}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: COLOR[s.kind] }} />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong" numberOfLines={1}>{s.name || t(`police.kind.${s.kind}`)}</T>
              <T v="caption">{t(`police.kind.${s.kind}`)} · {km(s.distM)}</T>
            </View>
          </Row>
          <Row gap={8} style={{ marginTop: 8 }}>
            <Pressable onPress={() => call(s.number)} accessibilityRole="button" accessibilityLabel={t('police.call', { n: s.number })}
              style={{ flex: 1, height: 42, borderRadius: 12, backgroundColor: COLOR[s.kind], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Ionicons name="call" size={16} color="#fff" />
              <T v="bodyStrong" color="#fff" style={{ fontSize: 14 }}>{t('police.call', { n: s.number })}</T>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(directionsUrl(s)).catch(() => {})} accessibilityRole="button" accessibilityLabel={t('police.route')}
              style={{ height: 42, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: p.border, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="navigate-outline" size={16} color={p.text} />
              <T v="small">{t('police.route')}</T>
            </Pressable>
          </Row>
        </View>
      ))}
      {!compact && (
        <Row gap={8} style={{ marginTop: 6 }} wrap>
          <Pressable onPress={() => call(EMERGENCY.gendarmerie)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: '#15803D1A' }}>
            <T v="caption" color="#15803D">{t('police.nat.gendarmerie')}</T>
          </Pressable>
          <Pressable onPress={() => call(EMERGENCY.police)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: '#1D4ED81A' }}>
            <T v="caption" color="#1D4ED8">{t('police.nat.police')}</T>
          </Pressable>
          <Pressable onPress={() => router.push('/police')} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: p.primarySoft }}>
            <T v="caption" color={p.primary}>{t('police.more')}</T>
          </Pressable>
        </Row>
      )}
      <T v="caption" style={{ marginTop: 8, fontSize: 10.5 }}>{stationsInfo().attribution}</T>
    </Card>
  );
}
