import React, { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Header, Input, Notice, Row, Screen, T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useCurrentUser } from '@/store';
import { ageMonths, defaultThresholds, SPECIES_REF } from '@/data/physiology';
import type { Thresholds } from '@/types';

const FIELDS: { k: keyof Thresholds; unit: string }[] = [
  { k: 'hrMin', unit: 'bpm' }, { k: 'hrMax', unit: 'bpm' }, { k: 'tempMin', unit: '°C' }, { k: 'tempMax', unit: '°C' },
  { k: 'activityMin', unit: '/100' }, { k: 'asymmetryMax', unit: '%' }, { k: 'restMaxMin', unit: 'min' },
];

export default function ThresholdsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const me = useCurrentUser();
  const a = useApp((s) => s.animals.find((x) => x.id === id));
  const map = useApp((s) => s.thresholds);
  const setTh = useApp((s) => s.setThresholds);
  const current = a ? thresholdsFor(a, map) : null;
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(current ?? {}).map(([k, v]) => [k, String(v)])));
  const [err, setErr] = useState<string>();
  if (!a || !current) return null;
  const ref = SPECIES_REF[a.species];

  const save = () => {
    const n = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, parseFloat(v.replace(',', '.'))])) as unknown as Thresholds;
    if (Object.values(n).some((v) => !Number.isFinite(v))) return setErr(t('th.err.number'));
    if (n.hrMin >= n.hrMax || n.tempMin >= n.tempMax) return setErr(t('th.err.order'));
    if (n.tempMax > 43 || n.tempMin < 34 || n.hrMax > 250) return setErr(t('th.err.range'));
    setTh(a.id, n);
    haptic.success();
    router.back();
  };
  const reset = () => {
    const d = defaultThresholds(a.species, ageMonths(a.birthDate));
    setF(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v)])));
  };

  return (
    <Screen>
      <Header title={t('th.title')} subtitle={`${a.name} · ${t(`species.${a.species}`)}`} />
      <Notice text={t('th.ref', { hr: `${ref.hr[0]}–${ref.hr[1]}`, temp: `${ref.temp[0]}–${ref.temp[1]}` })} style={{ marginBottom: 14 }} />
      {me?.role === 'breeder' && <Notice tone="warning" text={t('th.vetAdvice')} style={{ marginBottom: 14 }} />}
      <Card>
        {FIELDS.map(({ k, unit }) => (
          <Row key={k} gap={10}>
            <View style={{ flex: 1 }}><T v="bodyStrong">{t(`th.${k}`)}</T><T v="caption">{unit}</T></View>
            <View style={{ width: 120 }}><Input value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} keyboardType="decimal-pad" /></View>
          </Row>
        ))}
      </Card>
      {!!err && <Notice tone="danger" text={err} style={{ marginTop: 12 }} />}
      <Button title={t('common.save')} icon="checkmark" onPress={save} style={{ marginTop: 16 }} />
      <Button title={t('th.reset')} variant="ghost" icon="refresh" onPress={reset} style={{ marginTop: 8 }} />
    </Screen>
  );
}
