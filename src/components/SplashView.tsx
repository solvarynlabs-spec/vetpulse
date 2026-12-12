import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heartline, LivingPhoto, NIGHT, Reveal, useReduceMotion } from '@/components/Cinema';
import { Logo } from '@/components/Logo';
import { T } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { useI18n } from '@/i18n';

const native = Platform.OS !== 'web';
const SHOWN_MS = 4600;

/** VetPulse slogan, in Algerian Darija: « Together, we save Algeria ». */
const SLOGAN: [string, string] = ['مع بعضانا', 'نسوڤيو دزاير'];

/** Launch screen shown over the app: living photo, heartbeat, slogan. A tap skips it. */
export function SplashView({ onDone }: { onDone: () => void }) {
  const { t, lang } = useI18n();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReduceMotion();
  const [play, setPlay] = useState(false);
  const [out] = useState(() => new Animated.Value(1));
  const left = useRef(false);

  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    Animated.timing(out, { toValue: 0, duration: still ? 0 : 380, easing: Easing.out(Easing.quad), useNativeDriver: native }).start(onDone);
  }, [onDone, out, still]);
  const start = useCallback(() => setPlay(true), []);
  useEffect(() => {
    if (!play) return;
    const id = setTimeout(leave, SHOWN_MS);
    return () => clearTimeout(id);
  }, [play, leave]);

  const size = Math.round(Math.min(width * 0.125, height * 0.066, 62));
  const line = { fontSize: size, lineHeight: Math.round(size * 1.5), textAlign: 'center', writingDirection: 'rtl' } as const;
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, backgroundColor: NIGHT, opacity: out }}>
      <LivingPhoto source={PHOTOS.cow_jersey} wide={PHOTOS.herd_sunset} onReady={start} />
      <Pressable accessibilityLabel="VetPulse" onPress={leave} style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingTop: insets.top + Math.max(26, height * 0.05), paddingBottom: insets.bottom + 26, paddingHorizontal: 24 }}>
        <Reveal play={play} kind="drop" delay={350}><Logo width={Math.min(190, width * 0.44)} white /></Reveal>

        <View style={{ alignItems: 'center', width: '100%' }}>
          <Heartline play={play} delay={500} width={Math.min(width - 48, 380)} />
          <Reveal play={play} delay={900}>
            <Text style={[line, { fontFamily: 'Amiri_400Regular', color: '#fff', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 14, textShadowOffset: { width: 0, height: 1 } }]}>{SLOGAN[0]}</Text>
          </Reveal>
          <Reveal play={play} delay={1150} style={{ marginTop: -size * 0.22 }}>
            <Text style={[line, { fontFamily: 'Amiri_700Bold', color: '#FFF6DF', textShadowColor: 'rgba(255,205,130,0.8)', textShadowRadius: 26, textShadowOffset: { width: 0, height: 0 } }]}>{SLOGAN[1]}</Text>
          </Reveal>
          <Reveal play={play} kind="pop" delay={1550} style={{ flexDirection: 'row', direction: 'ltr', borderRadius: 3, overflow: 'hidden', marginTop: 8, marginBottom: 14 } as object}>
            {['#0A8F4E', '#F8FAFC', '#D21034'].map((c) => <View key={c} style={{ width: 30, height: 3, backgroundColor: c }} />)}
          </Reveal>
          <Reveal play={play} delay={1700}>
            {lang !== 'ar' && <T v="body" center color="rgba(255,255,255,0.85)">{t('slogan.meaning')}</T>}
            <T v="small" center color="rgba(255,255,255,0.6)" style={{ marginTop: 3 }}>{t('splash.tagline')}</T>
          </Reveal>
          <Reveal play={play} delay={1950} style={{ marginTop: Math.max(22, height * 0.04) }}>
            <T v="caption" center color="rgba(255,255,255,0.6)">{t('splash.startup')}</T>
            <T v="caption" center color="rgba(255,255,255,0.45)" style={{ marginTop: 2 }}>Abderrahim Salem · Benaboud Roqia</T>
          </Reveal>
        </View>
      </Pressable>
    </Animated.View>
  );
}
