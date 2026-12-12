import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Big, LivingPhoto, NIGHT, Reveal, Rise, LIGHT, useReduceMotion } from '@/components/Cinema';
import { Logo } from '@/components/Logo';
import { T } from '@/components/ui';
import { PHOTOS } from '@/data/photos';
import { useI18n } from '@/i18n';

const native = Platform.OS !== 'web';
const SHOWN_MS = 4000;

/** VetPulse slogan, in Algerian Darija: « Together, we save Algeria ». */
const SLOGAN = ['مع بعضانا', 'نسوڤيو', 'دزاير'];

/** Launch screen shown over the app. A tap skips it. */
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

  const size = Math.round(Math.min(width * 0.235, height * 0.125, 120));
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, backgroundColor: NIGHT, opacity: out, overflow: 'hidden' }}>
      <LivingPhoto source={PHOTOS.sheep_flock} wide={PHOTOS.herd_sunset} from={0.36} onReady={start} />
      <Pressable accessibilityLabel="VetPulse" onPress={leave} style={{ flex: 1, justifyContent: 'space-between', paddingTop: insets.top + 22, paddingBottom: insets.bottom + 24, paddingHorizontal: 22, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
        <Reveal play={play} kind="drop" delay={150} style={{ alignItems: 'center' }}><Logo width={Math.min(170, width * 0.42)} white /></Reveal>
        <View>
          {/* the slogan is Arabic in every language: it always reads from the right */}
          <View style={{ direction: 'rtl' } as object}>
            {SLOGAN.map((w, i) => (
              <Rise key={w} play={play} delay={250 + i * 150} from={i % 2 ? -1 : 1} end={i === 1}>
                <Big ar size={size} color={i === 1 ? LIGHT : '#fff'}>{w}</Big>
              </Rise>
            ))}
          </View>
          <Reveal play={play} delay={950} style={{ marginTop: 14 }}>
            <T v="bodyStrong" color="#fff">{lang === 'ar' ? t('splash.tagline') : t('slogan.meaning')}</T>
            <T v="caption" color="rgba(255,255,255,0.7)" style={{ marginTop: 4 }}>{t('splash.startup')} · Abderrahim Salem · Benaboud Roqia</T>
          </Reveal>
        </View>
      </Pressable>
    </Animated.View>
  );
}
