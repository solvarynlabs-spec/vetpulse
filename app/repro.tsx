import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { Card, EmptyState, Header, Notice, Pill, Row, Screen, SectionTitle, T } from '@/components/ui';
import { LineChart } from '@/components/charts';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp } from '@/store';
import { photoSource } from '@/data/photos';
import { detectCalving, detectEstrus, reproSeries, type CalvingResult, type EstrusResult } from '@/services/repro';
import type { Animal } from '@/types';

interface Row_ { a: Animal; e?: EstrusResult; c?: CalvingResult; err?: boolean }

export default function Repro() {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const animals = useAnimals().filter((a) => a.sex === 'F' && a.species !== 'other');
  const [rows, setRows] = useState<Row_[] | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all(animals.map(async (a): Promise<Row_> => {
      if (!a.deviceId) return { a };
      try { const s = await reproSeries(a); return { a, e: detectEstrus(a, s), c: detectCalving(a, s) }; } catch { return { a, err: true }; }
    })).then((r) => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [animals.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const heat = rows?.filter((r) => r.e?.state === 'heat') ?? [];
  const births = rows?.filter((r) => r.c && (r.c.state === 'imminent' || r.c.state === 'watch')) ?? [];
  const fmtT = (ms: number) => fmt.dateTime(new Date(ms).toISOString());

  return (
    <Screen>
      <Header title={t('repro.title')} subtitle={t('repro.sub')} />
      <Notice icon="information-circle-outline" text={t('repro.how')} />

      <SectionTitle title={t('repro.heat')} />
      {rows && heat.length === 0 && <Card><T v="small">{t('repro.noHeat')}</T></Card>}
      {heat.map(({ a, e }) => (
        <Card key={a.id} style={{ marginBottom: 12, borderLeftWidth: 5, borderLeftColor: '#DB2777' }} onPress={() => router.push(`/animal/${a.id}`)}>
          <Row gap={12}>
            <Image source={photoSource(a.photo)} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <T v="h3">{a.name}</T>
              <T v="caption">{t('repro.activityX', { r: e!.ratio.toFixed(1) })}</T>
            </View>
            <Pill icon="heart" text={t('repro.inHeat')} color="#DB2777" bg="#DB277718" small />
          </Row>
          <View style={{ marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: '#DB27770F' }}>
            <T v="label" upper>{t('repro.window')}</T>
            <T v="bodyStrong" style={{ marginTop: 4 }}>{fmtT(e!.windowStart!)} → {fmtT(e!.windowEnd!)}</T>
            <T v="caption" style={{ marginTop: 2 }}>{t(a.species === 'cattle' ? 'repro.ruleCattle' : 'repro.ruleSmall')}</T>
          </View>
          {a.reproduction.status === 'inseminated' && <Notice tone="warning" text={t('repro.returnHeat', { d: Math.round((Date.now() - new Date(a.reproduction.inseminationDate ?? 0).getTime()) / 864e5) })} style={{ marginTop: 10 }} />}
          {e!.hourly.length > 1 && <View style={{ marginTop: 10 }}><LineChart data={e!.hourly.map((h) => Math.round(h.ratio * 100) / 100)} times={e!.hourly.map((h) => h.t)} color="#DB2777" limit={1.5} decimals={1} unit="×" height={120} /></View>}
        </Card>
      ))}

      <SectionTitle title={t('repro.birthsSoon')} />
      {rows && births.length === 0 && <Card><T v="small">{t('repro.noBirth')}</T></Card>}
      {births.map(({ a, c }) => (
        <Card key={a.id} style={{ marginBottom: 12, borderLeftWidth: 5, borderLeftColor: c!.state === 'imminent' ? '#DC2626' : '#F59E0B' }} onPress={() => router.push(`/animal/${a.id}`)}>
          <Row gap={12}>
            <Image source={photoSource(a.photo)} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <T v="h3">{a.name}</T>
              <T v="caption">{t('repro.expectedOn', { d: fmt.date(c!.expected!) })}</T>
            </View>
            <Pill icon={c!.state === 'imminent' ? 'alarm' : 'time-outline'} text={t(c!.state === 'imminent' ? 'repro.imminent' : 'repro.soon')} level={c!.state === 'imminent' ? 'critical' : 'watch'} small />
          </Row>
          <T v="small" style={{ marginTop: 10 }}>{c!.state === 'imminent' ? t('repro.dropText', { d: c!.drop.toFixed(1) }) : t('repro.watchText', { d: c!.daysTo ?? 0 })}</T>
        </Card>
      ))}

      <SectionTitle title={t('repro.all')} />
      {rows === null && <Card><T v="small">{t('common.loading')}</T></Card>}
      {rows?.length === 0 && <EmptyState icon="female-outline" title={t('repro.none')} />}
      {rows?.map(({ a, e, c, err }) => (
        <Row key={a.id} gap={12} style={{ padding: 12, borderRadius: 16, backgroundColor: p.surface, marginBottom: 8, borderWidth: 1, borderColor: p.border }}>
          <Image source={photoSource(a.photo)} style={{ width: 40, height: 40, borderRadius: 12 }} contentFit="cover" />
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">{a.name}</T>
            <T v="caption">{a.reproduction.status === 'n/a' ? t('repro.na') : t(`repro.${a.reproduction.status}`)}</T>
          </View>
          <T v="caption" color={p.textMuted}>
            {!a.deviceId ? t('repro.noCollar') : err ? t('repro.noData') : e?.state === 'heat' ? t('repro.inHeat') : c?.state === 'imminent' ? t('repro.imminent')
              : e?.state === 'insufficient' || c?.state === 'insufficient' ? t('repro.insufficient') : c?.state === 'notYet' ? t('repro.inDays', { d: c.daysTo ?? 0 }) : t('repro.normal')}
          </T>
          <Ionicons name="chevron-forward" size={16} color={p.textFaint} />
        </Row>
      ))}
    </Screen>
  );
}
