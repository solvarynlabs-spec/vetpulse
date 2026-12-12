import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@/components/icons';
import { Image } from 'expo-image';
import { AnimatedNumber, Card, FadeIn, LevelPill, PopIn, Row, Screen, SectionTitle, T, haptic, type IonName } from '@/components/ui';
import { AnimalPhotoCard } from '@/components/animal';
import { Ring, StackBar, Sparkline } from '@/components/charts';
import { useHerdStats } from '@/components/herd';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser, useLive } from '@/store';
import { tk } from '@/services/alerts';
import { photoSource } from '@/data/photos';
import VetHome from '@/screens/VetHome';
import { Footer } from '@/components/Footer';
import { TopBar } from '@/components/TopBar';
import { ZoneMapCard } from '@/components/ZoneMapCard';
import { QuickActions } from '@/components/QuickActions';
import { HerdStatusCard } from '@/components/HerdStatusCard';

export default function Home() {
  const user = useCurrentUser();
  if (user?.role === 'vet') return <VetHome />;
  return <BreederHome />;
}

function BreederHome() {
  const router = useRouter();
  const p = useTheme();
  const { t, fmt, wil } = useI18n();
  const stats = useHerdStats();
  const appointments = useApp((s) => s.appointments);
  const allAnimals = useApp((s) => s.animals);
  const buffer = useLive((s) => s.buffer);
  const latest = useLive((s) => s.latest);
  const users = useApp((s) => s.users);
  const me = useCurrentUser();
  const farmsAll = useApp((s) => s.farms);
  const activeFire = useApp((s) => s.fires.some((f) => f.active && me?.farmIds.includes(f.farmId)));
  const farms = farmsAll.filter((f) => me?.farmIds.includes(f.id)).slice(0, 2);
  const recentAlerts = stats.alerts.slice(0, 4);
  const upcoming = appointments.filter((a) => a.status === 'planned' && new Date(a.date).getTime() > Date.now() - 3600e3 && stats.animals.some((x) => x.id === a.animalId)).sort((a, b) => +new Date(a.date) - +new Date(b.date)).slice(0, 3);
  const monitored = stats.animals.filter((a) => latest[a.id]).slice(0, 4);
  const sorted = [...stats.animals].sort((a, b) => ({ critical: 0, watch: 1, normal: 2 }[stats.levels[a.id]] - { critical: 0, watch: 1, normal: 2 }[stats.levels[b.id]]));

  return (
    <Screen>
      <TopBar photo="pasture_seraidi" subtitle={farms.map((f) => `${f.name}, ${wil(f.wilaya)}`).join(' · ')}>
        <FadeIn>
          <HerdStatusCard stats={stats} />
        </FadeIn>
      </TopBar>

      {activeFire && (
        <Card tone="danger" onPress={() => router.push('/evacuation')} style={{ marginTop: 12, backgroundColor: '#7F1D1D' }} pad={14}>
          <Row gap={12}>
            <Ionicons name="flame" size={26} color="#FDBA74" />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong" color="#fff">{t('home.fireBanner')}</T>
              <T v="caption" color="rgba(255,255,255,0.85)">{t('home.fireBannerSub')}</T>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Row>
        </Card>
      )}

      {stats.critical > 0 && (
        <Card tone="danger" onPress={() => router.push('/alerts')} style={{ marginTop: 12 }} pad={14}>
          <Row gap={12}>
            <Ionicons name="warning" size={24} color="#fff" />
            <View style={{ flex: 1 }}>
              <T v="bodyStrong" color="#fff">{t('home.criticalBanner', { n: stats.critical })}</T>
              <T v="caption" color="rgba(255,255,255,0.85)">{t('home.criticalBannerSub')}</T>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Row>
        </Card>
      )}

      <QuickActions />
      <FadeIn delay={200}>
        <Pressable onPress={() => router.push('/tools')} style={({ pressed }) => ({ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: '#0F172A', opacity: pressed ? 0.9 : 1 })}>
          <View style={{ flexDirection: 'row' }}>
            {(['flame', 'heart-circle', 'medical', 'storefront'] as const).map((ic, i) => (
              <View key={ic} style={{ width: 34, height: 34, borderRadius: 17, marginLeft: i ? -8 : 0, backgroundColor: ['#EA580C', '#DB2777', '#2563EB', '#16A34A'][i], alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#0F172A' }}>
                <Ionicons name={ic} size={16} color="#fff" />
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <T v="bodyStrong" color="#fff">{t('home.tools')}</T>
            <T v="caption" color="rgba(255,255,255,0.7)">{t('home.toolsSub')}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#34D399" />
        </Pressable>
      </FadeIn>

      <SectionTitle title={t('zone.title')} action={t('zone.open')} onAction={() => router.push('/map')} />
      <FadeIn delay={250}><ZoneMapCard /></FadeIn>

      <SectionTitle title={t('home.myAnimals')} action={t('common.seeAll')} onAction={() => router.push('/(tabs)/animals')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 18, paddingBottom: 8 }} style={{ marginHorizontal: -2 }}>
        {sorted.map((a) => <AnimalPhotoCard key={a.id} animal={a} />)}
      </ScrollView>

      <SectionTitle title={t('home.latestMeasures')} action={t('home.openMonitoring')} onAction={() => router.push('/(tabs)/monitoring')} />
      <Card pad={0}>
        {monitored.length === 0 && <T v="small" style={{ padding: 16 }}>{t('home.noLive')}</T>}
        {monitored.map((a, i) => {
          const r = latest[a.id];
          const b = buffer[a.id] ?? [];
          return (
            <Pressable key={a.id} onPress={() => router.push({ pathname: '/(tabs)/monitoring', params: { id: a.id } })} style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12, borderBottomWidth: i < monitored.length - 1 ? 1 : 0, borderColor: p.border }}>
              <Image source={photoSource(a.photo)} style={{ width: 40, height: 40, borderRadius: 12 }} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Row gap={6}><T v="bodyStrong">{a.name}</T></Row>
                <T v="caption">{fmt.time(r.t)} · {r.station ? t('st.source') : `${r.activity}/100 ${t('param.activityShort')}`}</T>
              </View>
              <Sparkline data={b.map((x) => x.hr)} color="#EF4444" width={64} />
              <View style={{ alignItems: 'flex-end', width: 70 }}>
                <T v="bodyStrong" style={{ fontSize: 14 }}>{r.hr} <T v="caption">{t('unit.bpm')}</T></T>
                <T v="caption" color={r.temp > 39.5 ? p.danger : p.textMuted}>{r.temp.toFixed(1)} °C</T>
              </View>
            </Pressable>
          );
        })}
      </Card>

      <SectionTitle title={t('home.recentActivity')} action={t('common.seeAll')} onAction={() => router.push('/alerts')} />
      <Card pad={0}>
        {recentAlerts.length === 0 && <T v="small" style={{ padding: 16 }}>{t('alerts.none')}</T>}
        {recentAlerts.map((al, i) => {
          const a = allAnimals.find((x) => x.id === al.animalId);
          return (
            <Pressable key={al.id} onPress={() => router.push(`/alerts/${al.id}`)} style={{ flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center', borderBottomWidth: i < recentAlerts.length - 1 ? 1 : 0, borderColor: p.border }}>
              <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: al.level === 'critical' ? p.danger : al.level === 'watch' ? p.warning : p.success }} />
              <View style={{ flex: 1 }}>
                <T v="bodyStrong" numberOfLines={1}>{a?.name} · {t(`param.${al.param}`)}</T>
                <T v="caption" numberOfLines={1}>{tk(t, al.message)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <LevelPill level={al.level} small />
                <T v="caption" style={{ fontSize: 10.5 }}>{fmt.ago(al.date)}</T>
              </View>
            </Pressable>
          );
        })}
      </Card>

      <SectionTitle title={t('home.appointments')} action={t('common.seeAll')} onAction={() => router.push('/appointments')} />
      {upcoming.length === 0 && <Card><T v="small">{t('appt.none')}</T></Card>}
      {upcoming.map((ap) => {
        const a = allAnimals.find((x) => x.id === ap.animalId);
        const vet = users.find((u) => u.id === ap.vetId);
        const d = new Date(ap.date);
        return (
          <Card key={ap.id} style={{ marginBottom: 10 }} pad={12} onPress={() => router.push('/appointments')}>
            <Row gap={12}>
              <View style={{ width: 54, height: 58, borderRadius: 14, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <T v="caption" color={p.primary}>{fmt.dateShort(d).split(' ')[1]}</T>
                <T v="h2" color={p.primary}>{d.getDate()}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong" numberOfLines={1}>{ap.reason}</T>
                <T v="caption">{a?.name} · {vet?.name} · {fmt.time(d)}</T>
              </View>
              <Ionicons name="calendar-outline" size={20} color={p.textFaint} />
            </Row>
          </Card>
        );
      })}
      <Footer />
    </Screen>
  );
}
