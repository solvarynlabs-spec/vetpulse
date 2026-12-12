import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { INK, EMERALD, useReduceMotion } from '@/components/Cinema';
import { Ionicons, MaterialCommunityIcons } from '@/components/icons';

const native = Platform.OS !== 'web';
const S = 300;
type Pt = [number, number];
const at = (lng: number, lat: number): Pt => [12 + (lng + 8.7) * 0.883 * 15.1, 8 + (37.2 - lat) * 15.1];

// simplified outline of Algeria (longitude, latitude)
const BORDER: Pt[] = [[-2.17, 35.17], [-1.21, 35.71], [-0.13, 35.89], [0.5, 36.3], [1.47, 36.61], [3.16, 36.78], [4.82, 36.87], [5.32, 36.72], [6.26, 37.11], [7.33, 37.12], [7.74, 36.89], [8.42, 36.95], [8.22, 36.43], [8.38, 35.48], [8.14, 34.66], [7.52, 34.1], [7.61, 33.34], [8.43, 32.75], [8.44, 32.51], [9.06, 32.1], [9.48, 30.31], [9.81, 29.42], [9.86, 28.96], [9.68, 28.14], [9.76, 27.69], [9.63, 27.14], [9.72, 26.51], [9.32, 26.09], [9.91, 25.37], [9.95, 24.94], [10.3, 24.38], [10.77, 24.56], [11.56, 24.1], [12, 23.47], [8.57, 21.57], [5.68, 19.6], [4.27, 19.16], [3.16, 19.06], [3.15, 19.69], [2.68, 19.86], [2.06, 20.14], [1.82, 20.61], [-1.55, 22.79], [-4.92, 24.97], [-8.68, 27.4], [-8.67, 28.84], [-7.06, 29.58], [-6.06, 29.73], [-5.24, 30], [-4.86, 30.5], [-3.69, 30.9], [-3.65, 31.64], [-3.07, 31.72], [-2.62, 32.09], [-1.31, 32.26], [-1.12, 32.65], [-1.39, 32.86], [-1.73, 33.92], [-1.79, 34.53]];
const OUTLINE = `M${BORDER.map(([x, y]) => at(x, y).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`;

const CITY = { alger: at(3.06, 36.45), oran: at(-0.64, 35.4), setif: at(5.41, 36.0), djelfa: at(3.26, 34.2), bechar: at(-2.22, 31.62), ouargla: at(5.32, 31.6), adrar: at(-0.29, 27.87), tam: at(5.52, 22.79), illizi: at(8.48, 26.5) };
// from, bend, to
const ROUTES: [Pt, Pt, Pt][] = [
  [CITY.tam, [250, 190], CITY.ouargla], [CITY.ouargla, [235, 60], CITY.setif], [CITY.bechar, [95, 30], CITY.alger], [CITY.adrar, [60, 110], CITY.bechar], [CITY.illizi, [180, 130], CITY.djelfa],
];
const bez = ([a, b, c]: [Pt, Pt, Pt], t: number): Pt => [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]) as Pt;
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);
const LONG = 400; // longer than any route

/** Routes of the alerts over Algeria: they draw themselves, then arrows travel along them. */
export function AlgeriaMap({ width, play }: { width: number; play: boolean }) {
  const still = useReduceMotion();
  const k = width / S;
  const [drawn, setDrawn] = useState(0);
  const value = play && still ? 1 : drawn;
  useEffect(() => {
    if (!play || still) return;
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: x }) => setDrawn(x));
    Animated.timing(v, { toValue: 1, duration: 2400, delay: 250, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
    return () => { v.removeListener(id); v.stopAnimation(); };
  }, [play, still]);
  return (
    <View style={{ width, height: width, direction: 'ltr' } as object}>
      <Svg width={width} height={width} viewBox={`0 0 ${S} ${S}`}>
        <Path d={OUTLINE} fill="rgba(5,150,105,0.12)" stroke="rgba(5,150,105,0.55)" strokeWidth={1.4} strokeLinejoin="round" />
        {ROUTES.map(([a, b, c], i) => {
          const part = Math.max(0, Math.min(1, value * 1.8 - i * 0.2));
          return <Path key={i} d={`M${a.join(' ')}Q${b.join(' ')} ${c.join(' ')}`} stroke={EMERALD} strokeWidth={3} strokeLinecap="round" fill="none" strokeDasharray={`${LONG} ${LONG}`} strokeDashoffset={LONG * (1 - part)} opacity={part > 0 ? 1 : 0} />;
        })}
      </Svg>
      {Object.values(CITY).map((c, i) => <Dot key={i} x={c[0] * k} y={c[1] * k} size={13 * Math.min(k, 1.3)} play={play} delay={300 + i * 110} />)}
      {!still && value >= 1 && ROUTES.map((r, i) => <Arrow key={i} route={r} k={k} ms={2600 + i * 350} />)}
      <Badge x={CITY.tam[0] * k} y={CITY.tam[1] * k - 4} size={width * 0.15} play={play} delay={900} ms={2900}><MaterialCommunityIcons name="sheep" size={width * 0.085} color={INK} /></Badge>
      <Badge x={CITY.adrar[0] * k} y={CITY.adrar[1] * k} size={width * 0.15} play={play} delay={1100} ms={3300}><MaterialCommunityIcons name="cow" size={width * 0.085} color={INK} /></Badge>
      <Badge x={CITY.djelfa[0] * k} y={CITY.djelfa[1] * k + 4} size={width * 0.15} play={play} delay={1300} ms={2500}><Ionicons name="medkit" size={width * 0.07} color={INK} /></Badge>
    </View>
  );
}

function Dot({ x, y, size, play, delay }: { x: number; y: number; size: number; play: boolean; delay: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => { if (play) Animated.timing(v, { toValue: 1, duration: 450, delay, easing: Easing.bezier(0.34, 1.56, 0.64, 1), useNativeDriver: native }).start(); }, [play, delay, v]);
  return (
    <Animated.View style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, transform: [{ scale: v }] }}>
      <Svg width={size} height={size} viewBox="0 0 20 20"><Circle cx={10} cy={10} r={9.5} fill={EMERALD} /><Circle cx={10} cy={10} r={3.4} fill="#fff" /></Svg>
    </Animated.View>
  );
}

function Badge({ x, y, size, play, delay, ms, children }: { x: number; y: number; size: number; play: boolean; delay: number; ms: number; children: React.ReactNode }) {
  const still = useReduceMotion();
  const [pop] = useState(() => new Animated.Value(0));
  const [float] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!play) return;
    Animated.timing(pop, { toValue: 1, duration: 500, delay, easing: Easing.bezier(0.34, 1.56, 0.64, 1), useNativeDriver: native }).start();
    if (still) return;
    const loop = Animated.loop(Animated.sequence([1, 0].map((to) => Animated.timing(float, { toValue: to, duration: ms / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: native }))));
    loop.start();
    return () => loop.stop();
  }, [play, delay, ms, pop, float, still]);
  return (
    <Animated.View style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
      opacity: pop.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }) }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Position and heading of an arrow at each step of a route. */
function travel(route: [Pt, Pt, Pt], k: number) {
  const pts = STEPS.map((t) => bez(route, t));
  const deg: number[] = [];
  STEPS.forEach((t) => {
    const [x1, y1] = bez(route, Math.max(0, t - 0.01));
    const [x2, y2] = bez(route, Math.min(1, t + 0.01));
    let d = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const last = deg.length ? deg[deg.length - 1] : d;
    while (d - last > 180) d -= 360;
    while (d - last < -180) d += 360;
    deg.push(d);
  });
  return { x: pts.map((q) => q[0] * k - 7), y: pts.map((q) => q[1] * k - 7), turn: deg.map((d) => `${d.toFixed(1)}deg`) };
}

function Arrow({ route, k, ms }: { route: [Pt, Pt, Pt]; k: number; ms: number }) {
  const [v] = useState(() => new Animated.Value(0));
  const track = useMemo(() => travel(route, k), [route, k]);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [v, ms]);
  return (
    <Animated.View style={{ position: 'absolute', left: 0, top: 0, opacity: v.interpolate({ inputRange: [0, 0.08, 0.92, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateX: v.interpolate({ inputRange: STEPS, outputRange: track.x }) }, { translateY: v.interpolate({ inputRange: STEPS, outputRange: track.y }) }, { rotate: v.interpolate({ inputRange: STEPS, outputRange: track.turn }) }] }}>
      <Svg width={14} height={14} viewBox="0 0 14 14"><Path d="M3 1 L13 7 L3 13 Z" fill={EMERALD} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" /></Svg>
    </Animated.View>
  );
}
