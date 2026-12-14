import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Button, Card, T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';
import { useRights } from '@/services/billing';
import { hasMeasures, openMeasureReport } from '@/services/measureReport';
import type { StationLive } from '@/services/station';
import type { Animal } from '@/types';

/** Once something has been measured: the report of the measures, to read, save, print or send. */
export function MeasureReport({ animal, live, ready = hasMeasures(live) }: { animal?: Animal; live?: StationLive; ready?: boolean }) {
  const { t, fmt, isRTL } = useI18n();
  const router = useRouter();
  const { can } = useRights();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    haptic.tap();
    if (!can('reports')) return router.push('/profile/subscription');
    setBusy(true);
    try { await openMeasureReport({ animal, live, c: { t, rtl: isRTL, date: fmt.date, time: fmt.time } }); }
    finally { setBusy(false); }
  };
  return (
    <Card pad={14} style={{ marginTop: 12, marginBottom: 12 }}>
      <T v="bodyStrong">{t('mr.title')}</T>
      <T v="caption" style={{ marginTop: 4, marginBottom: 12 }}>{t(ready ? 'mr.ready' : 'mr.wait')}</T>
      <Button title={t('mr.open')} icon="document-text" onPress={open} loading={busy} disabled={!ready} />
    </Card>
  );
}
