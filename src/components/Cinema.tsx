// Cinematic look of the opening, welcome and subscription screens: a living photo, an elegant serif title, a heartbeat of light.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Image, type ImageContentPosition } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@/components/icons';
import { T, haptic, type IonName } from '@/components/ui';
import { useI18n } from '@/i18n';

export const NIGHT = '#030A08';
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

/** Serif title; `glow`: the words in golden light. Arabic has its own classical face (Amiri). */
export function Serif({ size = 46, glow, color = '#fff', center, style, children }: { size?: number; glow?: boolean; color?: string; center?: boolean; style?: StyleProp<TextStyle>; children: React.ReactNode }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  return (
    <Text style={[{
      fontFamily: ar ? (glow ? 'Amiri_700Bold' : 'Amiri_400Regular') : glow ? 'PlayfairDisplay_400Regular_Italic' : 'PlayfairDisplay_400Regular',
      fontSize: size, lineHeight: Math.round(size * (ar ? 1.5 : 1.14)), color: glow ? '#FFF6DF' : color, textAlign: center ? 'center' : undefined, writingDirection: ar ? 'rtl' : 'ltr',
      textShadowColor: glow ? 'rgba(255,205,130,0.75)' : 'rgba(0,0,0,0.45)', textShadowRadius: glow ? 22 : 12, textShadowOffset: { width: 0, height: 0 },
    }, style]}>{children}</Text>
  );
}

/** Specks of golden dust rising slowly in the light. */
function Dust({ width, height }: { width: number; height: number }) {
  const specks = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const r = (n: number) => { const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); }; // same drawing every time
    return { x: r(1), y: 0.25 + r(2) * 0.6, size: 2 + r(3) * 4, ms: 5200 + r(4) * 5200, wait: r(5) * 4200, light: 0.25 + r(6) * 0.5, dx: (r(7) - 0.5) * 50 };
  }), []);
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0 } as ViewStyle}>{specks.map((s, i) => <Speck key={i} {...s} x={s.x * width} y={s.y * height} />)}</View>;
}

function Speck({ x, y, size, ms, wait, light, dx }: { x: number; y: number; size: number; ms: number; wait: number; light: number; dx: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.delay(wait), Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: native }), Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: native })]));
    loop.start();
    return () => loop.stop();
  }, [v, ms, wait]);
  return <Animated.View style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size, backgroundColor: '#FFD98A', opacity: v.interpolate({ inputRange: [0, 0.3, 0.7, 1], outputRange: [0, light, light * 0.7, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -130] }) }, { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) }] }} />;
}

/** Full-screen photo that breathes, sinking into the night at the bottom. */
export function LivingPhoto({ source, wide, position = 'center', night = NIGHT, from = 0.34, tall = 1, dust = true, onReady, style }: {
  source: number; wide?: number; position?: ImageContentPosition; night?: string; from?: number; /** share of a portrait screen taken by the photo */ tall?: number; dust?: boolean; onReady?: () => void; style?: StyleProp<ViewStyle>;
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
  const loaded = () => { Animated.timing(show, { toValue: 1, duration: still ? 0 : 1500, easing: EXPO, useNativeDriver: native }).start(); ready.current?.(); };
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
      {dust && !still && <Dust width={width} height={height} />}
      <LinearGradient colors={[`rgba(${rgb},0)`, `rgba(${rgb},0.55)`, `rgba(${rgb},0.93)`, night]} locations={share < 1 ? [share * 0.5, share * 0.76, share * 0.91, share * 0.99] : [from, from + 0.2, from + 0.36, Math.min(1, from + 0.56)]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
    </View>
  );
}

const BEAT = 'M0 40 H88 L98 30 L108 40 H122 L130 48 L142 6 L156 72 L166 40 H182 L194 28 L208 40 H300';
/** The heartbeat of the logo, drawn by a point of light. */
export function Heartline({ play = true, delay = 0, width = 300 }: { play?: boolean; delay?: number; width?: number }) {
  const still = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  const h = (width * 80) / 300;
  useEffect(() => {
    if (!play) return;
    if (still) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: 1700, delay, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [play, still, delay, v]);
  const line = (w: number, o: number) => <Path d={BEAT} stroke="url(#beat)" strokeWidth={w} strokeOpacity={o} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  return (
    <View style={{ width, height: h, direction: 'ltr' } as ViewStyle} pointerEvents="none">
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, height: h, overflow: 'hidden', width: v.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }}>
        <Svg width={width} height={h} viewBox="0 0 300 80">
          <Defs><SvgGradient id="beat" x1="0" y1="0" x2="300" y2="0" gradientUnits="userSpaceOnUse"><Stop offset="0" stopColor="#34D399" stopOpacity="0" /><Stop offset="0.3" stopColor="#34D399" /><Stop offset="0.5" stopColor="#D9F99D" /><Stop offset="0.7" stopColor="#34D399" /><Stop offset="1" stopColor="#34D399" stopOpacity="0" /></SvgGradient></Defs>
          {line(11, 0.12)}{line(6, 0.25)}{line(2.2, 1)}
        </Svg>
      </Animated.View>
    </View>
  );
}

/** White, rounded button of these screens. */
export function PillButton({ title, icon, onPress, ghost, style }: { title: string; icon?: IonName; onPress: () => void; ghost?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => { haptic.tap(); onPress(); }}
      style={({ pressed }) => [{ height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 22, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }],
        backgroundColor: ghost ? 'rgba(255,255,255,0.1)' : '#fff', borderWidth: ghost ? 1 : 0, borderColor: 'rgba(255,255,255,0.2)' }, style]}>
      <T v="bodyStrong" color={ghost ? '#fff' : '#0B1512'} style={{ fontSize: 17 }} numberOfLines={1}>{title}</T>
      {icon && <Ionicons name={icon} size={19} color={ghost ? '#fff' : '#0B1512'} />}
    </Pressable>
  );
}
