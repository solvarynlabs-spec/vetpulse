import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Avatar, Card, FadeIn, Header, Row, Screen, SectionTitle, T } from '@/components/ui';
import { LogoMark } from '@/components/Logo';
import { Ionicons } from '@/components/icons';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { PHOTOS } from '@/data/photos';
import { BRAND } from '@/data/team';

function Block({ icon, color, title, text, bullets }: { icon: string; color: string; title: string; text: string; bullets?: string[] }) {
  const p = useTheme();
  return (
    <Card style={{ marginBottom: 12 }}>
      <Row gap={12} style={{ marginBottom: 10 }}>
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: color + (p.dark ? '26' : '16'), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={21} color={color} />
        </View>
        <T v="h3" style={{ flex: 1 }}>{title}</T>
      </Row>
      <T v="body" color={p.textMuted}>{text}</T>
      {bullets?.map((b) => (
        <Row key={b} gap={8} center={false} style={{ marginTop: 8 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 8 }} />
          <T v="small" color={p.text} style={{ flex: 1 }}>{b}</T>
        </Row>
      ))}
    </Card>
  );
}

export default function About() {
  const p = useTheme();
  const { t } = useI18n();
  return (
    <Screen>
      <Header title={t('profile.about')} />
      <View style={{ height: 210, borderRadius: 28, overflow: 'hidden', marginTop: 4 }}>
        <Image source={PHOTOS.pasture_seraidi} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
        <LinearGradient colors={['rgba(4,47,36,0.15)', 'rgba(4,47,36,0.88)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: 18 }}>
          <Row gap={12}>
            <LogoMark size={54} />
            <View style={{ flex: 1 }}>
              <T v="h1" color="#fff">Vet<T v="h1" color="#6EE7B7">Pulse</T></T>
              <T v="small" color="rgba(255,255,255,0.88)">{t('about.startup')} 🇩🇿</T>
            </View>
          </Row>
        </View>
      </View>

      <FadeIn delay={60} style={{ marginTop: 16 }}>
        <Block icon="information-circle" color={p.primary} title={t('about.descTitle')} text={t('about.desc')} />
      </FadeIn>
      <FadeIn delay={120}>
        <Block icon="locate" color="#2563EB" title={t('about.missionTitle')} text={t('about.mission')} />
        <Block icon="sparkles" color="#7C3AED" title={t('about.visionTitle')} text={t('about.vision')} />
      </FadeIn>
      <FadeIn delay={180}>
        <Block icon="warning" color="#DC2626" title={t('about.problemTitle')} text={t('about.problem')} bullets={[t('about.problem1'), t('about.problem2'), t('about.problem3'), t('about.problem4')]} />
        <Block icon="checkmark-circle" color="#059669" title={t('about.solutionTitle')} text={t('about.solution')} bullets={[t('about.solution1'), t('about.solution2'), t('about.solution3'), t('about.solution4')]} />
      </FadeIn>

      <SectionTitle title={t('about.founders')} />
      <Card pad={0}>
        {BRAND.founders.map((n, i) => (
          <Row key={n} gap={12} style={{ padding: 14, borderBottomWidth: i < BRAND.founders.length - 1 ? 1 : 0, borderColor: p.border }}>
            <Avatar name={n} size={46} color={i ? '#0EA5E9' : p.primary} />
            <View style={{ flex: 1 }}>
              <T v="title">{n}</T>
              <T v="caption">{t('about.founderRole')}</T>
            </View>
          </Row>
        ))}
      </Card>

      <SectionTitle title={t('about.supervisors')} />
      <Card pad={0}>
        {BRAND.supervisors.map((n, i) => (
          <Row key={n} gap={12} style={{ padding: 14, borderBottomWidth: i < BRAND.supervisors.length - 1 ? 1 : 0, borderColor: p.border }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="school-outline" size={22} color={p.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="title">{n}</T>
              <T v="caption">{t('about.supervisorRole')}</T>
            </View>
          </Row>
        ))}
      </Card>

      <View style={{ alignItems: 'center', marginTop: 30, gap: 4 }}>
        <T v="bodyStrong" center>{t('brand.footer')}</T>
        <T v="caption">© {new Date().getFullYear()} {BRAND.founders.join(' & ')}</T>
      </View>
    </Screen>
  );
}
