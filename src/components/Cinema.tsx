// Look of the opening, welcome and sign-in screens: living photo, huge condensed capitals sliding in, green and white, like the app.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Image, type ImageContentPosition } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useI18n } from '@/i18n';

export const NIGHT = '#053B2C';
export const EMERALD = '#059669';
export const LIGHT = '#34D399';
export const MINT = '#D1FAE5';
export const INK = '#06402F';
const native = Platform.OS !== 'web';
const EXPO = Easing.bezier(0.16, 1, 0.3, 1);

/** The phone's « reduce motion » setting: everything is then shown at once, without movement. */
export function useReduceMotion() {
  const [on, setOn] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { if (native) AccessibilityInfo.isReduceMotionEnabled().then(setOn).catch(() => {}); }, []);
  return on;
}

/** Entrance: rises (`up`), falls into place (`drop`) or bounces (`pop`). Waits for `play`. */
export function Reveal({ play = true, delay = 0, kind = 'up', style, children }: { play?: boolean; delay?: number; kind?: 'up' | 'drop' | 'pop'; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const still = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!play) return;
    if (still) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: kind === 'pop' ? 700 : 950, delay, easing: kind === 'pop' ? Easing.bezier(0.34, 1.56, 0.64, 1) : EXPO, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, still, delay, kind, v]);
  const from = kind === 'drop' ? { y: -18, s: 0.9 } : kind === 'pop' ? { y: 8, s: 0.78 } : { y: 28, s: 0.985 };
  return (
    <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from.y, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [from.s, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export type Line = { text: string; hot?: boolean; end?: boolean };
/** Huge condensed capitals; the lines slide in from opposite sides, `hot` ones in green. */
export function Headline({ lines, size = 64, play = true, delay = 0, color = '#fff', hotColor = LIGHT, style }: { lines: Line[]; size?: number; color?: string; hotColor?: string; play?: boolean; delay?: number; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  // the longest line always fits (average width of a letter: half the size)
  const fit = Math.round(Math.min(size, (Math.min(width, 620) - 48) / (0.485 * Math.max(...lines.map((l) => l.text.length)))));
  return <View style={[{ width: '100%' }, style]}>{lines.map((l, i) => <Slide key={i} {...l} color={l.hot ? hotColor : color} size={fit} play={play} delay={delay + i * 130} from={i % 2 ? 1 : -1} />)}</View>;
}

function Slide({ text, color, end, size, play, delay, from }: Line & { color: string; size: number; play: boolean; delay: number; from: number }) {
  const { lang } = useI18n();
  return <Rise play={play} delay={delay} from={from} end={end}><Big size={size} color={color} ar={lang === 'ar'}>{text}</Big></Rise>;
}

/** Slides in from one side of the screen (-1 left, 1 right). */
export function Rise({ play = true, delay = 0, from, end, children }: { play?: boolean; delay?: number; from: number; end?: boolean; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!play) return;
    if (still) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: 850, delay, easing: EXPO, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, still, delay, v]);
  return (
    <Animated.View style={{ flexDirection: 'row', justifyContent: end ? 'flex-end' : 'flex-start', opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1] }), transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [from * Math.min(width, 700), 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** One piece of text in the display face (Arabic: the heaviest Cairo). */
export function Big({ size, color = '#fff', ar, style, children }: { size: number; color?: string; ar?: boolean; style?: StyleProp<TextStyle>; children: React.ReactNode }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: ar ? 'Cairo_900Black' : 'BarlowCondensed_800ExtraBold', fontSize: ar ? size * 0.82 : size, lineHeight: Math.round(size * (ar ? 1.5 : 0.96)), marginVertical: ar ? -Math.round(size * 0.15) : 0, textTransform: ar ? 'none' : 'uppercase', color, writingDirection: ar ? 'rtl' : 'ltr' }, style]}>{children}</Text>
  );
}

/** Full-screen photo that breathes, sinking into the night at the bottom. */
export function LivingPhoto({ source, wide, position = 'center', night = NIGHT, from = 0.34, tall = 1, onReady, style }: {
  source: number; wide?: number; position?: ImageContentPosition; night?: string; from?: number; /** share of a portrait screen taken by the photo */ tall?: number; onReady?: () => void; style?: StyleProp<ViewStyle>;
}) {
  const { width, height } = useWindowDimensions();
  const still = useReduceMotion();
  const [zoom] = useState(() => new Animated.Value(0));
  const [show] = useState(() => new Animated.Value(0));
  const ready = useRef(onReady);
  useEffect(() => {
    const id = setTimeout(() => ready.current?.(), 2500); // never blocked by a picture that does not load
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.sequence([0, 1].map((k) => Animated.timing(zoom, { toValue: 1 - k, duration: 15000, easing: Easing.inOut(Easing.quad), useNativeDriver: native }))));
    loop.start();
    return () => loop.stop();
  }, [zoom, still]);
  const loaded = () => { Animated.timing(show, { toValue: 1, duration: still ? 0 : 900, easing: EXPO, useNativeDriver: native }).start(); ready.current?.(); };
  const share = width > height ? 1 : tall;
  const rgb = [1, 3, 5].map((i) => parseInt(night.slice(i, i + 2), 16)).join(',');
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', backgroundColor: night }, style]}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${share * 100}%`, overflow: 'hidden' }}>
        <Animated.View style={{ width: '100%', height: '100%', opacity: show, transform: [
          { scale: Animated.add(zoom.interpolate({ inputRange: [0, 1], outputRange: [1.03, 1.14] }), show.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0] })) },
          { translateX: zoom.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
          <Image source={wide && width > height ? wide : source} contentFit="cover" contentPosition={position} onLoad={loaded} style={{ width: '100%', height: '100%' }} />
        </Animated.View>
      </View>
      <LinearGradient colors={[`rgba(${rgb},0.55)`, `rgba(${rgb},0.05)`, `rgba(${rgb},0)`]} locations={[0, 0.2, 0.35]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <LinearGradient colors={[`rgba(${rgb},0)`, `rgba(${rgb},0.5)`, `rgba(${rgb},0.85)`, night]} locations={share < 1 ? [share * 0.5, share * 0.76, share * 0.91, share * 0.99] : [from, from + 0.2, from + 0.36, Math.min(1, from + 0.56)]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
    </View>
  );
}
