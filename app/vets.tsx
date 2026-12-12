import React, { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Button, Card, Header, Notice, Row, Screen, SectionTitle, T } from '@/components/ui';
import { OsmMap, type MapData } from '@/components/map/OsmMap';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { WILAYAS } from '@/data/wilayas';
import { haversine } from '@/services/geo';
import { api } from '@/services/api';

interface Vet { id: string; name: string; phone?: string; clinic?: string; wilaya?: string; lat: number; lng: number }

const place = (w?: string, seed = 0) => {
  const c = WILAYAS.find((x) => x.name.toLowerCase() === (w ?? '').toLowerCase());
  return { lat: (c?.lat ?? 36.2) + ((seed % 7) - 3) * 0.004, lng: (c?.lng ?? 5.4) + ((seed % 5) - 2) * 0.005 };
};

export default function Vets() {
  const p = useTheme();
  const { t, wil } = useI18n();
  const router = useRouter();
  const me = useCurrentUser();
  const users = useApp((s) => s.users);
  const farms = useApp((s) => s.farms);
  const threads = useApp((s) => s.threads);
  const farm = farms.find((f) => me?.farmIds.includes(f.id));
  const [server, setServer] = useState<Vet[] | null>(null);

  useEffect(() => {
    api<{ id: string; name: string; phone?: string; clinic?: string; wilaya?: string }[]>('/vets').then((r) => setServer(r.map((v, i) => ({ ...v, ...place(v.wilaya, i) })))).catch(() => setServer([]));
  }, []);

  const vets: Vet[] = useMemo(() => {
    const local = users.filter((u) => u.role === 'vet').map((u, i) => ({ id: u.id, name: u.name, phone: u.phone, clinic: u.clinic, wilaya: u.wilaya, ...place(u.wilaya, i + 3) }));
    const all = [...local, ...(server ?? []).filter((s) => !local.some((l) => l.id === s.id))];
    return all.sort((a, b) => (farm ? haversine(farm.lat, farm.lng, a.lat, a.lng) - haversine(farm.lat, farm.lng, b.lat, b.lng) : 0));
  }, [users, server, farm]);

  const data: MapData = useMemo(() => ({
    satellite: false, tracks: [], circles: [], polygons: [], fit: true,
    markers: [
      ...(farm ? [{ id: `farm-${farm.id}`, lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...vets.map((v) => ({ id: v.id, lat: v.lat, lng: v.lng, label: v.name.replace(/^Dr\.?\s*/, 'Dr '), color: '#10B981', kind: 'vet' as const })),
    ],
  }), [vets, farm]);

  const chat = (v: Vet) => {
    const th = threads.find((x) => x.members.includes(v.id) && me && x.members.includes(me.id));
    router.push(th ? `/messages/${th.id}` : '/messages');
  };

  return (
    <Screen>
      <Header title={t('vets.title')} subtitle={t('vets.sub')} />
      <View style={{ height: 260, borderRadius: 22, overflow: 'hidden' }}><OsmMap data={data} /></View>
      <SectionTitle title={t('vets.list', { n: vets.length })} />
      {vets.map((v) => (
        <Card key={v.id} style={{ marginBottom: 10 }}>
          <Row gap={12}>
            <Avatar name={v.name} />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{v.name}</T>
              <T v="caption">{v.clinic ?? '—'}{v.wilaya ? ` · ${wil(v.wilaya)}` : ''}</T>
              {farm && <T v="caption" color={p.primary}>{t('vets.km', { d: (haversine(farm.lat, farm.lng, v.lat, v.lng) / 1000).toFixed(0) })}</T>}
            </View>
          </Row>
          <Row gap={10} style={{ marginTop: 12 }}>
            <Button small icon="call" title={t('vets.call')} disabled={!v.phone} onPress={() => v.phone && Linking.openURL(`tel:${v.phone.replace(/\s/g, '')}`)} style={{ flex: 1 }} />
            <Button small variant="outline" icon="chatbubbles-outline" title={t('vets.message')} onPress={() => chat(v)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      <Notice icon="information-circle-outline" text={t('vets.note')} />
    </Screen>
  );
}
