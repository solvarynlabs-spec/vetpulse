import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { Card, Chip, Header, Notice, Pill, Row, Screen, SectionTitle, T } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useAnimals } from '@/store';
import { photoSource } from '@/data/photos';
import { VACCINES, vaccinePlan, type VaxStatus } from '@/data/vaccines';
import type { Species } from '@/types';

const COLOR: Record<VaxStatus, string> = { overdue: '#DC2626', missing: '#EA580C', soon: '#F59E0B', ok: '#10B981', done: '#64748B' };

export default function Vaccines() {
  const p = useTheme();
  const { t, lang, fmt } = useI18n();
  const router = useRouter();
  const animals = useAnimals();
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');
  const [sp, setSp] = useState<Species | 'all'>('all');

  const lines = useMemo(() => animals.flatMap((a) => vaccinePlan(a).map((l) => ({ a, l }))), [animals]);
  const shown = lines.filter(({ a, l }) => (sp === 'all' || a.species === sp) && (filter === 'all' || l.status === 'overdue' || l.status === 'missing' || l.status === 'soon'))
    .sort((x, y) => (x.l.status === 'done' ? 1 : 0) - (y.l.status === 'done' ? 1 : 0) || x.l.days - y.l.days);
  const overdue = lines.filter((x) => x.l.status === 'overdue' || x.l.status === 'missing').length;
  const soon = lines.filter((x) => x.l.status === 'soon').length;

  return (
    <Screen>
      <Header title={t('vax.title')} subtitle={t('vax.sub')} />
      <Row gap={10}>
        <Card style={{ flex: 1, alignItems: 'center' }}><T v="h1" color={COLOR.overdue}>{overdue}</T><T v="caption">{t('vax.overdue')}</T></Card>
        <Card style={{ flex: 1, alignItems: 'center' }}><T v="h1" color={COLOR.soon}>{soon}</T><T v="caption">{t('vax.soon30')}</T></Card>
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginTop: 12 }}>
        <Chip label={t('vax.todo')} active={filter === 'todo'} onPress={() => setFilter('todo')} />
        <Chip label={t('common.all')} active={filter === 'all'} onPress={() => setFilter('all')} />
        {(['all', 'cattle', 'sheep', 'goat', 'horse'] as const).map((s) => <Chip key={s} label={s === 'all' ? t('vax.allSpecies') : t(`species.${s}`)} active={sp === s} onPress={() => setSp(s)} />)}
      </ScrollView>

      <SectionTitle title={t('vax.reminders')} />
      {shown.length === 0 && <Card><Row gap={10}><Ionicons name="checkmark-circle" size={22} color={p.success} /><T v="small" style={{ flex: 1 }}>{t('vax.allGood')}</T></Row></Card>}
      {shown.map(({ a, l }) => (
        <Row key={`${a.id}-${l.rule.id}`} gap={12} style={{ padding: 12, borderRadius: 16, backgroundColor: p.surface, marginBottom: 8, borderWidth: 1, borderColor: p.border }}>
          <Image source={photoSource(a.photo)} style={{ width: 42, height: 42, borderRadius: 12 }} contentFit="cover" />
          <View style={{ flex: 1 }}>
            <T v="bodyStrong" onPress={() => router.push(`/animal/${a.id}`)}>{l.rule.name[lang]} · {a.name}</T>
            <T v="caption">
              {l.status === 'done' ? t('vax.doneOn', { d: fmt.date(l.last!) }) : l.status === 'missing' ? t('vax.never') : l.status === 'overdue' ? t('vax.lateBy', { d: -l.days }) : t('vax.dueIn', { d: l.days, date: fmt.date(l.due!) })}
              {l.rule.campaign ? ` · ${t('vax.campaign')}` : ''}
            </T>
          </View>
          <Pill text={t(`vax.status.${l.status}`)} color={COLOR[l.status]} bg={COLOR[l.status] + '18'} small />
        </Row>
      ))}

      <SectionTitle title={t('vax.programme')} />
      {VACCINES.map((v) => (
        <Card key={v.id} style={{ marginBottom: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="bodyStrong" style={{ flex: 1 }}>{v.name[lang]}</T>
            {v.campaign && <Pill icon="flag-outline" text={t('vax.dsv')} color="#2563EB" bg="#2563EB15" small />}
          </Row>
          <T v="caption" style={{ marginTop: 4 }}>
            {v.species.map((s) => t(`species.${s}`)).join(', ')} · {t('vax.from', { m: v.firstAgeMonths })}
            {v.once ? ` · ${t('vax.once')}` : v.everyDays ? ` · ${t('vax.every', { d: v.everyDays >= 365 ? `${Math.round(v.everyDays / 365)} ${t('vax.years')}` : `${Math.round(v.everyDays / 30)} ${t('vax.months')}` })}` : ''}
          </T>
          <T v="small" style={{ marginTop: 4 }}>{v.note[lang]}</T>
        </Card>
      ))}
      <Notice tone="warning" text={t('vax.disclaimer')} style={{ marginTop: 6 }} />
    </Screen>
  );
}
