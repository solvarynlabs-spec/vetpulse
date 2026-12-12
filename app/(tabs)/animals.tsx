import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, Chip, EmptyState, FadeIn, Input, Row, Screen, T, Toggle } from '@/components/ui';
import { PageHero, GlassIcon } from '@/components/PageHero';
import { Ionicons } from '@/components/icons';
import { PHOTOS } from '@/data/photos';
import { AnimalPhotoCard, AnimalRow } from '@/components/animal';
import { useHerdStats } from '@/components/herd';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals, useApp, useCurrentUser } from '@/store';
import type { Level, Species } from '@/types';

export default function Animals() {
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const me = useCurrentUser();
  const [q, setQ] = useState('');
  const [species, setSpecies] = useState<Species | 'all'>('all');
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [farm, setFarm] = useState<string>('all');
  const [archived, setArchived] = useState(false);
  const [grid, setGrid] = useState(false);
  const all = useAnimals(true);
  const farms = useApp((s) => s.farms);
  const { levels } = useHerdStats();

  const myFarms = me?.role === 'vet' ? farms : farms.filter((f) => me?.farmIds.includes(f.id));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all
      .filter((a) => (archived ? a.archived : !a.archived))
      .filter((a) => me?.role === 'vet' || myFarms.some((f) => f.id === a.farmId))
      .filter((a) => species === 'all' || a.species === species)
      .filter((a) => level === 'all' || (levels[a.id] ?? 'normal') === level)
      .filter((a) => farm === 'all' || a.farmId === farm)
      .filter((a) => !s || [a.name, a.tag, a.breed, a.group ?? ''].some((x) => x.toLowerCase().includes(s)));
  }, [all, q, species, level, farm, archived, levels, myFarms, me]);

  return (
    <Screen>
      <PageHero
        source={PHOTOS.herd_sunset}
        eyebrow={t('animals.count', { n: list.length })}
        title={me?.role === 'vet' ? t('tab.patients') : t('animals.title')}
        subtitle={myFarms.map((f) => f.name).slice(0, 2).join(' · ')}
        right={<>
          <Pressable onPress={() => router.push('/scan')}><GlassIcon><Ionicons name="qr-code" size={19} color="#fff" /></GlassIcon></Pressable>
          <Pressable onPress={() => router.push('/animal/edit')}><GlassIcon><Ionicons name="add" size={21} color="#fff" /></GlassIcon></Pressable>
        </>}
      >
        <Card pad={10}>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Input icon="search" placeholder={t('animals.search')} value={q} onChangeText={setQ} autoCapitalize="none" style={{ minHeight: 42 }} /></View>
            <Pressable onPress={() => setGrid(!grid)} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Ionicons name={grid ? 'list' : 'grid'} size={20} color={p.primary} />
            </Pressable>
          </Row>
        </Card>
      </PageHero>
      <View style={{ height: 14 }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 8 }}>
        {(['all', 'cattle', 'sheep', 'goat', 'horse'] as const).map((s) => <Chip key={s} label={s === 'all' ? t('common.all') : t(`species.${s}`)} active={species === s} onPress={() => setSpecies(s)} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 8 }}>
        {(['all', 'normal', 'watch', 'critical'] as const).map((l) => <Chip key={l} label={l === 'all' ? t('animals.anyHealth') : t(`level.${l}`)} active={level === l} onPress={() => setLevel(l)} />)}
      </ScrollView>
      {myFarms.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 8 }}>
          <Chip label={t('animals.allFarms')} icon="business-outline" active={farm === 'all'} onPress={() => setFarm('all')} />
          {myFarms.map((f) => <Chip key={f.id} label={f.name} active={farm === f.id} onPress={() => setFarm(f.id)} />)}
        </ScrollView>
      )}
      <Row style={{ justifyContent: 'space-between', marginVertical: 8 }}>
        <T v="small" color={p.textMuted}>{t('animals.showArchived')}</T>
        <Toggle value={archived} onChange={setArchived} />
      </Row>
      {list.length === 0 ? (
        <EmptyState icon="paw-outline" title={t('animals.empty')} text={t('animals.emptySub')} action={t('animals.add')} onAction={() => router.push('/animal/edit')} />
      ) : (
        grid ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 }}>
            {list.map((a, i) => <FadeIn key={a.id} delay={i * 35} style={{ width: '48%' }}><AnimalPhotoCard animal={a} fluid /></FadeIn>)}
          </View>
        ) : list.map((a, i) => <FadeIn key={a.id} delay={i * 35}><AnimalRow animal={a} /></FadeIn>)
      )}
    </Screen>
  );
}
