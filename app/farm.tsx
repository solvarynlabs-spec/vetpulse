import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@/components/icons';
import { Button, Card, Chip, Field, Header, IconBtn, Input, Notice, Pill, Row, Screen, SectionTitle, Segmented, Sheet, T, haptic } from '@/components/ui';
import { DateInput } from '@/components/DateInput';
import { PlanCard } from '@/components/PlanGate';
import { useRights } from '@/services/billing';
import { FarmForm } from '@/components/FarmForm';
import { BarChart } from '@/components/charts';
import { SPECIES_ICON } from '@/components/animal';
import { useHerdStats } from '@/components/herd';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser, uid } from '@/store';
import { PHOTOS } from '@/data/photos';
import type { Farm, Species } from '@/types';

type Tab = 'farms' | 'groups' | 'stats';

export default function FarmScreen() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const me = useCurrentUser();
  const farmsAll = useApp((s) => s.farms);
  const upsertFarm = useApp((s) => s.upsertFarm);
  const upsertUser = useApp((s) => s.upsertUser);
  const upsertAnimal = useApp((s) => s.upsertAnimal);
  const { animals, levels } = useHerdStats();
  const farms = farmsAll.filter((f) => me?.role === 'vet' || me?.farmIds.includes(f.id));
  const { full } = useRights();
  const [tab, setTab] = useState<Tab>('farms');
  const [edit, setEdit] = useState<Farm | 'new' | null>(null);
  const [vacc, setVacc] = useState<string | null>(null);
  const [vaccName, setVaccName] = useState('');
  const [vaccNext, setVaccNext] = useState('');
  const [msg, setMsg] = useState<string>();

  const groups = useMemo(() => {
    const m = new Map<string, typeof animals>();
    for (const a of animals) { const g = a.group ?? t('farm.noGroup'); m.set(g, [...(m.get(g) ?? []), a]); }
    return [...m.entries()];
  }, [animals, t]);

  const applyVacc = () => {
    if (!vacc || vaccName.trim().length < 3) return;
    if (vaccNext && !/^\d{4}-\d{2}-\d{2}$/.test(vaccNext)) return;
    const list = groups.find(([g]) => g === vacc)?.[1] ?? [];
    for (const a of list) upsertAnimal({ ...a, vaccinations: [{ id: uid('v'), name: vaccName.trim(), date: new Date().toISOString(), nextDue: vaccNext ? new Date(vaccNext).toISOString() : undefined, vet: me?.role === 'vet' ? me.name : undefined }, ...a.vaccinations] });
    haptic.success();
    setMsg(t('farm.vaccDone', { n: list.length, v: vaccName.trim() }));
    setVacc(null); setVaccName(''); setVaccNext('');
  };

  const species: Species[] = ['cattle', 'sheep', 'goat', 'horse'];

  return (
    <Screen>
      <Header title={t('farm.title')} right={me?.role === 'breeder' ? <IconBtn icon="add" tone="primary" onPress={() => setEdit('new')} label={t('farm.add')} /> : undefined} />
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: 'farms', label: t('farm.tabFarms') }, { key: 'groups', label: t('farm.tabGroups') }, { key: 'stats', label: t('farm.tabStats') }]} />
      {!!msg && <Notice tone="success" icon="checkmark-circle-outline" text={msg} style={{ marginTop: 12 }} />}

      {tab === 'farms' && farms.map((f, i) => {
        const herd = animals.filter((a) => a.farmId === f.id);
        return (
          <Card key={f.id} pad={0} style={{ marginTop: 14, overflow: 'hidden' }}>
            <Image source={i % 2 ? PHOTOS.herd_sunset : PHOTOS.field} style={{ height: 110, width: '100%' }} contentFit="cover" />
            <View style={{ padding: 14 }}>
              <Row><T v="h3" style={{ flex: 1 }}>{f.name}</T></Row>
              <T v="caption">{f.commune ? `${f.commune}, ` : ''}{wil(f.wilaya)} · {f.areaHa} {t('unit.ha')}</T>
              <Row gap={6} wrap style={{ marginTop: 8 }}>
                {f.types.map((s) => <Pill key={s} small text={t(`species.${s}`)} />)}
              </Row>
              <Field label={t('farm.animals')} value={String(herd.length)} />
              <Field label={t('farm.buildings')} value={f.buildings.join(', ') || '—'} />
              <Field label={t('farm.gps')} value={`${f.lat.toFixed(4)}, ${f.lng.toFixed(4)}`} />
              <Row gap={8} style={{ marginTop: 12 }}>
                <Button small variant="secondary" icon="create-outline" title={t('common.edit')} onPress={() => setEdit(f)} style={{ flex: 1 }} />
                <Button small variant="outline" icon="map-outline" title={t('quick.gps')} onPress={() => router.push('/map')} style={{ flex: 1 }} />
              </Row>
            </View>
          </Card>
        );
      })}

      {tab === 'groups' && (
        <View style={{ marginTop: 14 }}>
          {groups.map(([g, list]) => (
            <Card key={g} style={{ marginBottom: 10 }} pad={14}>
              <Row>
                <View style={{ flex: 1 }}>
                  <T v="bodyStrong">{g}</T>
                  <T v="caption">{t('farm.groupCount', { n: list.length })} · {farmsAll.find((f) => f.id === list[0]?.farmId)?.name}</T>
                </View>
                <Button small full={false} variant="secondary" icon="shield-checkmark-outline" title={t('farm.vaccinate')} onPress={() => setVacc(g)} />
              </Row>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
                {list.map((a) => <Chip key={a.id} label={a.name} onPress={() => router.push(`/animal/${a.id}`)} />)}
              </ScrollView>
            </Card>
          ))}
        </View>
      )}

      {tab === 'stats' && (
        <View style={{ marginTop: 14 }}>
          <Card>
            <T v="title" style={{ marginBottom: 10 }}>{t('farm.bySpecies')}</T>
            <BarChart data={species.map((s) => ({ label: t(`species.${s}`).slice(0, 8), value: animals.filter((a) => a.species === s).length }))} />
          </Card>
          <SectionTitle title={t('farm.healthBySpecies')} />
          {species.map((s) => {
            const list = animals.filter((a) => a.species === s);
            if (!list.length) return null;
            const ok = list.filter((a) => levels[a.id] === 'normal').length;
            return (
              <Card key={s} pad={14} style={{ marginBottom: 8 }}>
                <Row gap={10}>
                  <MaterialCommunityIcons name={SPECIES_ICON[s]} size={22} color={p.primary} />
                  <T v="bodyStrong" style={{ flex: 1 }}>{t(`species.${s}`)}</T>
                  <T v="small">{ok}/{list.length} {t('home.healthy').toLowerCase()}</T>
                </Row>
                <Row gap={6} style={{ marginTop: 8 }}>
                  <Pill small level="normal" text={`${ok}`} />
                  <Pill small level="watch" text={`${list.filter((a) => levels[a.id] === 'watch').length}`} />
                  <Pill small level="critical" text={`${list.filter((a) => levels[a.id] === 'critical').length}`} />
                  <T v="caption" style={{ flex: 1, textAlign: 'right' }}>{t('farm.avgWeight')} {Math.round(list.reduce((x, a) => x + a.weightKg, 0) / list.length)} kg</T>
                </Row>
              </Card>
            );
          })}
          <SectionTitle title={t('farm.vaccDue')} />
          <Card>
            {animals.flatMap((a) => a.vaccinations.filter((v) => v.nextDue && new Date(v.nextDue).getTime() - Date.now() < 45 * 864e5).map((v) => ({ a, v }))).sort((x, y) => +new Date(x.v.nextDue!) - +new Date(y.v.nextDue!)).map(({ a, v }) => (
              <Field key={a.id + v.id} label={`${a.name} — ${v.name}`} value={fmt.date(v.nextDue!)} />
            ))}
          </Card>
        </View>
      )}

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? t('farm.add') : t('farm.edit')}>
        {edit === 'new' && full('farms') ? <PlanCard room="farms" /> : edit && me && (
          <FarmForm
            initial={edit === 'new' ? undefined : edit}
            ownerId={edit === 'new' ? me.id : edit.ownerId}
            submitLabel={t('common.save')}
            onSubmit={(f) => { upsertFarm(f); if (edit === 'new') upsertUser({ ...me, farmIds: [...me.farmIds, f.id] }); setEdit(null); }}
          />
        )}
      </Sheet>
      <Sheet visible={!!vacc} onClose={() => setVacc(null)} title={t('farm.collectiveVacc')}>
        <T v="small" style={{ marginBottom: 12 }}>{t('farm.collectiveVaccSub', { g: vacc ?? '' })}</T>
        <Input label={t('animal.vaccine')} value={vaccName} onChangeText={setVaccName} placeholder="Entérotoxémie" />
        <DateInput label={t('animal.nextDueYmd')} value={vaccNext} onChange={setVaccNext} />
        <Button title={t('farm.applyVacc')} icon="shield-checkmark" onPress={applyVacc} disabled={vaccName.trim().length < 3} />
      </Sheet>
    </Screen>
  );
}
