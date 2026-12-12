import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Card, Chip, EmptyState, Header, Pill, ProgressBar, Row, Screen, T, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp } from '@/store';
import { photoSource } from '@/data/photos';

export default function Treatments() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt } = useI18n();
  const animals = useApp((s) => s.animals);
  const upsert = useApp((s) => s.upsertAnimal);
  const [status, setStatus] = useState<'active' | 'done'>('active');
  const rows = animals.flatMap((a) => a.treatments.filter((x) => x.status === status).map((x) => ({ a, x })));

  return (
    <Screen>
      <Header title={t('vet.treatments')} />
      <Row gap={8} style={{ marginBottom: 12 }}>
        <Chip label={t('treat.active')} active={status === 'active'} onPress={() => setStatus('active')} />
        <Chip label={t('treat.done')} active={status === 'done'} onPress={() => setStatus('done')} />
      </Row>
      {rows.length === 0 && <EmptyState icon="medkit-outline" title={t('treat.none')} />}
      {rows.map(({ a, x }) => {
        const start = new Date(x.start).getTime();
        const end = x.end ? new Date(x.end).getTime() : start + 5 * 864e5;
        const prog = Math.max(0, Math.min(100, ((Date.now() - start) / (end - start)) * 100));
        const withdrawalEnd = x.withdrawalDays ? end + x.withdrawalDays * 864e5 : null;
        return (
          <Card key={x.id} style={{ marginBottom: 10 }} pad={14}>
            <Pressable onPress={() => router.push(`/animal/${a.id}`)}>
              <Row gap={12}>
                <Image source={photoSource(a.photo)} style={{ width: 44, height: 44, borderRadius: 12 }} contentFit="cover" />
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong">{x.drug}</T>
                  <T v="caption">{a.name} · {x.dose}</T>
                </View>
                <Pill small level={status === 'active' ? 'watch' : 'normal'} text={t(`treat.${x.status}`)} />
              </Row>
            </Pressable>
            <T v="small" style={{ marginTop: 8 }}>{x.reason}</T>
            {status === 'active' && (
              <>
                <View style={{ marginTop: 10 }}><ProgressBar value={prog} /></View>
                <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
                  <T v="caption">{fmt.dateShort(start)}</T>
                  <T v="caption">{fmt.dateShort(end)}</T>
                </Row>
              </>
            )}
            {withdrawalEnd && <T v="caption" color={withdrawalEnd > Date.now() ? p.warning : p.textMuted} style={{ marginTop: 6 }}>{t('treat.withdrawalUntil', { d: fmt.date(withdrawalEnd) })}</T>}
            {status === 'active' && (
              <T v="caption" color={p.primary} style={{ marginTop: 10 }} onPress={() => { upsert({ ...a, treatments: a.treatments.map((y) => (y.id === x.id ? { ...y, status: 'done', end: new Date().toISOString() } : y)) }); haptic.success(); }}>
                ✓ {t('treat.markDone')}
              </T>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
