import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FadeIn, Row, Screen, T } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { Ionicons } from '@/components/icons';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { PHOTOS } from '@/data/photos';
import { BRAND } from '@/data/team';

const NIGHT = '#042F24';
const MINT = '#6EE7B7';
const SAND = '#F59E0B';

/** Small upper-case label above a section title. */
function Eyebrow({ text, color }: { text: string; color?: string }) {
  const p = useTheme();
  return <T v="caption" upper color={color ?? p.primary} style={{ letterSpacing: 1.6, fontSize: 11.5, marginBottom: 6 }}>{text}</T>;
}

function Section({ eyebrow, title, children, delay = 0 }: { eyebrow: string; title: string; children: React.ReactNode; delay?: number }) {
  return (
    <FadeIn delay={delay} style={{ marginTop: 38, paddingHorizontal: 18 }}>
      <Eyebrow text={eyebrow} />
      <T v="h1" style={{ marginBottom: 16 }}>{title}</T>
      {children}
    </FadeIn>
  );
}

const initials = (n: string) => n.replace(/^(Pr|Dr)\.\s*/, '').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

export default function About() {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const top = useSafeAreaInsets().top;
  const { width } = useWindowDimensions();
  const wide = Math.min(width, 560) - 36;

  const stats = [
    { v: '38 M', l: t('ab.stat1') },
    { v: '24/24', l: t('ab.stat2') },
    { v: '3', l: t('ab.stat3') },
  ];
  const problems: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }[] = [
    { icon: 'eye-off-outline', text: t('ab.pb1') },
    { icon: 'navigate-outline', text: t('ab.pb2') },
    { icon: 'flame-outline', text: t('ab.pb3') },
    { icon: 'document-outline', text: t('ab.pb4') },
  ];
  const steps: { icon: React.ComponentProps<typeof Ionicons>['name']; color: string; title: string; text: string }[] = [
    { icon: 'pulse', color: '#EF4444', title: t('ab.s1'), text: t('ab.s1t') },
    { icon: 'analytics', color: '#2563EB', title: t('ab.s2'), text: t('ab.s2t') },
    { icon: 'notifications', color: SAND, title: t('ab.s3'), text: t('ab.s3t') },
    { icon: 'medkit', color: p.primary, title: t('ab.s4'), text: t('ab.s4t') },
  ];
  const sides = [
    { photo: PHOTOS.sheep_flock, tag: t('ab.forBreeder'), title: t('ab.breederTitle'), items: [t('ab.b1'), t('ab.b2'), t('ab.b3')] },
    { photo: PHOTOS.vet_field, tag: t('ab.forVet'), title: t('ab.vetTitle'), items: [t('ab.v1'), t('ab.v2'), t('ab.v3')] },
  ];
  const gallery = [
    { photo: PHOTOS.station_montage, title: t('ab.g1') },
    { photo: PHOTOS.station_ecran, title: t('ab.g2') },
    { photo: PHOTOS.station_ecg, title: t('ab.g3') },
  ];
  const values: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string }[] = [
    { icon: 'flag-outline', title: t('ab.val1') },
    { icon: 'construct-outline', title: t('ab.val2') },
    { icon: 'chatbubbles-outline', title: t('ab.val3') },
    { icon: 'battery-charging-outline', title: t('ab.val4') },
  ];

  return (
    <Screen pad={false} edges={[]} contentStyle={{ paddingBottom: 60 }}>
      {/* ---------- hero ---------- */}
      <View style={{ height: 470 + top }}>
        <Image source={PHOTOS.herd_sunset} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
        <LinearGradient colors={['rgba(4,47,36,0.55)', 'rgba(4,47,36,0.15)', 'rgba(4,47,36,0.96)']} locations={[0, 0.35, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <Row style={{ paddingTop: top + 10, paddingHorizontal: 16, justifyContent: 'space-between' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} accessibilityRole="button" accessibilityLabel={t('common.back')}
            style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </Pressable>
          <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.16)' }}>
            <T v="caption" color="#fff">{t('profile.about')}</T>
          </View>
        </Row>
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 64 }}>
          <Logo width={150} light />
          <T v="caption" upper color={MINT} style={{ letterSpacing: 1.8, marginTop: 18 }}>{t('ab.eyebrow')}</T>
          <T v="display" color="#fff" style={{ fontSize: 38, lineHeight: 44, marginTop: 6 }}>{t('ab.hero1')}</T>
          <T v="display" color={MINT} style={{ fontSize: 38, lineHeight: 44 }}>{t('ab.hero2')}</T>
          <T v="body" color="rgba(255,255,255,0.86)" style={{ marginTop: 12, maxWidth: 480 }}>{t('ab.heroSub')}</T>
        </View>
      </View>

      {/* ---------- figures ---------- */}
      <FadeIn delay={80} style={{ marginTop: -40, paddingHorizontal: 18 }}>
        <View style={{ flexDirection: 'row', backgroundColor: p.surface, borderRadius: 24, paddingVertical: 18, borderWidth: 1, borderColor: p.border, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 6 }}>
          {stats.map((s, i) => (
            <View key={s.v} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6, borderLeftWidth: i ? 1 : 0, borderColor: p.border }}>
              <T v="metric" color={p.primary} style={{ fontSize: 26 }}>{s.v}</T>
              <T v="caption" center style={{ marginTop: 2 }}>{s.l}</T>
            </View>
          ))}
        </View>
      </FadeIn>

      {/* ---------- problem ---------- */}
      <Section eyebrow={t('ab.pbEyebrow')} title={t('ab.pbTitle')} delay={120}>
        <View style={{ borderRadius: 26, overflow: 'hidden', backgroundColor: NIGHT }}>
          <View style={{ padding: 22 }}>
            <Ionicons name="time-outline" size={28} color={SAND} />
            <T v="h2" color="#fff" style={{ marginTop: 12, lineHeight: 30 }}>{t('ab.quote1')} <T v="h2" color={SAND}>{t('ab.quote2')}</T></T>
          </View>
          {problems.map((x) => (
            <Row key={x.text} gap={14} style={{ paddingHorizontal: 22, paddingVertical: 14, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={x.icon} size={19} color={MINT} />
              </View>
              <T v="small" color="rgba(255,255,255,0.88)" style={{ flex: 1 }}>{x.text}</T>
            </Row>
          ))}
        </View>
      </Section>

      {/* ---------- answer ---------- */}
      <Section eyebrow={t('ab.solEyebrow')} title={t('ab.solTitle')}>
        {steps.map((s, i) => (
          <Row key={s.title} gap={14} center={false}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 46, height: 46, borderRadius: 16, backgroundColor: s.color + (p.dark ? '30' : '18'), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={s.icon} size={22} color={s.color} />
              </View>
              {i < steps.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: p.border, marginVertical: 4 }} />}
            </View>
            <View style={{ flex: 1, paddingBottom: 18 }}>
              <T v="caption" color={s.color}>{`0${i + 1}`}</T>
              <T v="h3">{s.title}</T>
              <T v="small" color={p.textMuted} style={{ marginTop: 4 }}>{s.text}</T>
            </View>
          </Row>
        ))}
      </Section>

      {/* ---------- breeder and vet ---------- */}
      <Section eyebrow={t('ab.forEyebrow')} title={t('ab.forTitle')}>
        <View style={{ gap: 14 }}>
          {sides.map((s) => (
            <View key={s.tag} style={{ borderRadius: 26, overflow: 'hidden', backgroundColor: p.surface, borderWidth: 1, borderColor: p.border }}>
              <View style={{ height: 170 }}>
                <Image source={s.photo} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                <LinearGradient colors={['transparent', 'rgba(4,47,36,0.85)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110 }} />
                <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14 }}>
                  <T v="caption" upper color={MINT} style={{ letterSpacing: 1.4 }}>{s.tag}</T>
                  <T v="h2" color="#fff">{s.title}</T>
                </View>
              </View>
              <View style={{ padding: 16, gap: 10 }}>
                {s.items.map((it) => (
                  <Row key={it} gap={10}>
                    <Ionicons name="checkmark-circle" size={20} color={p.primary} />
                    <T v="small" style={{ flex: 1 }}>{it}</T>
                  </Row>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Section>

      {/* ---------- station ---------- */}
      <FadeIn style={{ marginTop: 38 }}>
        <View style={{ paddingHorizontal: 18 }}>
          <Eyebrow text={t('ab.stEyebrow')} />
          <T v="h1">{t('ab.stTitle')}</T>
          <T v="small" color={p.textMuted} style={{ marginTop: 6, marginBottom: 16 }}>{t('ab.stSub')}</T>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }} snapToInterval={wide * 0.78 + 12} decelerationRate="fast">
          {gallery.map((g) => (
            <View key={g.title} style={{ width: wide * 0.78, height: wide * 0.78 * 1.05, borderRadius: 24, overflow: 'hidden' }}>
              <Image source={g.photo} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} />
              <T v="title" color="#fff" style={{ position: 'absolute', left: 16, right: 16, bottom: 14 }}>{g.title}</T>
            </View>
          ))}
        </ScrollView>
      </FadeIn>

      {/* ---------- mission, vision, values ---------- */}
      <Section eyebrow={t('ab.whyEyebrow')} title={t('ab.whyTitle')}>
        <Row gap={12} center={false}>
          {[{ k: 'mission', icon: 'locate' as const, c: '#2563EB' }, { k: 'vision', icon: 'telescope' as const, c: '#7C3AED' }].map((x) => (
            <View key={x.k} style={{ flex: 1, padding: 16, borderRadius: 22, backgroundColor: x.c + (p.dark ? '22' : '10') }}>
              <Ionicons name={x.icon} size={22} color={x.c} />
              <T v="h3" style={{ marginTop: 10 }}>{t(`ab.${x.k}`)}</T>
              <T v="small" color={p.textMuted} style={{ marginTop: 4 }}>{t(`ab.${x.k}T`)}</T>
            </View>
          ))}
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
          {values.map((v) => (
            <Row key={v.title} gap={8} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border }}>
              <Ionicons name={v.icon} size={16} color={p.primary} />
              <T v="small">{v.title}</T>
            </Row>
          ))}
        </View>
      </Section>

      {/* ---------- team ---------- */}
      <Section eyebrow={t('ab.teamEyebrow')} title={t('ab.teamTitle')}>
        <Row gap={12} center={false}>
          {BRAND.founders.map((n, i) => (
            <View key={n} style={{ flex: 1, alignItems: 'center', padding: 18, borderRadius: 24, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border }}>
              <LinearGradient colors={i ? ['#0EA5E9', '#2563EB'] : ['#10B981', '#047857']} style={{ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' }}>
                <T v="h2" color="#fff">{initials(n)}</T>
              </LinearGradient>
              <T v="title" center style={{ marginTop: 12 }}>{n}</T>
              <T v="caption" center style={{ marginTop: 2 }}>{t(i ? 'ab.cofounderF' : 'ab.cofounderM')}</T>
            </View>
          ))}
        </Row>
        <View style={{ marginTop: 12, borderRadius: 24, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border }}>
          {BRAND.supervisors.map((n, i) => (
            <Row key={n} gap={12} style={{ padding: 14, borderTopWidth: i ? 1 : 0, borderColor: p.border }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <T v="bodyStrong" color={p.primary}>{initials(n)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="title">{n}</T>
                <T v="caption">{t('about.supervisorRole')}</T>
              </View>
            </Row>
          ))}
          <Row gap={12} style={{ padding: 14, borderTopWidth: 1, borderColor: p.border }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: SAND + '22', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="school" size={20} color={SAND} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="title">{t('ab.incubator')}</T>
              <T v="caption">{t('ab.incubatorSub')}</T>
            </View>
          </Row>
        </View>
      </Section>

      {/* ---------- closing ---------- */}
      <FadeIn style={{ marginTop: 38, paddingHorizontal: 18 }}>
        <LinearGradient colors={['#064E3B', '#047857', '#10B981']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 28, padding: 24, alignItems: 'center' }}>
          <Ionicons name="heart" size={30} color="#fff" />
          <T v="h1" color="#fff" center style={{ marginTop: 10 }}>{t('ab.end')}</T>
          <T v="small" color="rgba(255,255,255,0.85)" center style={{ marginTop: 8 }}>{t('ab.endSub')}</T>
        </LinearGradient>
        <T v="caption" center style={{ marginTop: 18 }}>{t('ab.disclaimer')}</T>
        <T v="caption" center style={{ marginTop: 10 }}>VetPulse 1.0 · © {new Date().getFullYear()} {BRAND.founders.join(' & ')}</T>
      </FadeIn>
    </Screen>
  );
}
