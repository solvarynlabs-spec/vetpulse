import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Asset } from 'expo-asset';
import { Image } from 'expo-image';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@/components/icons';
import { Button, Card, Chip, Header, Notice, Pill, Row, Screen, SectionTitle, StatusDot, T, Toggle, haptic } from '@/components/ui';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';
import { VisionHost } from '@/services/vision/VisionHost';
import { detect, getVisionStatus, onVisionStatus, type RawDetection, type VisionResult, type VisionStatus } from '@/services/vision/bridge';
import { toDataUrl } from '@/services/cv';
import { isStation, stationPhoto, useStations } from '@/services/station';
import { assessFrame, raiseFrameAlerts, type FrameAssessment } from '@/services/fire';
import { NearestPolice } from '@/components/NearestPolice';

/** Real photos to try the detector (Wikimedia Commons, credited in the About screen) + one without fire. */
const SAMPLES = [
  { key: 'dz', src: require('../assets/photos/fire/algerie_2023.jpg'), label: 'fire.sample.dz' },
  { key: 'tree', src: require('../assets/photos/fire/tree_fire.jpg'), label: 'fire.sample.tree' },
  { key: 'cow', src: require('../assets/photos/cow_jersey.jpg'), label: 'fire.sample.cow' },
];

const HAZARD_COLOR: Record<string, string> = { person: '#7C3AED', dog: '#F59E0B', car: '#0EA5E9', truck: '#0EA5E9', motorcycle: '#0EA5E9' };

export default function Surveillance() {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const me = useCurrentUser();
  const farmsAll = useApp((s) => s.farms);
  const farms = farmsAll.filter((f) => (me?.role === 'vet' || me?.farmIds.includes(f.id)));
  const [farmId, setFarmId] = useState(farms[0]?.id);
  const farm = farms.find((f) => f.id === farmId);
  const [perm, requestPerm] = useCameraPermissions();
  const [live, setLive] = useState(false);
  const [watching, setWatching] = useState(true);
  const [busy, setBusy] = useState(false);
  const [vision, setVision] = useState<VisionStatus>(getVisionStatus());
  const [result, setResult] = useState<{ r: VisionResult; a: FrameAssessment; img?: string } | null>(null);
  const [size, setSize] = useState({ w: 320, h: 420 });
  const ratios = useRef<number[]>([]);
  const cam = useRef<CameraView>(null);
  useEffect(() => onVisionStatus(setVision), []);
  const station = useApp((s) => s.devices.find(isStation));
  const stationLive = useStations((s) => (station ? s.live[station.id] : undefined));
  const [source, setSource] = useState<'station' | 'phone'>(station ? 'station' : 'phone');
  const onStation = source === 'station' && !!station;
  const photoKey = stationLive?.online ? stationLive.photoN ?? stationLive.json?.id : undefined;
  const lastKey = useRef<number | undefined>(undefined);

  const run = async (src: string, img?: string, fromLive = false) => {
    if (!farm) return;
    const r = await detect(src, 'photo');
    const a = assessFrame(r, fromLive ? ratios.current.slice(-4) : []);
    if (fromLive) ratios.current = [...ratios.current, r.fire?.ratio ?? 0].slice(-8);
    setResult({ r, a, img });
    if (a.fire || a.hazards.length) {
      haptic.error();
      raiseFrameAlerts(farm, a, img);
    }
    return a;
  };

  const snap = async () => {
    if (busy || !cam.current) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.5, base64: true, skipProcessing: true });
      if (pic?.base64) await run(await toDataUrl(pic.uri, 'photo', pic.base64), undefined, true);
    } catch { /* model loading / camera busy: next tick */ } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!live || !watching || onStation) return;
    const id = setInterval(snap, 3000);
    return () => clearInterval(id);
  }, [live, watching, farmId, onStation]); // eslint-disable-line react-hooks/exhaustive-deps

  // the station's camera: every new photo it sends is analysed
  useEffect(() => {
    if (!onStation || !live || !watching || vision !== 'ready' || busy || photoKey === undefined || photoKey === lastKey.current || !station) return;
    lastKey.current = photoKey;
    (async () => {
      setBusy(true);
      try {
        const uri = await stationPhoto(station, stationLive);
        if (uri) await run(uri, uri); // photos seconds apart: each one is judged on its own
      } catch { /* unreadable photo: wait for the next one */ } finally { setBusy(false); }
    })();
  }, [onStation, live, watching, vision, busy, photoKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const testAsset = async (mod: number) => {
    setBusy(true);
    try {
      const asset = Asset.fromModule(mod);
      if (Platform.OS !== 'web') await asset.downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      await run(await toDataUrl(uri, 'photo'), uri);
    } catch { setResult(null); } finally { setBusy(false); }
  };

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (r.canceled || !r.assets[0]) return;
    setBusy(true);
    try { await run(await toDataUrl(r.assets[0].uri, 'photo', r.assets[0].base64 ?? undefined), r.assets[0].uri); } finally { setBusy(false); }
  };

  const fire = result?.a.fire;
  const boxes: { box: [number, number, number, number]; label: string; color: string }[] = [
    ...(result?.r.fire?.box && (result.r.fire.score > 0.25) ? [{ box: result.r.fire.box, label: `${t('fire.flames')} ${Math.round(result.r.fire.score * 100)} %`, color: '#EF4444' }] : []),
    ...((result?.r.detections ?? []) as RawDetection[]).filter((d) => d.score >= 0.5 && HAZARD_COLOR[d.label]).map((d) => ({ box: d.box, label: `${t(`cv.class.${d.label}`)} ${Math.round(d.score * 100)} %`, color: HAZARD_COLOR[d.label] })),
  ];

  return (
    <Screen>
      <VisionHost />
      <Header title={t('fire.title')} subtitle={t('fire.sub')} />
      {farms.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: 12 }}>
          {farms.map((f) => <Chip key={f.id} icon="business-outline" label={f.name} active={f.id === farmId} onPress={() => setFarmId(f.id)} />)}
        </ScrollView>
      )}
      <Row gap={8} style={{ marginBottom: 12 }}>
        <StatusDot color={vision === 'ready' ? p.success : vision === 'loading' ? p.warning : p.danger} pulse={vision === 'loading'} />
        <T v="caption" style={{ flex: 1 }}>{t(`fire.model.${vision}`)}</T>
      </Row>

      {!!station && (
        <Row gap={8} style={{ marginBottom: 12 }}>
          {(['station', 'phone'] as const).map((x) => <Chip key={x} label={t(x === 'station' ? 'cam.srcStation' : 'cam.srcPhone')} active={source === x} onPress={() => { setLive(false); setResult(null); ratios.current = []; lastKey.current = undefined; setSource(x); }} />)}
        </Row>
      )}
      {/* viewer: live camera or analysed photo */}
      <View onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        style={{ ...(onStation ? { aspectRatio: 4 / 3 } : { height: 420 }), borderRadius: 24, overflow: 'hidden', backgroundColor: '#0B1220', borderWidth: fire ? 3 : 0, borderColor: '#EF4444' }}>
        {live && !onStation && perm?.granted ? (
          <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
        ) : result?.img ? (
          <Image source={{ uri: result.img }} style={{ flex: 1 }} contentFit={onStation ? 'fill' : 'cover'} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 }}>
            <Ionicons name="flame-outline" size={46} color="#FB923C" />
            <T v="bodyStrong" color="#fff" center>{t(onStation && live ? 'cam.waitPhoto' : 'fire.empty')}</T>
            <T v="caption" color="rgba(255,255,255,0.6)" center>{t('fire.emptySub')}</T>
          </View>
        )}
        {boxes.length > 0 && (
          <Svg width={size.w} height={size.h} style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none">
            {boxes.map((b, i) => (
              <React.Fragment key={i}>
                <Rect x={b.box[0] * size.w} y={b.box[1] * size.h} width={b.box[2] * size.w} height={b.box[3] * size.h} stroke={b.color} strokeWidth={3} fill="none" rx={8} />
                <Rect x={b.box[0] * size.w} y={Math.max(0, b.box[1] * size.h - 24)} width={Math.max(90, b.label.length * 7.5)} height={22} fill={b.color} rx={6} />
                <SvgText x={b.box[0] * size.w + 6} y={Math.max(0, b.box[1] * size.h - 24) + 15} fill="#fff" fontSize={12} fontWeight="700">{b.label}</SvgText>
              </React.Fragment>
            ))}
          </Svg>
        )}
        {live && (
          <View style={{ position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 }}>
            <StatusDot color={watching ? '#EF4444' : '#94A3B8'} pulse={watching} />
            <T v="caption" color="#fff">{watching ? t('fire.watching') : t('fire.paused')}</T>
          </View>
        )}
      </View>

      {/* verdict */}
      {result && (
        <Card style={{ marginTop: 12, borderLeftWidth: 5, borderLeftColor: fire ? '#EF4444' : result.a.hazards.length ? '#F59E0B' : p.success }}>
          <Row gap={10}>
            <Ionicons name={fire ? 'flame' : result.a.hazards.length ? 'warning' : 'shield-checkmark'} size={26} color={fire ? '#EF4444' : result.a.hazards.length ? '#F59E0B' : p.success} />
            <View style={{ flex: 1 }}>
              <T v="h3">{fire ? t('fire.detected') : result.a.hazards.length ? t(`fire.hazard.${result.a.hazards[0].kind}`) : t('fire.none')}</T>
              <T v="caption">{t('fire.metrics', { s: Math.round((result.r.fire?.score ?? 0) * 100), a: ((result.r.fire?.ratio ?? 0) * 100).toFixed(1), sm: Math.round((result.r.fire?.smoke ?? 0) * 100) })}</T>
            </View>
          </Row>
          {fire && (
            <Button title={t('fire.openPlan')} icon="navigate" onPress={() => router.push('/evacuation')} style={{ marginTop: 12, backgroundColor: '#DC2626' }} />
          )}
        </Card>
      )}

      {result && result.a.hazards.length > 0 && farm && (
        <View style={{ marginTop: 12 }}><NearestPolice lat={farm.lat} lng={farm.lng} /></View>
      )}

      {/* controls */}
      <Row gap={10} style={{ marginTop: 12 }}>
        {live ? (
          <Button small variant="outline" icon="stop-circle-outline" title={t('fire.stopCam')} onPress={() => { setLive(false); ratios.current = []; }} style={{ flex: 1 }} />
        ) : (
          <Button small icon="videocam" title={t('fire.startCam')} onPress={async () => { if (!onStation && !perm?.granted) { const r = await requestPerm(); if (!r.granted) return; } setResult(null); setLive(true); }} style={{ flex: 1 }} />
        )}
        <Button small variant="outline" icon="image-outline" title={t('fire.pickPhoto')} onPress={pick} loading={busy && !live} disabled={vision !== 'ready'} style={{ flex: 1 }} />
      </Row>
      {live && (
        <Card style={{ marginTop: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="bodyStrong">{t('fire.auto')}</T>
              <T v="caption">{t(onStation ? 'cam.autoStation' : 'fire.autoSub')}</T>
            </View>
            <Toggle value={watching} onChange={setWatching} />
          </Row>
        </Card>
      )}

      <SectionTitle title={t('fire.samples')} />
      <Row gap={10}>
        {SAMPLES.map((s) => (
          <Pressable key={s.key} onPress={() => { haptic.tap(); setLive(false); testAsset(s.src); }} disabled={vision !== 'ready' || busy} style={{ flex: 1, opacity: vision !== 'ready' ? 0.5 : 1 }}>
            <Image source={s.src} style={{ height: 96, borderRadius: 16 }} contentFit="cover" />
            <T v="caption" center style={{ marginTop: 4 }}>{t(s.label)}</T>
          </Pressable>
        ))}
      </Row>

      <SectionTitle title={t('fire.howTitle')} />
      <Card>
        {['fire.how1', 'fire.how2', 'fire.how3', 'fire.how4'].map((k, i) => (
          <Row key={k} gap={10} center={false} style={{ marginBottom: i < 3 ? 10 : 0 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: p.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <T v="caption" color={p.primary}>{i + 1}</T>
            </View>
            <T v="small" style={{ flex: 1 }}>{t(k)}</T>
          </Row>
        ))}
      </Card>
      <Notice tone="warning" icon="information-circle-outline" text={t('fire.limits')} style={{ marginTop: 12 }} />
      <Row gap={8} style={{ marginTop: 12, marginBottom: 8 }}>
        <Pill icon="flame-outline" text={t('fire.pill.fire')} color="#DC2626" bg="#DC262615" small />
        <Pill icon="person-outline" text={t('fire.pill.night')} color="#7C3AED" bg="#7C3AED15" small />
        <Pill icon="paw-outline" text={t('fire.pill.dog')} color="#D97706" bg="#D9770615" small />
      </Row>
    </Screen>
  );
}
