import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Button, Card, Row, StatusDot, T, Toggle, haptic } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { VisionHost } from '@/services/vision/VisionHost';
import { detect, getVisionStatus, onVisionStatus, type RawDetection, type VisionStatus } from '@/services/vision/bridge';
import { toDataUrl } from '@/services/cv';
import type { Animal } from '@/types';
import { className } from '@/components/CvOverlay';

const LIVESTOCK = ['cow', 'sheep', 'horse'];

/** Live camera inside the monitoring screen, with real-time COCO-SSD detection boxes. */
export function LiveCameraCard({ animal }: { animal: Animal }) {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const [perm, requestPerm] = useCameraPermissions();
  const [on, setOn] = useState(false);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [boxes, setBoxes] = useState<RawDetection[]>([]);
  const [info, setInfo] = useState<string>();
  const [vision, setVision] = useState<VisionStatus>(getVisionStatus());
  const [size, setSize] = useState({ w: 320, h: 230 });
  const cam = useRef<CameraView>(null);
  useEffect(() => onVisionStatus(setVision), []);

  const analyze = async () => {
    if (busy || !cam.current) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.5, base64: true, skipProcessing: true });
      if (!pic?.base64) throw new Error('no-frame');
      const r = await detect(await toDataUrl(pic.uri, 'photo', pic.base64), 'photo');
      const d = (r.detections ?? []).filter((x) => x.score >= 0.4);
      setBoxes(d);
      const stock = d.filter((x) => LIVESTOCK.includes(x.label));
      setInfo(stock.length ? t('live.found', { n: stock.length, label: t(`cv.class.${stock[0].label}`), s: Math.round(stock[0].score * 100) }) : t('live.none'));
      haptic.tap();
    } catch {
      setInfo(t(vision === 'ready' ? 'cam.err' : 'cam.modelLoading'));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!on || !auto) return;
    const id = setInterval(analyze, 4000);
    return () => clearInterval(id);
  }, [on, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card style={{ marginBottom: 12 }} pad={0}>
      <VisionHost />
      <Row style={{ padding: 14, paddingBottom: 10 }} gap={10}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#8B5CF61F', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="videocam" size={17} color="#8B5CF6" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="title">{t('live.title')}</T>
          <T v="caption">{t('live.sub')}</T>
        </View>
        <Row gap={5}>
          <StatusDot color={vision === 'ready' ? p.success : vision === 'loading' ? p.warning : p.danger} pulse={vision === 'loading'} />
          <T v="caption" style={{ fontSize: 10.5 }}>{t(`cam.model.${vision}`)}</T>
        </Row>
      </Row>

      {!on ? (
        <Pressable onPress={async () => { if (!perm?.granted) { const r = await requestPerm(); if (!r.granted) return; } setOn(true); }} style={{ height: 190, marginHorizontal: 14, borderRadius: 18, backgroundColor: '#0B1120', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera" size={28} color="#fff" />
          </View>
          <T v="bodyStrong" color="#fff">{t('live.start')}</T>
          <T v="caption" color="rgba(255,255,255,0.6)">{animal.name} · {animal.tag}</T>
        </Pressable>
      ) : (
        <View onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ height: 240, marginHorizontal: 14, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView ref={cam} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing="back" />
          <Svg width={size.w} height={size.h} style={{ position: 'absolute' }}>
            {boxes.map((b, i) => {
              const live = LIVESTOCK.includes(b.label);
              const c = live ? '#10B981' : '#94A3B8';
              return (
                <React.Fragment key={i}>
                  <Rect x={b.box[0] * size.w} y={b.box[1] * size.h} width={b.box[2] * size.w} height={b.box[3] * size.h} stroke={c} strokeWidth={2.5} fill="none" rx={6} />
                  <Rect x={b.box[0] * size.w} y={Math.max(0, b.box[1] * size.h - 20)} width={110} height={18} fill={c} rx={4} />
                  <SvgText x={b.box[0] * size.w + 5} y={Math.max(13, b.box[1] * size.h - 7)} fontSize={11} fontWeight="700" fill="#fff">{`${className(t, b.label)} ${Math.round(b.score * 100)}%`}</SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
          <View style={{ position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99 }}>
            <StatusDot color="#EF4444" pulse />
            <T v="caption" color="#fff" style={{ fontSize: 10.5 }}>LIVE · {animal.name}</T>
          </View>
          <Pressable onPress={() => { setOn(false); setAuto(false); setBoxes([]); }} style={{ position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={16} color="#fff" />
          </Pressable>
        </View>
      )}

      <View style={{ padding: 14, gap: 10 }}>
        {!!info && <T v="small" color={p.text}>{info}</T>}
        {on && (
          <>
            <Row gap={10}>
              <Button small title={busy ? t('cam.analyzing') : t('live.analyze')} icon="scan" loading={busy} disabled={vision !== 'ready'} onPress={analyze} style={{ flex: 1 }} />
              <Button small variant="outline" title={t('cam.title')} icon="camera" onPress={() => router.push({ pathname: '/camera', params: { id: animal.id } })} style={{ flex: 1 }} />
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="small">{t('live.auto')}</T>
              <Toggle value={auto} onChange={setAuto} />
            </Row>
          </>
        )}
      </View>
    </Card>
  );
}
