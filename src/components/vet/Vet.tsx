import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from '@/components/Cinema';
import type { VetHandle, VetState } from './context';

const native = Platform.OS !== 'web';
const HAND = require('../../../assets/vet/hand.webp');
const LIDS = require('../../../assets/vet/lids.webp');
const GAZE = require('../../../assets/vet/gaze.webp'); // eyes only: up, a little down, down
const SHEET = require('../../../assets/vet/turn.webp');
const COLS = 7, LAST = 48, FRONT = 20; // pictures of the head turning from left to right; FRONT faces the reader
const pic = (look: number) => (look < 0 ? FRONT + look * FRONT : FRONT + look * (LAST - FRONT));

/** The vet of the sign-in pages: the head turns towards what is typed, or towards the mouse on a computer. */
export function Vet({ ref, height: tall, waveRight, style, onReady }: { ref?: React.Ref<VetHandle>; height: number; waveRight?: boolean; style?: StyleProp<ViewStyle>; onReady?: () => void }) {
  const still = useReduceMotion();
  const height = Math.round(tall);
  const width = Math.round(height * (410 / 540));
  const u = height / 1080; // the pictures were drawn on a 1080 high film
  const [frame, setFrame] = useState(FRONT);
  const [gaze, setGaze] = useState(0); // -1 = up, 0 = ahead, 1 and 2 = down
  const [lid, setLid] = useState(0); // 0 = eyes open, 3 = closed
  const [shown, setShown] = useState(false);
  const box = useRef<any>(null);
  const goal = useRef<{ look: number | null; free: number; until: number; shake: number; closed: boolean; hands: boolean; down: number; mouse: { x: number; y: number; until: number } }>({ look: null, free: 0, until: 0, shake: 0, closed: false, hands: false, down: 0, mouse: { x: 0, y: 0, until: 0 } });
  const [hop] = useState(() => new Animated.Value(0));
  const [cover] = useState(() => new Animated.Value(0)); // hands: 0 = down, 1 = on the eyes
  const [part] = useState(() => new Animated.Value(0)); // 1 = the hands let the eyes look
  const [wave] = useState(() => new Animated.Value(0)); // a whole greeting, from 0 to 1

  useImperativeHandle(ref, () => ({
    send: (s: VetState) => {
      if (s.look !== undefined) { goal.current.look = s.look; goal.current.down = s.down ?? 0; goal.current.free = 0; }
      if (s.hide !== undefined || s.peek !== undefined) {
        const peek = !!s.peek, hide = s.hide ?? true;
        goal.current.closed = hide && !peek;
        goal.current.hands = hide;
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
    let raf = 0, at = FRONT, last = 0, seen = FRONT, eye = 0, eyeSeen = 0, down = 0, downSeen = 0, blink = Date.now() + 2000;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const g = goal.current, t = Date.now();
      if (g.look === null && t > g.until && !still) { // nothing to look at: a glance from time to time
        g.free = g.free ? 0 : Math.random() < 0.5 ? -0.5 : 0.4;
        g.until = t + (g.free ? 1100 : 3200);
      }
      const mouse = g.mouse.until > t ? g.mouse : null;
      const shaking = g.shake > t && !still;
      const to = shaking ? pic(Math.sin((g.shake - t) / 88) * 0.55) : pic(g.hands ? 0 : mouse ? mouse.x : g.look ?? g.free);
      at = still ? to : at + (to - at) * Math.min(1, dt * (shaking ? 16 : 8));
      const n = Math.round(at);
      if (n !== seen) { seen = n; setFrame(n); }
      const low = g.closed || shaking ? 0 : mouse ? mouse.y : g.down;
      down += (low - down) * Math.min(1, dt * 11);
      const d = Math.max(-1, Math.round(down * 2));
      if (d !== downSeen) { downSeen = d; setGaze(d); }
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
      if (!b) return;
      const c = (n: number) => Math.max(-1, Math.min(1, n));
      const dx = e.clientX - b.left - b.width * 0.5, dy = e.clientY - b.top - b.height * 0.46; // from between the eyes
      const x = c(dx / (190 + Math.abs(dy) * 0.45)), y = c(dy / (150 + Math.abs(dx) * 0.35));
      g.mouse = { x, y: y < 0 ? y * 0.5 : y, until: Date.now() + 6000 };
      g.until = Date.now() + 7000;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', onMove); // a finger on the screen
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerdown', onMove); };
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
        {/* 3 points cut at the top: the picture above would show as a thin line */}
        <View style={{ position: 'absolute', left: 0, top: 3, width, height: height - 3, overflow: 'hidden' }}>
          <Image source={SHEET} fadeDuration={0} resizeMode="stretch" onLoad={() => { setShown(true); onReady?.(); }}
            style={{ position: 'absolute', left: 0, top: -3, width: width * COLS, height: height * COLS, transform: [{ translateX: -(frame % COLS) * width }, { translateY: -Math.floor(frame / COLS) * height }] }} />
        </View>
        <View style={{ position: 'absolute', left: 236 * u, top: 432 * u, width: 384 * u, height: 140 * u, overflow: 'hidden', opacity: gaze ? 1 : 0 }}>
          <Image source={GAZE} fadeDuration={0} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: 0, width: 384 * 7 * u, height: 140 * 21 * u, transform: [{ translateX: -(frame % COLS) * 384 * u }, { translateY: -((gaze < 0 ? 0 : gaze) * COLS + Math.floor(frame / COLS)) * 140 * u }] }} />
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
