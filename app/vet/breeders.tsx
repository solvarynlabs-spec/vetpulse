import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Button, Card, Header, Input, Pill, Row, Screen, T } from '@/components/ui';
import { useHerdStats } from '@/components/herd';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser, uid } from '@/store';

export default function Breeders() {
  const router = useRouter();
  const p = useTheme();
  const { t, wil } = useI18n();
  const me = useCurrentUser();
  const users = useApp(useShallow((s) => s.users.filter((u) => u.role === 'breeder')));
  const farms = useApp((s) => s.farms);
  const threads = useApp((s) => s.threads);
  const upsertThread = useApp((s) => s.upsertThread);
  const { animals, levels } = useHerdStats();
  const [q, setQ] = useState('');
  const list = users.filter((u) => !q || `${u.name} ${u.wilaya ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  const message = (uidOther: string, name: string) => {
    if (!me) return;
    let th = threads.find((x) => x.members.includes(me.id) && x.members.includes(uidOther));
    if (!th) { th = { id: uid('th'), members: [me.id, uidOther], title: name }; upsertThread(th); }
    router.push(`/messages/${th.id}`);
  };

  return (
    <Screen>
      <Header title={t('vet.breeders')} subtitle={t('vet.breedersSub', { n: users.length, f: farms.length })} />
      <Input icon="search" placeholder={t('common.search')} value={q} onChangeText={setQ} />
      {list.map((u) => {
        const fs = farms.filter((f) => u.farmIds.includes(f.id));
        const herd = animals.filter((a) => fs.some((f) => f.id === a.farmId));
        const crit = herd.filter((a) => levels[a.id] === 'critical').length;
        const watch = herd.filter((a) => levels[a.id] === 'watch').length;
        return (
          <Card key={u.id} style={{ marginBottom: 12 }}>
            <Row gap={12}>
              <Avatar name={u.name} size={50} />
              <View style={{ flex: 1 }}>
                <T v="title">{u.name}</T>
                <T v="caption">{u.phone ?? u.email}</T>
                <Row gap={6} style={{ marginTop: 4 }}>
                  <Pill small text={t('vet.animalsN', { n: herd.length })} />
                  {crit > 0 && <Pill small level="critical" text={`${crit}`} />}
                  {watch > 0 && <Pill small level="watch" text={`${watch}`} />}
                </Row>
              </View>
            </Row>
            {fs.map((f) => (
              <Row key={f.id} gap={8} style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: p.surface2 }}>
                <T v="small" color={p.text} style={{ flex: 1 }}>🏠 {f.name} — {f.commune}, {wil(f.wilaya)}</T>
                <T v="caption">{f.areaHa} ha</T>
              </Row>
            ))}
            <Row gap={8} style={{ marginTop: 12 }}>
              <Button small variant="secondary" icon="chatbubbles-outline" title={t('vet.message')} onPress={() => message(u.id, u.name)} style={{ flex: 1 }} />
              <Button small variant="outline" icon="map-outline" title={t('quick.gps')} onPress={() => router.push('/map')} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
