import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AnimatedNumber, Card, Row, T, haptic } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';

interface Stats { total: number; healthy: number; watch: number; critical: number; devicesConnected: number; devicesTotal: number; score: number }

function Bar({ share, color, delay }: { share: number; color: string; delay: number }) {
  const p = useTheme();
  const w = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(w, { toValue: share, duration: 800, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [share, w, delay]);
  return (
    <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: p.surface2, overflow: 'hidden' }}>
      <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: color, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

/** Herd summary written like a clinical dashboard: one figure, plain rows, proportions. */
export function HerdStatusCard({ stats }: { stats: Stats }) {
  const p = useTheme();
  const router = useRouter();
  const { t } = useI18n();
  const status = stats.critical > 0 ? { c: p.danger, k: 'herd.statusCritical' } : stats.watch > 0 ? { c: p.warning, k: 'herd.statusWatch' } : { c: p.success, k: 'herd.statusOk' };
  const rows = [
    { l: t('home.healthy'), v: stats.healthy, c: p.success, to: '/(tabs)/animals' },
    { l: t('home.watch'), v: stats.watch, c: p.warning, to: '/(tabs)/animals' },
    { l: t('home.critical'), v: stats.critical, c: p.danger, to: '/alerts' },
  ];
  return (
    <Card pad={0}>
      <View style={{ padding: 16, paddingBottom: 12 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <T v="caption" color={p.textMuted}>{t('home.herdStatus')}</T>
        </Row>
        <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <Row gap={6} style={{ alignItems: 'flex-end' }}>
            <AnimatedNumber v="display" value={stats.total} style={{ fontSize: 34, lineHeight: 38 }} />
            <T v="body" color={p.textMuted} style={{ marginBottom: 5 }}>{t('home.animals')}</T>
          </Row>
          <View style={{ alignItems: 'flex-end' }}>
            <Row gap={2} style={{ alignItems: 'flex-end' }}>
              <AnimatedNumber v="h2" value={stats.score} />
              <T v="caption" color={p.textFaint} style={{ marginBottom: 3 }}>/100</T>
            </Row>
            <T v="caption" color={p.textMuted}>{t('home.healthIndex')}</T>
          </View>
        </Row>
        <Row gap={6} style={{ marginTop: 6 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: status.c }} />
          <T v="small" color={status.c}>{t(status.k, { n: stats.critical || stats.watch })}</T>
        </Row>
      </View>

      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: p.border }}>
        {rows.map((r, i) => (
          <Pressable key={r.l} onPress={() => { haptic.tap(); router.push(r.to as never); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? p.surface2 : 'transparent', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: p.border })}>
            <T v="small" color={p.text} style={{ width: 112 }} numberOfLines={1}>{r.l}</T>
            <Bar share={stats.total ? r.v / stats.total : 0} color={r.c} delay={150 + i * 120} />
            <AnimatedNumber v="bodyStrong" value={r.v} style={{ width: 26, textAlign: 'right' }} />
          </Pressable>
        ))}
        <Pressable onPress={() => { haptic.tap(); router.push('/devices'); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? p.surface2 : 'transparent' })}>
          <Ionicons name="wifi" size={16} color={p.textMuted} />
          <T v="small" style={{ flex: 1 }}>{t('herd.sensors')}</T>
          <T v="bodyStrong">{stats.devicesConnected}<T v="small" color={p.textFaint}> / {stats.devicesTotal}</T></T>
          <Ionicons name="chevron-forward" size={16} color={p.textFaint} />
        </Pressable>
      </View>
    </Card>
  );
}
