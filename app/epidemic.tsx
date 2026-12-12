import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@/components/icons';
import { Card, Header, Notice, Pill, Row, Screen, SectionTitle, T } from '@/components/ui';
import { OsmMap, type MapData } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { isOutbreak, loadEpidemic, type WilayaCases } from '@/services/epidemic';

export default function Epidemic() {
  const p = useTheme();
  const { t, wil } = useI18n();
  const me = useCurrentUser();
  const farms = useApp((s) => s.farms);
  const [rows, setRows] = useState<WilayaCases[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { loadEpidemic().then(setRows).catch(() => { setErr(true); setRows([]); }); }, []);
  const mine = new Set(farms.filter((f) => me?.farmIds.includes(f.id)).map((f) => f.wilaya.toLowerCase()));

  const data: MapData = useMemo(() => ({
    satellite: false, markers: [], tracks: [], polygons: [], fit: true,
    circles: (rows ?? []).map((r) => ({ id: r.wilaya, lat: r.lat, lng: r.lng, radius: 9000 + r.cases * 4500, color: isOutbreak(r) ? '#DC2626' : r.cases >= 3 ? '#F59E0B' : '#10B981', label: `${r.wilaya} · ${r.cases}`, fill: 0.3 })),
  }), [rows]);

  return (
    <Screen>
      <Header title={t('epi.title')} subtitle={t('epi.sub')} />
      <View style={{ height: 300, borderRadius: 22, overflow: 'hidden' }}>{rows && <OsmMap data={data} />}</View>
      {err && <Notice tone="warning" text={t('epi.err')} style={{ marginTop: 12 }} />}
      <SectionTitle title={t('epi.byWilaya')} />
      {(rows ?? []).map((r) => (
        <Row key={r.wilaya} gap={12} style={{ padding: 12, borderRadius: 16, backgroundColor: p.surface, marginBottom: 8, borderWidth: mine.has(r.wilaya.toLowerCase()) ? 2 : 1, borderColor: mine.has(r.wilaya.toLowerCase()) ? p.primary : p.border }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: (isOutbreak(r) ? '#DC2626' : r.cases >= 3 ? '#F59E0B' : '#10B981') + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={isOutbreak(r) ? 'warning' : 'pulse'} size={20} color={isOutbreak(r) ? '#DC2626' : r.cases >= 3 ? '#D97706' : '#059669'} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong">{wil(r.wilaya)}{mine.has(r.wilaya.toLowerCase()) ? ` · ${t('epi.mine')}` : ''}</T>
            <T v="caption">{t('epi.line', { c: r.cases, f: r.farms, k: r.critical })}</T>
          </View>
          {isOutbreak(r) && <Pill text={t('epi.unusual')} level="critical" small />}
        </Row>
      ))}
      <Card style={{ marginTop: 6 }}>
        <T v="bodyStrong">{t('epi.whatTitle')}</T>
        <T v="small" style={{ marginTop: 6 }}>{t('epi.what')}</T>
      </Card>
      <Notice icon="lock-closed-outline" text={t('epi.privacy')} style={{ marginTop: 12 }} />
    </Screen>
  );
}
