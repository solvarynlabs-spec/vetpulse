import React, { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import type { CvResult } from '@/types';
import { useI18n } from '@/i18n';

const NAMED = ['cow', 'sheep', 'horse', 'person', 'dog', 'car', 'truck', 'motorcycle', 'bus'];
/** Name of a detected object in the app's language. */
export const className = (t: (k: string) => string, label: string) => (NAMED.includes(label) ? t(`cv.class.${label}`) : label);

const SKELETON: [string, string][] = [['nose', 'eye'], ['eye', 'withers'], ['withers', 'back'], ['back', 'tailhead'], ['withers', 'fl_knee'], ['fl_knee', 'fl_hoof'], ['withers', 'fr_hoof'], ['tailhead', 'rl_hock'], ['rl_hock', 'rl_hoof'], ['tailhead', 'rr_hoof']];

/** Photo with detection boxes, body keypoints and skeleton drawn on top. */
export function CvOverlay({ result, height = 280 }: { result: CvResult; height?: number }) {
  const { t } = useI18n();
  const [w, setW] = useState(320);
  const kp = (n: string) => result.keypoints.find((k) => k.name === n);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: '#0F172A' }}>
      {result.kind === 'photo' && <Image source={{ uri: result.uri }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="fill" />}
      <Svg width={w} height={height} style={{ position: 'absolute' }}>
        {result.detections.map((d, i) => {
          const [x, y, bw, bh] = d.box;
          return (
            <React.Fragment key={i}>
              <Rect x={x * w} y={y * height} width={bw * w} height={bh * height} stroke="#10B981" strokeWidth={2.5} fill="rgba(16,185,129,0.08)" rx={6} />
              <Rect x={x * w} y={y * height - 22} width={Math.max(90, className(t, d.label).length * 8 + 46)} height={20} fill="#10B981" rx={5} />
              <SvgText x={x * w + 6} y={y * height - 8} fontSize={12} fontWeight="700" fill="#fff">{`${className(t, d.label)} ${(d.score * 100).toFixed(0)}%`}</SvgText>
            </React.Fragment>
          );
        })}
        {SKELETON.map(([a, b]) => {
          const p1 = kp(a); const p2 = kp(b);
          if (!p1 || !p2) return null;
          return <Line key={a + b} x1={p1.x * w} y1={p1.y * height} x2={p2.x * w} y2={p2.y * height} stroke="#FBBF24" strokeWidth={2} strokeOpacity={0.9} />;
        })}
        {result.keypoints.map((k) => <Circle key={k.name} cx={k.x * w} cy={k.y * height} r={4.5} fill="#F59E0B" stroke="#fff" strokeWidth={1.5} />)}
      </Svg>
    </View>
  );
}
