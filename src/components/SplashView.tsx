import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LogoMark } from '@/components/Logo';
import { T } from '@/components/ui';
import { Slogan } from '@/components/Slogan';
import { useI18n } from '@/i18n';

const native = Platform.OS !== 'web';

/** Animated launch screen shown over the navigator at start-up. */
export function SplashView({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const scale = useRef(new Animated.Value(0.6)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const dash = useRef(new Animated.Value(320)).current;
  const [offset, setOffset] = useState(320);
  useEffect(() => { const id = dash.addListener(({ value }) => setOffset(value)); return () => dash.removeListener(id); }, [dash]);
  const text = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 60, useNativeDriver: native }),
        Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: native }),
      ]),
      Animated.parallel([
        Animated.timing(dash, { toValue: 0, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.timing(text, { toValue: 1, duration: 600, delay: 200, useNativeDriver: native }),
      ]),
    ]).start();

    const id = setTimeout(onDone, 4300); // leaves time to read the slogan
    return () => clearTimeout(id);
  }, [onDone, scale, fade, dash, text]);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ opacity: fade, transform: [{ scale }] }}>
        <LogoMark size={92} />
      </Animated.View>
      <Svg width={260} height={60} style={{ marginTop: 22 }}>
        <Path d="M0 30 H80 L92 14 L104 48 L118 4 L130 30 H260" stroke="#10B981" strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="320" strokeDashoffset={offset} />
      </Svg>
      <Animated.View style={{ opacity: text, alignItems: 'center', marginTop: 10 }}>
        <T v="display" color="#fff">Vet<T v="display" color="#10B981">Pulse</T></T>
        <T v="small" color="rgba(255,255,255,0.65)" style={{ marginTop: 6 }}>{t('splash.tagline')}</T>
      </Animated.View>
      <Slogan variant="hero" delay={1450} style={{ marginTop: 34 }} />
      <View style={{ position: 'absolute', bottom: 44, alignItems: 'center' }}>
        <T v="caption" color="rgba(255,255,255,0.55)" center>Startup algérienne 🇩🇿</T>
        <T v="caption" color="rgba(255,255,255,0.4)" center style={{ marginTop: 2 }}>Abderrahim Salem · Benaboud Roqia</T>
      </View>
    </View>
  );
}
