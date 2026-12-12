import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@/components/icons';
import { Card, FadeIn, Notice, Row, Screen, SectionTitle, T, haptic, type IonName } from '@/components/ui';
import { AnimalRow } from '@/components/animal';
import { useHerdStats } from '@/components/herd';
import { TopBar } from '@/components/TopBar';
import { Footer } from '@/components/Footer';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';

function Tile({ icon, label, sub, color, onPress }: { icon: IonName; label: string; sub: string; color: string; onPress: () => void }) {
  const p = useTheme();
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => [{ width: '48%', backgroundColor: p.surface, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: p.border, opacity: pressed ? 0.8 : 1 }, shadow(p, 1)]}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color + (p.dark ? '26' : '14'), alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
        <Ionicons name={icon} size={21} color={color} />
      </View>
      <T v="bodyStrong">{label}</T>
      <T v="caption">{sub}</T>
    </Pressable>
  );
}

export default function VetHome() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const me = useCurrentUser();
  const stats = useHerdStats();
  const appts = useApp(useShallow((s) => s.appointments.filter((a) => a.vetId === me?.id && a.status === 'planned')));
  const consultations = useApp((s) => s.consultations);
  const farms = useApp((s) => s.farms);
  const users = useApp((s) => s.users);
  const threads = useApp(useShallow((s) => s.threads.filter((x) => me && x.members.includes(me.id))));
  const animals = useApp((s) => s.animals);
  const breeders = users.filter((u) => u.role === 'breeder');
  const today = appts.filter((a) => new Date(a.date).toDateString() === new Date().toDateString());
  const priority = stats.animals.filter((a) => stats.levels[a.id] !== 'normal').sort((a, b) => (stats.levels[a.id] === 'critical' ? -1 : 1) - (stats.levels[b.id] === 'critical' ? -1 : 1));
  const activeTreatments = animals.reduce((n, a) => n + a.treatments.filter((x) => x.status === 'active').length, 0);

  return (
    <Screen>
      <TopBar photo="vet_team" subtitle={me?.clinic ?? t('vet.practice')}>
        <FadeIn>
          <Card style={{ padding: 18 }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <T v="label" upper>{t('vet.patients')}</T>
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              {[
                { v: stats.total, l: t('vet.patients'), c: p.text },
                { v: stats.critical, l: t('home.critical'), c: p.danger },
                { v: stats.watch, l: t('home.watch'), c: p.warning },
                { v: today.length, l: t('vet.today'), c: p.primary },
              ].map((x) => (
                <View key={x.l} style={{ alignItems: 'center', flex: 1 }}>
                  <T v="h1" color={x.c}>{x.v}</T>
                  <T v="caption" numberOfLines={1}>{x.l}</T>
                </View>
              ))}
            </Row>
          </Card>
        </FadeIn>
      </TopBar>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16, justifyContent: 'space-between' }}>
        <Tile icon="people" label={t('vet.breeders')} sub={t('vet.breedersSub', { n: breeders.length, f: farms.length })} color="#059669" onPress={() => router.push('/vet/breeders')} />
        <Tile icon="clipboard" label={t('vet.consultations')} sub={t('vet.consultSub', { n: consultations.length })} color="#2563EB" onPress={() => router.push('/vet/consultations')} />
        <Tile icon="calendar" label={t('vet.calendar')} sub={t('vet.calendarSub', { n: appts.length })} color="#F59E0B" onPress={() => router.push('/appointments')} />
        <Tile icon="chatbubbles" label={t('vet.messages')} sub={t('vet.messagesSub', { n: threads.length })} color="#8B5CF6" onPress={() => router.push('/messages')} />
        <Tile icon="medkit" label={t('vet.treatments')} sub={t('vet.treatmentsSub', { n: activeTreatments })} color="#DC2626" onPress={() => router.push('/vet/treatments')} />
        <Tile icon="document-text" label={t('vet.reports')} sub={t('vet.reportsSub')} color="#64748B" onPress={() => router.push('/reports')} />
      </View>

      {breeders.length === 0 && <Notice text={t('vet.noBreeder')} style={{ marginTop: 14 }} />}
      <SectionTitle title={t('vet.priority')} action={t('common.seeAll')} onAction={() => router.push('/(tabs)/animals')} />
      {priority.length === 0 && <Card><T v="small">{t('vet.noPriority')}</T></Card>}
      {priority.slice(0, 5).map((a) => <AnimalRow key={a.id} animal={a} />)}

      <SectionTitle title={t('vet.todayAgenda')} action={t('vet.calendar')} onAction={() => router.push('/appointments')} />
      {appts.length === 0 && <Card><T v="small">{t('appt.none')}</T></Card>}
      {appts.sort((a, b) => +new Date(a.date) - +new Date(b.date)).slice(0, 4).map((ap) => {
        const a = animals.find((x) => x.id === ap.animalId);
        const f = farms.find((x) => x.id === ap.farmId);
        return (
          <Card key={ap.id} pad={12} style={{ marginBottom: 10 }} onPress={() => router.push({ pathname: '/vet/consultation-new', params: { animalId: ap.animalId, apptId: ap.id } })}>
            <Row gap={12}>
              <View style={{ width: 56, alignItems: 'center' }}>
                <T v="bodyStrong" color={p.primary}>{fmt.time(ap.date)}</T>
                <T v="caption">{fmt.dateShort(ap.date)}</T>
              </View>
              <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: p.border }} />
              <View style={{ flex: 1 }}>
                <T v="bodyStrong" numberOfLines={1}>{ap.reason}</T>
                <T v="caption" numberOfLines={1}>{a?.name} · {f?.name}, {wil(f?.wilaya)}</T>
              </View>
              <Ionicons name="create-outline" size={20} color={p.primary} />
            </Row>
          </Card>
        );
      })}
      <Footer />
    </Screen>
  );
}
