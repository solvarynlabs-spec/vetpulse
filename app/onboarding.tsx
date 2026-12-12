import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LivingPhoto, NIGHT, PillButton, Reveal, Serif } from '@/components/Cinema';
import { Ionicons } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { T, haptic, type IonName } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { LANGS, useI18n } from '@/i18n';
import { useApp } from '@/store';

// The same scene as the opening screen, then the station, then the vet: the photos melt into each other.
const SLIDES: { img: number; wide?: number; from: number; tall?: number; position?: React.ComponentProps<typeof LivingPhoto>['position']; chips: { icon: IonName; text: string; color: string }[] }[] = [
  { img: PHOTOS.cow_jersey, wide: PHOTOS.herd_sunset, from: 0.34, chips: [{ icon: 'heart', text: '\u200E72 bpm', color: '#FB7185' }, { icon: 'thermometer', text: '\u200E38.6 °C', color: '#FDBA74' }] },
  { img: PHOTOS.station_montage, from: 0.3, tall: 0.66, chips: [{ icon: 'wifi', text: 'Wi-Fi', color: '#7DD3FC' }, { icon: 'pulse', text: 'ECG', color: '#6EE7B7' }, { icon: 'navigate', text: 'GPS', color: '#FDE68A' }] },
  { img: PHOTOS.vet_team, from: 0.32, tall: 0.64, position: { left: '76%', top: '50%' }, chips: [{ icon: 'sparkles', text: '@onb.chip.ai', color: '#C4B5FD' }, { icon: 'medkit', text: '@onb.chip.vet', color: '#6EE7B7' }] },
];

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t, lang } = useI18n();
  const setSettings = useApp((s) => s.setSettings);
  const [i, setI] = useState(0);
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [x] = useState(() => new Animated.Value(0));
  const [pageH, setPageH] = useState(0); // measured: on the web a paged list does not stretch its pages
  const last = i === SLIDES.length - 1;

  const leave = (to: '/(auth)/login' | '/(auth)/role' | '/(auth)/register') => { useApp.setState({ onboarded: true }); haptic.success(); router.replace(to); };
  const goTo = (n: number) => { pager.current?.scrollTo({ x: n * width, animated: true }); setI(n); };
  // after a rotation or a window resize, the current page stays the current page
  useEffect(() => { pager.current?.scrollTo({ x: i * width, animated: false }); }, [width]); // eslint-disable-line react-hooks/exhaustive-deps

  const size = Math.round(Math.min(width * 0.112, height * 0.056, 58));
  const tr = (s: string) => (s.startsWith('@') ? t(s.slice(1)) : s);
  const on = (n: number) => x.interpolate({ inputRange: [(n - 1) * width, n * width, (n + 1) * width], outputRange: [0, 1, 0], extrapolate: 'clamp' });

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT }}>
      <StatusBar style="light" />
      {SLIDES.map((s, n) => (
        <Animated.View key={n} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: on(n) }}>
          <LivingPhoto source={s.img} wide={s.wide} from={s.from} tall={s.tall} position={s.position} dust={n === 0} />
        </Animated.View>
      ))}

      <View style={{ flex: 1, direction: 'ltr' } as object} onLayout={(e) => setPageH(e.nativeEvent.layout.height)}>
        <Animated.ScrollView ref={pager as never} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={16} style={{ flex: 1 }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false, listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => setI(Math.max(0, Math.min(SLIDES.length - 1, Math.round(e.nativeEvent.contentOffset.x / width)))) })}>
          {SLIDES.map((s, n) => (
            <View key={n} style={{ width, height: pageH || undefined, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 26, paddingBottom: 24 }}>
              <Animated.View style={{ width: '100%', maxWidth: 620, alignItems: 'center', opacity: on(n), transform: [{ translateX: x.interpolate({ inputRange: [(n - 1) * width, n * width, (n + 1) * width], outputRange: [60, 0, -60], extrapolate: 'clamp' }) }] }}>
                <Reveal kind="pop" delay={n ? 0 : 250} style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                  {s.chips.map((c) => (
                    <View key={c.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: 'rgba(5,20,16,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(10px)' } as object) : null) }}>
                      <Ionicons name={c.icon} size={14} color={c.color} />
                      <T v="caption" color="#fff">{tr(c.text)}</T>
                    </View>
                  ))}
                </Reveal>
                <Reveal delay={n ? 0 : 400}>
                  <Serif size={size} center>{t(`welcome.${n + 1}.a`)}</Serif>
                  <Serif size={size} center glow>{t(`welcome.${n + 1}.b`)}</Serif>
                </Reveal>
                <Reveal delay={n ? 0 : 560} style={{ marginTop: 12 }}><T v="body" center color="rgba(255,255,255,0.66)" style={{ maxWidth: 440 }}>{t(`welcome.${n + 1}.text`)}</T></Reveal>
              </Animated.View>
            </View>
          ))}
        </Animated.ScrollView>
      </View>

      <Reveal delay={700} style={{ paddingHorizontal: 26, paddingBottom: insets.bottom + 18, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 7, marginBottom: 18, direction: 'ltr' } as object}>
          {SLIDES.map((_, n) => (
            <Pressable key={n} hitSlop={10} onPress={() => goTo(n)} accessibilityLabel={`${n + 1} / ${SLIDES.length}`}>
              <View style={{ height: 5, borderRadius: 3, width: n === i ? 26 : 5, backgroundColor: n === i ? '#fff' : 'rgba(255,255,255,0.35)' }} />
            </Pressable>
          ))}
        </View>
        <PillButton title={t(last ? 'onb.start' : 'onb.next')} icon="arrow-forward" onPress={() => (last ? leave('/(auth)/register') : goTo(i + 1))} />
        <Pressable accessibilityRole="button" onPress={() => leave('/(auth)/login')} style={{ height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
          <T v="small" center color="rgba(255,255,255,0.5)">{t('welcome.have')} <T v="small" color="rgba(255,255,255,0.92)">{t('auth.login')}</T></T>
        </Pressable>
      </Reveal>

      <Reveal kind="drop" delay={250} style={{ position: 'absolute', top: insets.top + 14, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo width={118} white />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {LANGS.map((l) => (
            <Pressable key={l.code} onPress={() => setSettings({ lang: l.code })} accessibilityRole="button" accessibilityState={{ selected: lang === l.code }}
              style={{ minWidth: 38, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 99, alignItems: 'center', backgroundColor: lang === l.code ? '#fff' : 'rgba(5,20,16,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }}>
              <T v="caption" color={lang === l.code ? '#0B1512' : '#fff'}>{l.code.toUpperCase()}</T>
            </Pressable>
          ))}
        </View>
      </Reveal>
    </View>
  );
}
