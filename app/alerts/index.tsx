import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { Chip, EmptyState, Header, LevelPill, Row, Screen, T, haptic } from '@/components/ui';
import { useTheme, levelColor } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { tk } from '@/services/alerts';
import { photoSource } from '@/data/photos';
import type { Level } from '@/types';

const PARAM_ICON: Record<string, keyof typeof Ionicons.glyphMap> = { hr: 'heart', temp: 'thermometer', activity: 'walk', gait: 'footsteps', geofence: 'exit', battery: 'battery-dead', device: 'cloud-offline', rest: 'bed', fire: 'flame', intrusion: 'person', predator: 'paw', theft: 'car', heatwave: 'sunny', estrus: 'heart-circle', calving: 'egg', vaccine: 'medical', epidemic: 'pulse' };

export default function AlertsCenter() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt } = useI18n();
  const all = useApp((s) => s.alerts);
  const animals = useApp((s) => s.animals);
  const farms = useApp((s) => s.farms);
  const markAll = useApp((s) => s.markAllAlerts);
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [unread, setUnread] = useState(false);
  const alerts = all;
  const list = useMemo(() => alerts.filter((a) => (level === 'all' || a.level === level) && (!unread || !a.read)), [alerts, level, unread]);
  const counts = { critical: alerts.filter((a) => a.level === 'critical').length, watch: alerts.filter((a) => a.level === 'watch').length, normal: alerts.filter((a) => a.level === 'normal').length };

  // group by day
  const groups: { day: string; items: typeof list }[] = [];
  for (const a of list) {
    const d = fmt.date(a.date);
    const g = groups.find((x) => x.day === d);
    if (g) g.items.push(a); else groups.push({ day: d, items: [a] });
  }

  return (
    <Screen>
      <Header title={t('alerts.title')} subtitle={t('alerts.sub', { n: alerts.filter((a) => !a.read).length })} right={<T v="caption" color={p.primary} onPress={() => { markAll(); haptic.success(); }}>{t('alerts.markAll')}</T>} />
      <Row gap={10} style={{ marginBottom: 12 }}>
        {(['critical', 'watch', 'normal'] as Level[]).map((l) => (
          <Pressable key={l} onPress={() => setLevel(level === l ? 'all' : l)} style={{ flex: 1, padding: 12, borderRadius: 16, backgroundColor: level === l ? levelColor(p, l) : p.surface, borderWidth: 1, borderColor: level === l ? 'transparent' : p.border }}>
            <T v="h2" color={level === l ? '#fff' : levelColor(p, l)}>{counts[l]}</T>
            <T v="caption" color={level === l ? '#fff' : p.textMuted}>{t(`level.${l}`)}</T>
          </Pressable>
        ))}
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 12 }}>
        <Chip label={t('common.all')} active={level === 'all' && !unread} onPress={() => { setLevel('all'); setUnread(false); }} />
        <Chip label={t('alerts.unread')} icon="mail-unread-outline" active={unread} onPress={() => setUnread(!unread)} />
      </ScrollView>
      {list.length === 0 && <EmptyState icon="notifications-off-outline" title={t('alerts.none')} text={t('alerts.noneSub')} />}
      {groups.map((g) => (
        <View key={g.day}>
          <T v="label" upper style={{ marginTop: 10, marginBottom: 8 }}>{g.day}</T>
          {g.items.map((al) => {
            const a = animals.find((x) => x.id === al.animalId);
            const farm = !a ? farms.find((f) => `farm:${f.id}` === al.animalId || f.id === al.farmId) : undefined;
            const c = levelColor(p, al.level);
            return (
              <Pressable key={al.id} onPress={() => router.push(`/alerts/${al.id}`)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 12, borderRadius: 18, backgroundColor: p.surface, marginBottom: 8, borderWidth: 1, borderColor: al.read ? p.border : c + '66', opacity: pressed ? 0.8 : 1 })}>
                <View>
                  {a ? <Image source={photoSource(a.photo)} style={{ width: 48, height: 48, borderRadius: 14 }} contentFit="cover" />
                    : <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c + '22', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={PARAM_ICON[al.param] ?? 'business'} size={22} color={c} /></View>}
                  <View style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: c, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: p.surface }}>
                    <Ionicons name={PARAM_ICON[al.param] ?? 'alert'} size={12} color="#fff" />
                  </View>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Row gap={6}>
                    <T v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{a?.name ?? farm?.name ?? t('alerts.farm')} · {t(`param.${al.param}`)}</T>
                    {!al.read && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />}
                  </Row>
                  <T v="small" numberOfLines={2}>{tk(t, al.message)}</T>
                  <Row gap={6} style={{ marginTop: 4 }}>
                    <LevelPill level={al.level} small />
                    <T v="caption">{fmt.time(al.date)} · {al.value}</T>
                  </Row>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
