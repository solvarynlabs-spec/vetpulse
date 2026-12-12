import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, View, type LayoutChangeEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText, Ellipse } from 'react-native-svg';
import { useTheme } from '@/theme';
import { T } from '@/components/ui';
import { useI18n } from '@/i18n';

function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.max(50, e.nativeEvent.layout.width));
  return [w, onLayout] as const;
}

function smoothPath(pts: [number, number][]) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

// ---------------------------------------------------------------- Line chart (medical-monitor style)
function niceTicks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

export function LineChart({
  data, times, color, height = 170, limit, limitLow, baseline, unit = '', decimals = 0, fill = true, interactive = true, minY, maxY, showAxis = true,
}: {
  data: number[]; times?: number[]; color?: string; height?: number; limit?: number; limitLow?: number; baseline?: number; unit?: string; decimals?: number; fill?: boolean; interactive?: boolean; minY?: number; maxY?: number; showAxis?: boolean;
}) {
  const p = useTheme();
  const { fmt } = useI18n();
  const [w, onLayout] = useWidth();
  const [idx, setIdx] = useState<number | null>(null);
  const c = color ?? p.primary;
  const padL = showAxis ? 38 : 4;
  const padR = showAxis ? 10 : 4;
  const padT = 14;
  const padB = showAxis ? 22 : 4;
  const gid = useMemo(() => `g${Math.random().toString(36).slice(2, 8)}`, []);
  const clean = data.filter((v) => Number.isFinite(v));

  const { pts, lo, hi } = useMemo(() => {
    const extra = [limit, limitLow].filter((v): v is number => v !== undefined);
    let lo = Math.min(...clean, ...extra);
    let hi = Math.max(...clean, ...extra);
    if (minY !== undefined) lo = minY;
    if (maxY !== undefined) hi = maxY;
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    const m = (hi - lo) * 0.12;
    lo -= m; hi += m;
    const pw = w - padL - padR;
    const ph = height - padT - padB;
    const pts = data.map((v, i) => [padL + (i / Math.max(1, data.length - 1)) * pw, padT + (1 - (v - lo) / (hi - lo)) * ph] as [number, number]);
    return { pts, lo, hi };
  }, [data, w, height, limit, limitLow, minY, maxY, padL, padR, padB]); // eslint-disable-line react-hooks/exhaustive-deps

  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (height - padT - padB);
  const line = smoothPath(pts);
  const area = line ? `${line} L${pts[pts.length - 1][0]},${height - padB} L${pts[0][0]},${height - padB} Z` : '';
  const yTicks = niceTicks(lo, hi, 4).filter((v) => v > lo && v < hi);
  const xTicks = times && times.length > 1 ? [0, 0.33, 0.66, 1].map((f) => Math.round(f * (times.length - 1))) : [];
  const spanMs = times && times.length > 1 ? times[times.length - 1] - times[0] : 0;
  const xLabel = (t: number) => (spanMs > 36 * 3600e3 ? fmt.dateShort(t) : fmt.time(t));
  const out = (v: number) => (limit !== undefined && v > limit) || (limitLow !== undefined && v < limitLow);
  const last = pts[pts.length - 1];
  const lastV = data[data.length - 1];

  const onTouch = (e: GestureResponderEvent) => {
    if (!interactive || data.length === 0) return;
    const x = e.nativeEvent.locationX;
    const i = Math.round(((x - padL) / (w - padL - padR)) * (data.length - 1));
    setIdx(Math.max(0, Math.min(data.length - 1, i)));
  };
  const sel = idx !== null ? pts[idx] : null;
  const bandTop = limit !== undefined ? y(limit) : padT;
  const bandBot = limitLow !== undefined ? y(limitLow) : height - padB;

  return (
    <View
      onLayout={onLayout}
      style={{ height }}
      onStartShouldSetResponder={() => interactive}
      onMoveShouldSetResponder={() => interactive}
      onResponderGrant={onTouch}
      onResponderMove={onTouch}
      onResponderRelease={() => setTimeout(() => setIdx(null), 1600)}
      {...(Platform.OS === 'web' ? { onMouseMove: (e: any) => { if (!interactive) return; const r = e.currentTarget.getBoundingClientRect(); onTouch({ nativeEvent: { locationX: e.clientX - r.left } } as any); }, onMouseLeave: () => setIdx(null) } : {})}
    >
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c} stopOpacity={0.22} />
            <Stop offset="1" stopColor={c} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {(limit !== undefined || limitLow !== undefined) && (
          <Rect x={padL} y={Math.max(padT, bandTop)} width={w - padL - padR} height={Math.max(0, Math.min(height - padB, bandBot) - Math.max(padT, bandTop))} fill={p.success} opacity={p.dark ? 0.1 : 0.07} />
        )}
        {showAxis && yTicks.map((tv) => (
          <G key={`y${tv}`}>
            <Line x1={padL} x2={w - padR} y1={y(tv)} y2={y(tv)} stroke={p.border} strokeWidth={1} />
            <SvgText x={padL - 6} y={y(tv) + 3.5} fontSize={10} fill={p.textFaint} textAnchor="end">{tv.toFixed(decimals)}</SvgText>
          </G>
        ))}
        {showAxis && xTicks.map((i, k) => (
          <G key={`x${k}`}>
            <Line x1={pts[i]?.[0]} x2={pts[i]?.[0]} y1={padT} y2={height - padB} stroke={p.border} strokeWidth={1} strokeDasharray="2 4" />
            <SvgText x={pts[i]?.[0]} y={height - 6} fontSize={9.5} fill={p.textFaint} textAnchor={k === 0 ? 'start' : k === xTicks.length - 1 ? 'end' : 'middle'}>{times ? xLabel(times[i]) : ''}</SvgText>
          </G>
        ))}
        {showAxis && !!unit && <SvgText x={padL - 6} y={padT - 3} fontSize={9.5} fill={p.textFaint} textAnchor="end">{unit}</SvgText>}
        {limit !== undefined && <Line x1={padL} x2={w - padR} y1={y(limit)} y2={y(limit)} stroke={p.danger} strokeWidth={1.2} strokeDasharray="5 4" />}
        {limitLow !== undefined && <Line x1={padL} x2={w - padR} y1={y(limitLow)} y2={y(limitLow)} stroke={p.warning} strokeWidth={1.2} strokeDasharray="5 4" />}
        {baseline !== undefined && <Line x1={padL} x2={w - padR} y1={y(baseline)} y2={y(baseline)} stroke={p.textFaint} strokeWidth={1} strokeDasharray="1 3" />}
        {fill && <Path d={area} fill={`url(#${gid})`} />}
        <Path d={line} stroke={c} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {data.length <= 200 && pts.map((pt, i) => (out(data[i]) ? <Circle key={i} cx={pt[0]} cy={pt[1]} r={2.6} fill={p.danger} /> : null))}
        {last && Number.isFinite(lastV) && (
          <G>
            <Circle cx={last[0]} cy={last[1]} r={7} fill={c} opacity={0.18} />
            <Circle cx={last[0]} cy={last[1]} r={3.6} fill={p.surface} stroke={c} strokeWidth={2} />
          </G>
        )}
        {sel && (
          <G>
            <Line x1={sel[0]} x2={sel[0]} y1={padT} y2={height - padB} stroke={p.textMuted} strokeWidth={1} />
            <Circle cx={sel[0]} cy={sel[1]} r={5} fill={p.surface} stroke={c} strokeWidth={2.5} />
          </G>
        )}
      </Svg>
      {sel && idx !== null && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: Math.min(Math.max(0, sel[0] - 60), w - 130), backgroundColor: p.dark ? '#000' : '#0F172A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
          <T v="caption" color="#fff">{data[idx].toFixed(decimals)} {unit}{times ? ` · ${fmt.dateTime(times[idx])}` : ''}</T>
        </View>
      )}
    </View>
  );
}

export function Sparkline({ data, color, width = 80, height = 28 }: { data: number[]; color?: string; width?: number; height?: number }) {
  const p = useTheme();
  if (data.length < 2) return <View style={{ width, height }} />;
  const lo = Math.min(...data);
  const hi = Math.max(...data);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 2 - ((v - lo) / (hi - lo || 1)) * (height - 4)] as [number, number]);
  return (
    <Svg width={width} height={height}>
      <Path d={smoothPath(pts)} stroke={color ?? p.primary} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

// ---------------------------------------------------------------- ECG strip (real samples sent by the station, on ECG paper)
export function EcgStrip({ samples, fs, height = 150, color, dark = true, peaks }: { samples: number[]; fs: number; height?: number; color?: string; dark?: boolean; peaks?: number[] }) {
  const [w, onLayout] = useWidth();
  const p = useTheme();
  const seconds = Math.max(1, samples.length / fs);
  const lo = Math.min(...samples), hi = Math.max(...samples);
  const span = Math.max(1, hi - lo);
  const step = Math.max(1, Math.floor(samples.length / Math.max(200, w * 1.5)));
  let d = '';
  const add = (i: number) => {
    const x = (i / (samples.length - 1)) * w;
    const y = height * 0.1 + (1 - (samples[i] - lo) / span) * height * 0.8;
    d += (d === '' ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
  };
  // keep the lowest and highest sample of each step: skipping samples would cut the R peaks at random heights
  for (let i = 0; i < samples.length; i += step) {
    let a = i, b = i;
    for (let k = i + 1; k < Math.min(i + step, samples.length); k++) { if (samples[k] < samples[a]) a = k; if (samples[k] > samples[b]) b = k; }
    add(Math.min(a, b));
    if (a !== b) add(Math.max(a, b));
  }
  const c = color ?? '#34D399';
  const grid = [];
  const g = w / (seconds * 5); // 0.2 s big squares
  for (let x = 0; x < w; x += g) grid.push(<Line key={`x${x}`} x1={x} x2={x} y1={0} y2={height} stroke={dark ? 'rgba(52,211,153,0.10)' : 'rgba(220,38,38,0.12)'} strokeWidth={1} />);
  for (let yv = 0; yv < height; yv += g) grid.push(<Line key={`y${yv}`} x1={0} x2={w} y1={yv} y2={yv} stroke={dark ? 'rgba(52,211,153,0.10)' : 'rgba(220,38,38,0.12)'} strokeWidth={1} />);
  return (
    <View onLayout={onLayout} style={{ height, borderRadius: 14, overflow: 'hidden', backgroundColor: dark ? '#06120E' : p.surface }}>
      <Svg width={w} height={height}>
        {grid}
        {samples.length > 1 && <Path d={d} stroke={c} strokeWidth={1.6} fill="none" strokeLinejoin="round" />}
        {peaks?.filter((k) => k >= 0 && k < samples.length).map((k) => { const x = (k / (samples.length - 1)) * w; return <Path key={k} d={`M${x - 4},1 L${x + 4},1 L${x},8 Z`} fill="#FBBF24" />; })}
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------- Ring gauge
export function Ring({ value, max = 100, size = 120, stroke = 12, color, track, children }: { value: number; max?: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }) {
  const p = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const a = useRef(new Animated.Value(0)).current;
  const [v, setV] = useState(0);
  useEffect(() => {
    const id = a.addListener(({ value: x }) => setV(x));
    Animated.timing(a, { toValue: Math.max(0, Math.min(1, value / max)), duration: 900, useNativeDriver: false }).start();
    return () => a.removeListener(id);
  }, [value, max, a]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? p.surface2} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? p.primary} strokeWidth={stroke} fill="none" strokeDasharray={`${circ} ${circ}`} strokeDashoffset={circ * (1 - v)} strokeLinecap="round" />
      </Svg>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- Bars
export function BarChart({ data, height = 150, color, unit = '' }: { data: { label: string; value: number; color?: string }[]; height?: number; color?: string; unit?: string }) {
  const p = useTheme();
  const [w, onLayout] = useWidth();
  const max = Math.max(1, ...data.map((d) => d.value));
  const bw = Math.min(34, (w / Math.max(1, data.length)) * 0.55);
  return (
    <View onLayout={onLayout} style={{ height }}>
      <Svg width={w} height={height}>
        {data.map((d, i) => {
          const slot = w / data.length;
          const h = ((height - 34) * d.value) / max;
          const x = slot * i + (slot - bw) / 2;
          return (
            <G key={i}>
              <Rect x={x} y={height - 18 - h} width={bw} height={Math.max(2, h)} rx={6} fill={d.color ?? color ?? p.primary} />
              <SvgText x={x + bw / 2} y={height - 22 - h} fontSize={10} fill={p.textMuted} textAnchor="middle">{`${Math.round(d.value)}${unit}`}</SvgText>
              <SvgText x={x + bw / 2} y={height - 4} fontSize={10} fill={p.textFaint} textAnchor="middle">{d.label}</SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function StackBar({ parts, height = 12 }: { parts: { value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height / 2, overflow: 'hidden', gap: 3 }}>
      {parts.filter((x) => x.value > 0).map((x, i) => <View key={i} style={{ flex: x.value / total, backgroundColor: x.color, borderRadius: height / 2 }} />)}
    </View>
  );
}

// ---------------------------------------------------------------- Limb load map (top view)
export function PressureMap({ pressure, size = 220 }: { pressure: [number, number, number, number]; size?: number }) {
  const p = useTheme();
  const { t } = useI18n();
  const w = size;
  const h = size * 1.15;
  const pos: [number, number][] = [[w * 0.28, h * 0.2], [w * 0.72, h * 0.2], [w * 0.28, h * 0.8], [w * 0.72, h * 0.8]];
  const labels = [t('mon.fl'), t('mon.fr'), t('mon.rl'), t('mon.rr')];
  const colorFor = (v: number) => (v < 18 ? p.danger : v < 21 ? p.warning : v > 31 ? p.warning : p.primary);
  return (
    <Svg width={w} height={h}>
      <Ellipse cx={w / 2} cy={h / 2} rx={w * 0.2} ry={h * 0.36} fill={p.surface2} stroke={p.border} />
      <Ellipse cx={w / 2} cy={h * 0.1} rx={w * 0.08} ry={h * 0.07} fill={p.surface2} stroke={p.border} />
      {pressure.map((v, i) => (
        <G key={i}>
          <Circle cx={pos[i][0]} cy={pos[i][1]} r={10 + v * 0.9} fill={colorFor(v)} opacity={0.18} />
          <Circle cx={pos[i][0]} cy={pos[i][1]} r={8 + v * 0.45} fill={colorFor(v)} opacity={0.9} />
          <SvgText x={pos[i][0]} y={pos[i][1] + 4} fontSize={12} fontWeight="700" fill="#fff" textAnchor="middle">{`${v.toFixed(0)}%`}</SvgText>
          <SvgText x={pos[i][0]} y={pos[i][1] + (i < 2 ? -30 : 38)} fontSize={10} fill={p.textMuted} textAnchor="middle">{labels[i]}</SvgText>
        </G>
      ))}
    </Svg>
  );
}

// ---------------------------------------------------------------- 3-axis live trace (accelerometer / gyroscope)
export function AxisTrace({ samples, height = 90, unit }: { samples: [number, number, number][]; height?: number; unit: string }) {
  const p = useTheme();
  const [w, onLayout] = useWidth();
  const colors = ['#EF4444', '#10B981', '#3B82F6'];
  const flat = samples.flat();
  const lo = Math.min(-0.1, ...flat);
  const hi = Math.max(0.1, ...flat);
  const path = (k: number) => smoothPath(samples.map((s, i) => [(i / Math.max(1, samples.length - 1)) * w, 6 + (1 - (s[k] - lo) / (hi - lo || 1)) * (height - 12)] as [number, number]));
  const last = samples[samples.length - 1] ?? [0, 0, 0];
  return (
    <View>
      <View onLayout={onLayout} style={{ height }}>
        <Svg width={w} height={height}>
          {[0, 1, 2].map((k) => <Path key={k} d={path(k)} stroke={colors[k]} strokeWidth={1.8} fill="none" />)}
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', gap: 14, marginTop: 6 }}>
        {['X', 'Y', 'Z'].map((ax, k) => (
          <View key={ax} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors[k] }} />
            <T v="caption" color={p.textMuted}>{ax} {last[k].toFixed(2)} {unit}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
