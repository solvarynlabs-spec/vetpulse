import React, { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { confirmAsk } from '@/components/Confirm';
import { chooseVet, openThread, removeVet } from '@/services/share';
import { useRouter } from 'expo-router';
import { Avatar, Button, Card, Header, Notice, Pill, Row, Screen, SectionTitle, T } from '@/components/ui';
import { PlanCard } from '@/components/PlanGate';
import { useRights } from '@/services/billing';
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
  const vetIds = useApp((s) => s.vetIds);
  const { can } = useRights();
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ text: string; ok: boolean }>();
  const farm = farms.find((f) => me?.farmIds.includes(f.id));
  const [server, setServer] = useState<Vet[] | null>(null);

  useEffect(() => {
    api<{ id: string; name: string; phone?: string; clinic?: string; wilaya?: string }[]>('/vets').then((r) => setServer(r.map((v, i) => ({ ...v, ...place(v.wilaya, i) })))).catch(() => setServer([]));
  }, []);

  const vets: Vet[] = useMemo(() => {
    const local = users.filter((u) => u.role === 'vet').map((u, i) => ({ id: u.id, name: u.name, phone: u.phone, clinic: u.clinic, wilaya: u.wilaya, ...place(u.wilaya, i + 3) }));
    const all = [...local, ...(server ?? []).filter((s) => !local.some((l) => l.id === s.id))];
    return all.sort((a, b) => Number(vetIds.includes(b.id)) - Number(vetIds.includes(a.id)) || (farm ? haversine(farm.lat, farm.lng, a.lat, a.lng) - haversine(farm.lat, farm.lng, b.lat, b.lng) : 0));
  }, [users, server, farm, vetIds]);

  const data: MapData = useMemo(() => ({
    satellite: false, tracks: [], circles: [], polygons: [], fit: true,
    markers: [
      ...(farm ? [{ id: `farm-${farm.id}`, lat: farm.lat, lng: farm.lng, label: farm.name, color: '#0F172A', kind: 'farm' as const }] : []),
      ...vets.map((v) => ({ id: v.id, lat: v.lat, lng: v.lng, label: v.name.replace(/^Dr\.?\s*/, 'Dr '), color: '#10B981', kind: 'vet' as const })),
    ],
  }), [vets, farm]);

  const chat = (v: Vet) => {
    if (me) router.push(`/messages/${openThread(v).id}`);
  };
  const run = async (v: Vet, job: () => Promise<void>, done: string) => {
    setBusy(v.id); setMsg(undefined);
    try { await job(); setMsg({ ok: true, text: t(done, { name: v.name }) }); } catch { setMsg({ ok: false, text: t('vets.fail') }); }
    setBusy(undefined);
  };
  const choose = (v: Vet) => run(v, () => chooseVet(v), 'vets.chosenMsg');
  const remove = async (v: Vet) => {
    if (await confirmAsk({ title: t('vets.removeQ', { name: v.name }), message: t('vets.removeSub'), confirmLabel: t('vets.remove'), danger: true })) run(v, () => removeVet(v.id), 'vets.removedMsg');
  };

  return (
    <Screen>
      <Header title={t('vets.title')} subtitle={t('vets.sub')} />
      <View style={{ height: 260, borderRadius: 22, overflow: 'hidden' }}><OsmMap data={data} /></View>
      {!can('vet') && <PlanCard feat="vet" />}
      {me?.role === 'breeder' && can('vet') && <Notice text={t('vets.shareInfo')} style={{ marginTop: 12 }} />}
      {msg && <Notice tone={msg.ok ? 'success' : 'warning'} text={msg.text} style={{ marginTop: 8 }} />}
      <SectionTitle title={t('vets.list', { n: vets.length })} />
      {vets.map((v) => (
        <Card key={v.id} style={{ marginBottom: 10 }}>
          <Row gap={12}>
            <Avatar name={v.name} />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{v.name}</T>
              {vetIds.includes(v.id) && <Pill small level="normal" icon="checkmark-circle" text={t('vets.isMine')} />}
              <T v="caption">{v.clinic ?? '—'}{v.wilaya ? ` · ${wil(v.wilaya)}` : ''}</T>
              {farm && <T v="caption" color={p.primary}>{t('vets.km', { d: (haversine(farm.lat, farm.lng, v.lat, v.lng) / 1000).toFixed(0) })}</T>}
            </View>
          </Row>
          <Row gap={10} style={{ marginTop: 12 }}>
            <Button small icon="call" title={t('vets.call')} disabled={!v.phone} onPress={() => v.phone && Linking.openURL(`tel:${v.phone.replace(/\s/g, '')}`)} style={{ flex: 1 }} />
            <Button small variant="outline" icon="chatbubbles-outline" title={t('vets.message')} onPress={() => chat(v)} style={{ flex: 1 }} />
          </Row>
          {me?.role === 'breeder' && (vetIds.includes(v.id)
            ? <Button small variant="ghost" icon="close-circle" title={t('vets.remove')} loading={busy === v.id} onPress={() => remove(v)} style={{ marginTop: 8 }} />
            : can('vet') && <Button small variant="secondary" icon="add-circle" title={t('vets.choose')} loading={busy === v.id} disabled={!!busy} onPress={() => choose(v)} style={{ marginTop: 8 }} />)}
        </Card>
      ))}
      <Notice icon="information-circle-outline" text={t('vets.note')} />
    </Screen>
  );
}
