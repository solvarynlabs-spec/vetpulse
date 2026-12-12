import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View, type ViewStyle } from 'react-native';
import { T } from '@/components/ui';
import { useI18n } from '@/i18n';

/** VetPulse slogan, in Algerian Darija: "Together, we save Algeria". */
export const SLOGAN_AR = 'مع بعضانا نسوڤيو دزاير';
export const SLOGAN_LATIN = 'M3a ba3dana nsoviw Dzair';

const native = Platform.OS !== 'web';
const GREEN = '#0A8F4E';
const RED = '#D21034';

/** Green · white · red ribbon (colours of the Algerian flag), drawn from the centre. */
function FlagRibbon({ progress, width = 132 }: { progress: Animated.Value; width?: number }) {
  const w = progress.interpolate({ inputRange: [0, 1], outputRange: [0, width / 3] });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 4, width }}>
      <Animated.View style={{ height: 4, width: w, backgroundColor: GREEN, borderTopLeftRadius: 2, borderBottomLeftRadius: 2 }} />
      <Animated.View style={{ height: 4, width: w, backgroundColor: '#F8FAFC' }} />
      <Animated.View style={{ height: 4, width: w, backgroundColor: RED, borderTopRightRadius: 2, borderBottomRightRadius: 2 }} />
    </View>
  );
}

/** Arabic line revealed right-to-left with a soft wipe, whatever the app's layout direction. */
function ArabicReveal({ progress, size, color }: { progress: Animated.Value; size: number; color: string }) {
  const [box, setBox] = useState<{ w: number; h: number }>();
  const width = box ? progress.interpolate({ inputRange: [0, 1], outputRange: [0, box.w] }) : 0;
  const text = (
    <T v="h1" color={color} style={{ fontFamily: 'Cairo_700Bold', fontSize: size, lineHeight: size * 1.55, writingDirection: 'rtl', textAlign: 'center' }} numberOfLines={1}>
      {SLOGAN_AR}
    </T>
  );
  return (
    <View>
      <View style={{ opacity: 0 }} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>{text}</View>
      {box && (
        <Animated.View style={{ position: 'absolute', right: 0, top: 0, height: box.h, width, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: 0, top: 0, width: box.w }}>{text}</View>
        </Animated.View>
      )}
    </View>
  );
}

/** Latin line typed letter by letter. */
function Typed({ start, color, size }: { start: boolean; color: string; size: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    const id = setInterval(() => setN((x) => { if (x >= SLOGAN_LATIN.length) { clearInterval(id); return x; } return x + 1; }), 45);
    return () => clearInterval(id);
  }, [start]);
  const typing = n < SLOGAN_LATIN.length;
  return (
    <T v="bodyStrong" color={color} style={{ fontSize: size, letterSpacing: 1.6, textAlign: 'center' }}>
      {SLOGAN_LATIN.slice(0, n)}
      <T v="bodyStrong" color={color} style={{ fontSize: size, opacity: typing && start ? 0.6 : 0 }}>▍</T>
    </T>
  );
}

/**
 * The slogan block.
 *  - "hero": large, for the launch screen (animated sequence).
 *  - "card": glass card for the onboarding screens.
 */
export function Slogan({ variant = 'hero', delay = 0, style }: { variant?: 'hero' | 'card'; delay?: number; style?: ViewStyle }) {
  const { t } = useI18n();
  const ribbon = useRef(new Animated.Value(0)).current;
  const wipe = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const [typing, setTyping] = useState(false);
  const hero = variant === 'hero';

  useEffect(() => {
    const seq = Animated.sequence([
      Animated.delay(delay),
      Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: native }),
      Animated.timing(ribbon, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(wipe, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]);
    seq.start(() => setTyping(true));
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(glow, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    const id = setTimeout(() => pulse.start(), delay + 1700);
    return () => { seq.stop(); pulse.stop(); clearTimeout(id); };
  }, [delay, fade, ribbon, wipe, glow]);

  const body = (
    <>
      <FlagRibbon progress={ribbon} width={hero ? 132 : 96} />
      <ArabicReveal progress={wipe} size={hero ? 24 : 20} color="#FFFFFF" />
      <Typed start={typing} color="#34D399" size={hero ? 13.5 : 12} />
      <T v="caption" color="rgba(255,255,255,0.55)" center style={{ marginTop: 4, fontStyle: 'italic', fontSize: hero ? 12 : 11 }}>
        « {t('slogan.meaning')} »
      </T>
    </>
  );

  if (hero) {
    return (
      <Animated.View style={[{ alignItems: 'center', gap: 8, opacity: fade }, style]}>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 6, width: 300, height: 64, borderRadius: 40, backgroundColor: '#10B981', opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.05, 0.16] }), transform: [{ scaleX: 1.2 }] }} />
        {body}
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[{
      opacity: fade, alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 22, borderRadius: 22,
      backgroundColor: 'rgba(15,23,42,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
      ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(12px)' } as object) : null),
    }, style]}>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: 22, borderWidth: 1, borderColor: '#34D399', opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55] }) } as object} />
      {body}
    </Animated.View>
  );
}
