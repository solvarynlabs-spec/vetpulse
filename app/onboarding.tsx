import React, { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typed } from '@/components/Bubble';
import { AlgeriaMap } from '@/components/AlgeriaMap';
import { Big, Headline, INK, LivingPhoto, NIGHT, LIGHT, EMERALD, Reveal, Rise } from '@/components/Cinema';
import { Ionicons } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { Button, T, haptic, type IonName } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { WILAYAS } from '@/data/wilayas';
import { LANGS, useI18n } from '@/i18n';
import { useApp } from '@/store';
import { FreshTheme } from '@/theme';

const FILM = require('../assets/video/discover_poster.jpg');

export default function Onboarding() {
  return <FreshTheme><Landing /></FreshTheme>;
}

/** Welcome page: photo and big title, then the station, the map, the figures and the way in. */
function Landing() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, lang } = useI18n();
  const setSettings = useApp((s) => s.setSettings);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [menu, setMenu] = useState(false);
  const [ready, setReady] = useState(false);
  // a block plays its entrance once, when it comes up on the screen
  const [reach, setReach] = useState(0);
  const [tops, setTops] = useState<Record<string, number>>({});
  const seen = (k: string, base = height) => tops[k] !== undefined && reach > base + tops[k] + 90;
  const top = (k: string) => (e: { nativeEvent: { layout: { y: number } } }) => { const y = e.nativeEvent.layout.y; setTops((o) => (o[k] === y ? o : { ...o, [k]: y })); };

  const ar = lang === 'ar';
  const inner = Math.min(width, 620);
  const size = Math.round(Math.min(inner * 0.158, height * 0.11, 92));
  const go = (to: '/(auth)/login' | '/(auth)/register') => { useApp.setState({ onboarded: true }); haptic.success(); router.replace(to); };
  const block = { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 22 } as const;

  const stats: { n: string; text: string; end?: boolean }[] = [
    { n: String(WILAYAS.length), text: t('land.s1') }, { n: `0 ${t('unit.da')}`, text: t('land.s2'), end: true }, { n: '3', text: t('land.s3') },
  ];
  const items: { icon: IonName; title: string; act: () => void }[] = [
    { icon: 'person', title: t('auth.createAccount'), act: () => go('/(auth)/register') },
    { icon: 'log-in', title: t('auth.login'), act: () => go('/(auth)/login') },
    { icon: 'play', title: t('land.discover'), act: () => router.push('/discover') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT, overflow: 'hidden' }}>
      <StatusBar style="light" />
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} scrollEventThrottle={32}
        onScroll={(e) => { const y = e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height; if (y > reach + 24) setReach(y); }}>
        {/* 1 — photo and title */}
        <View style={{ height, overflow: 'hidden' }}>
          <LivingPhoto source={PHOTOS.sheep_flock} wide={PHOTOS.herd_sunset} from={0.36} onReady={() => setReady(true)} />
          <View style={[block, { flex: 1, justifyContent: 'flex-end', paddingBottom: insets.bottom + 24 }]}>
            <Headline size={size} play={ready} lines={[{ text: t('land.1') }, { text: t('land.2'), hot: true, end: true }, { text: t('land.3') }]} />
            <View style={{ marginTop: 10, marginBottom: 16 }}>{ready && <Typed text={t('land.typed')} color="rgba(255,255,255,0.9)" />}</View>
            <Reveal play={ready} delay={550}>
              <Button title={t('auth.createAccount')} onPress={() => go('/(auth)/register')} />
              <Pressable accessibilityRole="button" onPress={() => router.push('/discover')} style={{ height: 52, marginTop: 10, borderRadius: 30, flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }}>
                <Ionicons name="play" size={18} color="#fff" /><T v="bodyStrong" color="#fff">{t('land.discover')}</T>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => go('/(auth)/login')} style={{ height: 44, justifyContent: 'center', marginTop: 4 }}>
                <T v="small" center color="rgba(255,255,255,0.7)">{t('welcome.have')} <T v="small" color={LIGHT}>{t('auth.login')}</T></T>
              </Pressable>
            </Reveal>
          </View>
        </View>

        {/* 2 — the film, the station, the map, the figures */}
        <LinearGradient colors={['#FFFFFF', '#E3F7EE', '#B9EDD5']} style={{ paddingTop: 48, paddingBottom: 72, overflow: 'hidden' }}>
          <View style={[block, { marginBottom: 64 }]} onLayout={top('film')}>
            <Headline size={size} color={INK} hotColor={EMERALD} play={seen('film')} lines={[{ text: t('land.film1') }, { text: t('land.film2'), hot: true, end: true }]} />
            <Reveal play={seen('film')} delay={200} style={{ marginTop: 14 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('land.discover')} onPress={() => router.push('/discover')} style={{ width: '100%', height: Math.min(inner * 0.95, 460), borderRadius: 32, overflow: 'hidden', backgroundColor: NIGHT }}>
                <Image source={FILM} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: 'rgba(5,59,44,0.28)' }}>
                  <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingLeft: 5 }}><Ionicons name="play" size={38} color={EMERALD} /></View>
                  <View style={{ backgroundColor: EMERALD, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 7 }}><T v="bodyStrong" color="#fff">{t('land.discover')}</T></View>
                </View>
              </Pressable>
            </Reveal>
          </View>
          <View style={block} onLayout={top('tag')}>
            <Rise play={seen('tag')} from={-1}><Big size={size} color={EMERALD} ar={ar}>{t('land.tag')}</Big></Rise>
            <Reveal play={seen('tag')} delay={200}><T v="h2" color="#17352A">{t('land.tag1')}{'\n'}{t('land.tag2')}</T></Reveal>
            <Reveal play={seen('tag')} delay={350} style={{ marginTop: 22 }}>
              <Image source={PHOTOS.station_montage} accessibilityLabel={t('land.tag')} style={{ width: '100%', height: Math.min(inner * 0.72, 400), borderRadius: 32 }} resizeMode="cover" />
            </Reveal>
          </View>

          <View style={[block, { marginTop: 64 }]} onLayout={top('map')}>
            <Headline size={size} color={INK} hotColor={EMERALD} play={seen('map')} lines={[{ text: t('land.map') }, { text: t('land.mapHot'), hot: true, end: true }]} />
            <Reveal play={seen('map')} delay={300}><T v="body" color="#17352A" style={{ marginTop: 8, marginBottom: 14 }}>{t('land.mapText')}</T></Reveal>
            <View style={{ alignItems: 'center' }}><AlgeriaMap width={Math.min(inner - 30, 460)} play={seen('map')} /></View>
          </View>

          <View style={[block, { marginTop: 44, gap: 18 }]} onLayout={top('stats')}>
            {stats.map((s, i) => (
              <Rise key={i} play={seen('stats')} from={i % 2 ? 1 : -1} delay={i * 140} end={s.end}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Big size={Math.round(size * 1.12)} color={EMERALD} ar={ar && i === 1}>{s.n}</Big>
                  <T v="bodyStrong" color="#17352A">{s.text}</T>
                </View>
              </Rise>
            ))}
          </View>
        </LinearGradient>

        {/* 3 — the way in */}
        <View style={[block, { paddingTop: 64, paddingBottom: insets.bottom + 32 }]} onLayout={top('end')}>
          <Headline size={size} play={seen('end', 0)} lines={[{ text: t('land.end1') }, { text: 'VetPulse', hot: true, end: true }]} />
          <T v="body" color="rgba(255,255,255,0.72)" style={{ marginTop: 8, marginBottom: 24 }}>{t('land.endText')}</T>
          <Button title={t('auth.createAccount')} onPress={() => go('/(auth)/register')} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {items.slice(1).map((m) => (
              <Pressable key={m.icon} accessibilityRole="button" onPress={m.act} style={{ flex: 1, height: 56, borderRadius: 30, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                <Ionicons name={m.icon} size={18} color="#fff" /><T v="small" color="#fff">{m.title}</T>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 40, gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T v="caption" color="rgba(255,255,255,0.7)">{t('splash.startup')} · 2026</T>
              <T v="caption" color="rgba(255,255,255,0.5)">Abderrahim Salem · Benaboud Roqia</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('land.top')} onPress={() => scroll.current?.scrollTo({ y: 0, animated: true })} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-up" size={22} color={INK} />
            </Pressable>
          </View>
        </View>

        {/* bar, at the top of the page */}
        <Reveal kind="drop" play={ready} style={{ position: 'absolute', top: insets.top + 14, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Logo width={112} white />
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            {LANGS.map((l) => (
              <Pressable key={l.code} onPress={() => setSettings({ lang: l.code })} accessibilityRole="button" accessibilityState={{ selected: lang === l.code }}
                style={{ minWidth: 36, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 99, alignItems: 'center', backgroundColor: lang === l.code ? '#fff' : 'rgba(5,59,44,0.6)' }}>
                <T v="caption" color={lang === l.code ? EMERALD : '#fff'}>{l.code.toUpperCase()}</T>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel={t('land.menu')} hitSlop={8} onPress={() => setMenu(true)} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', gap: 5 }}>
              {[0, 1, 2].map((i) => <View key={i} style={{ width: 24, height: 2.5, borderRadius: 2, backgroundColor: '#fff' }} />)}
            </Pressable>
          </View>
        </Reveal>
      </ScrollView>

      {menu && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: EMERALD, alignItems: 'center', justifyContent: 'center', gap: 26 }}>
          {items.map((m, i) => (
            <Reveal key={m.icon} delay={i * 90}>
              <Pressable accessibilityRole="button" onPress={() => { setMenu(false); m.act(); }}><Big size={46} ar={ar}>{m.title}</Big></Pressable>
            </Reveal>
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setMenu(false)} style={{ position: 'absolute', top: insets.top + 18, right: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={30} color="#fff" />
          </Pressable>
        </View>
      )}
    </View>
  );
}
