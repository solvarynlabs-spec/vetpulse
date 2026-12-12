import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from '@/components/Cinema';
import type { VetHandle, VetState } from './context';

const native = Platform.OS !== 'web';
const HAND = require('../../../assets/vet/hand.webp');
const LIDS = require('../../../assets/vet/lids.webp');
const SHEET = require('../../../assets/vet/turn.webp');
const COLS = 7, LAST = 48, FRONT = 20; // pictures of the head turning from left to right; FRONT faces the reader
const pic = (look: number) => (look < 0 ? FRONT + look * FRONT : FRONT + look * (LAST - FRONT));

/** The vet of the sign-in pages: the head turns towards what is typed, or towards the mouse on a computer. */
export function Vet({ ref, height, waveRight, style, onReady }: { ref?: React.Ref<VetHandle>; height: number; waveRight?: boolean; style?: StyleProp<ViewStyle>; onReady?: () => void }) {
  const still = useReduceMotion();
  const width = Math.round(height * (410 / 540));
  const u = height / 1080; // the pictures were drawn on a 1080 high film
  const [frame, setFrame] = useState(FRONT);
  const [lid, setLid] = useState(0); // 0 = eyes open, 3 = closed
  const [shown, setShown] = useState(false);
  const box = useRef<any>(null);
  const goal = useRef<{ look: number | null; free: number; until: number; shake: number; closed: boolean }>({ look: null, free: 0, until: 0, shake: 0, closed: false });
  const [hop] = useState(() => new Animated.Value(0));
  const [cover] = useState(() => new Animated.Value(0)); // hands: 0 = down, 1 = on the eyes
  const [part] = useState(() => new Animated.Value(0)); // 1 = the hands let the eyes look
  const [wave] = useState(() => new Animated.Value(0)); // a whole greeting, from 0 to 1

  useImperativeHandle(ref, () => ({
    send: (s: VetState) => {
      if (s.look !== undefined) { goal.current.look = s.look; goal.current.free = 0; }
      if (s.hide !== undefined || s.peek !== undefined) {
        const peek = !!s.peek, hide = s.hide ?? true;
        goal.current.closed = hide && !peek;
        if (hide) { wave.stopAnimation(); wave.setValue(0); }
        Animated.parallel([
          Animated.spring(cover, { toValue: hide ? 1 : 0, friction: 8, tension: 60, useNativeDriver: native }),
          Animated.spring(part, { toValue: peek ? 1 : 0, friction: 6, tension: 70, useNativeDriver: native }),
        ]).start();
      }
      if (s.wave && !still) {
        wave.setValue(0);
        Animated.timing(wave, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: native }).start();
      }
      if (s.mood === 'no') goal.current.shake = Date.now() + 1100;
      if (s.mood === 'yes') Animated.sequence([
        Animated.timing(hop, { toValue: 1, duration: 130, useNativeDriver: native }),
        Animated.spring(hop, { toValue: 0, friction: 4, tension: 120, useNativeDriver: native }),
      ]).start();
    },
  }), [hop, cover, part, wave, still]);

  // the head goes smoothly to its goal, one picture after the other
  useEffect(() => {
    let raf = 0, at = FRONT, last = 0, seen = FRONT, eye = 0, eyeSeen = 0, blink = Date.now() + 2000;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const g = goal.current, t = Date.now();
      if (g.look === null && t > g.until && !still) { // nothing to look at: a glance from time to time
        g.free = g.free ? 0 : Math.random() < 0.5 ? -0.5 : 0.4;
        g.until = t + (g.free ? 1100 : 3200);
      }
      const shaking = g.shake > t && !still;
      const to = shaking ? pic(Math.sin((g.shake - t) / 88) * 0.55) : pic(g.look ?? g.free);
      at = still ? to : at + (to - at) * Math.min(1, dt * (shaking ? 16 : 8));
      const n = Math.round(at);
      if (n !== seen) { seen = n; setFrame(n); }
      if (t > blink + 170) blink = t + 1800 + Math.random() * 3000;
      const shut = g.closed || (!still && t > blink);
      eye = Math.max(0, Math.min(3, eye + (shut ? dt : -dt) * 34));
      const e = Math.round(eye);
      if (e !== eyeSeen) { eyeSeen = e; setLid(e); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [still]);

  useEffect(() => {
    if (native) return;
    const onMove = (e: PointerEvent) => {
      const b = (box.current as HTMLElement | null)?.getBoundingClientRect();
      const g = goal.current;
      if (!b || g.look !== null || e.pointerType !== 'mouse') return;
      g.free = Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / 420));
      g.until = Date.now() + 2500;
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const move = (v: Animated.Value, outputRange: number[] | string[], inputRange = [0, 1]) => v.interpolate({ inputRange, outputRange: outputRange as number[] });
  const hand = (right: boolean) => ({ position: 'absolute', width: 420 * u, height: 860 * u, left: (right ? 308 : 158) * u, top: (right ? 331 : 325) * u, transformOrigin: `${(right ? 220 : 200) * u}px ${222 * u}px` }) as const;
  const side = waveRight ? 1 : -1;
  const ticks = [0, 0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86, 1];

  return (
    <Animated.View ref={box} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ width, height, opacity: shown ? 1 : 0, transform: [{ translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.035] }) }] }, style]}>
      {/* pictures are placed from the left of the film, in every language */}
      <View style={{ width, height, direction: 'ltr' } as object}>
        <Animated.View style={{ position: 'absolute', width: 420 * u, height: 860 * u, left: (waveRight ? 575 : -240) * u, top: 320 * u, transformOrigin: `${210 * u}px ${860 * u}px`, transform: [
          { translateY: move(wave, [820 * u, 0, 0, 820 * u], [0, 0.14, 0.86, 1]) },
          { rotate: move(wave, ticks.map((_, i) => `${side * (i === 0 || i === 8 ? 10 : i % 2 ? 9 : -5)}deg`), ticks) },
          { scaleX: waveRight ? 1 : -1 },
        ] }}>
          <Image source={HAND} fadeDuration={0} style={{ width: '100%', height: '100%' }} />
        </Animated.View>
        <View style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
          <Image source={SHEET} fadeDuration={0} resizeMode="stretch" onLoad={() => { setShown(true); onReady?.(); }}
            style={{ position: 'absolute', left: 0, top: 0, width: width * COLS, height: height * COLS, transform: [{ translateX: -(frame % COLS) * width }, { translateY: -Math.floor(frame / COLS) * height }] }} />
        </View>
        <View style={{ position: 'absolute', left: 308 * u, top: 436 * u, width: 264 * u, height: 140 * u, overflow: 'hidden', opacity: lid > 0 && frame === FRONT ? 1 : 0 }}>
          <Image source={LIDS} fadeDuration={0} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: 0, width: 264 * u, height: 420 * u, transform: [{ translateY: -Math.max(0, lid - 1) * 140 * u }] }} />
        </View>
        {[false, true].map((right) => (
          <Animated.View key={String(right)} style={[hand(right), { transform: [
            { translateX: move(part, [0, (right ? 1 : -1) * 46 * u]) },
            { translateY: Animated.add(move(cover, [800 * u, 0]), move(part, [0, 128 * u])) },
            { rotate: move(cover, right ? ['-34deg', '-8deg'] : ['34deg', '8deg']) },
            { scaleX: right ? -1 : 1 },
          ] }]}>
            <Image source={HAND} fadeDuration={0} style={{ width: '100%', height: '100%' }} />
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  );
}
