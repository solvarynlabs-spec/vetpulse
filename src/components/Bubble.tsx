import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useReduceMotion } from '@/components/Cinema';
import { T } from '@/components/ui';

const native = Platform.OS !== 'web';

/** Reveals a text letter by letter. */
export function useTyped(text: string, { speed = 32, wait = 500 }: { speed?: number; wait?: number } = {}) {
  const still = useReduceMotion();
  const [at, setAt] = useState({ text, n: 0 });
  useEffect(() => {
    if (still) return;
    let id: ReturnType<typeof setInterval>;
    const start = setTimeout(() => {
      let n = 0;
      id = setInterval(() => { n += 1; setAt({ text, n }); if (n >= text.length) clearInterval(id); }, speed);
    }, wait);
    return () => { clearTimeout(start); clearInterval(id); };
  }, [text, speed, wait, still]);
  const n = still ? text.length : at.text === text ? at.n : 0;
  return { shown: text.slice(0, n), started: n > 0, done: n >= text.length };
}

function Dots() {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: 'row', gap: 5, height: 20, alignItems: 'center' }}>
      {[0, 1, 2].map((i) => <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#94A39C', transform: [{ translateY: v.interpolate({ inputRange: [0, 0.15 + i * 0.15, 0.3 + i * 0.15, 0.45 + i * 0.15, 1], outputRange: [0, 0, -5, 0, 0] }) }] }} />)}
    </View>
  );
}

/** Message bubble, like on a phone: three dots, then the answer is typed. */
export function Bubble({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const { shown, started } = useTyped(text, { wait: 650 });
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    pop.setValue(0.9);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: native }).start();
  }, [text, pop]);
  return (
    <Animated.View accessibilityLiveRegion="polite" accessibilityLabel={text} style={[{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 15, paddingVertical: 11, alignSelf: 'flex-start', shadowColor: '#022C22', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6, transform: [{ scale: pop }] }, style]}>
      {started ? <T v="bodyStrong" color="#0F2A20">{shown}</T> : <Dots />}
    </Animated.View>
  );
}

/** Line typed on the page, with its cursor. */
export function Typed({ text, color = '#fff', style }: { text: string; color?: string; style?: StyleProp<TextStyle> }) {
  const { shown, done } = useTyped(text, { wait: 1300, speed: 30 });
  // the whole text keeps its place from the start, so nothing moves while it is typed
  return (
    <View accessibilityLabel={text}>
      <T v="body" color="transparent" style={style}>{text}</T>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><T v="body" color={color} style={style}>{shown}{done ? '' : '|'}</T></View>
    </View>
  );
}
