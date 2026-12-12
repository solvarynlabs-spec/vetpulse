import { SendButton } from '@/components/SendSheet';
import { photoText } from '@/services/send';
import React, { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ActivityIndicator, Image as RNImage, Pressable, ScrollView, View, type LayoutChangeEvent, PanResponder } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@/components/icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, EmptyState, IconBtn, LevelPill, Notice, Pill, Row, Screen, SectionTitle, Segmented, T, haptic } from '@/components/ui';
import { AnimalPicker } from '@/components/animal';
import { CvOverlay } from '@/components/CvOverlay';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { uid, useApp } from '@/store';
import { PlanGate } from '@/components/PlanGate';
import { analyzeImage, examineHealth, visionErrorKey } from '@/services/cv';
import { declareFire } from '@/services/fire';
import { isStation, photoUrl, stationPhoto, useStations } from '@/services/station';
import { VisionHost } from '@/services/vision/VisionHost';
import { getVisionStatus, onVisionStatus, type VisionStatus } from '@/services/vision/bridge';
import type { CvResult } from '@/types';

type Tab = 'capture' | 'history' | 'compare';

export default function CameraScreen() {
  return <PlanGate feat="vision"><CameraPage /></PlanGate>;
}

function CameraPage() {
  const params = useLocalSearchParams<{ id?: string }>();
  const [tab, setTab] = useState<Tab>('capture');
  const [animalId, setAnimalId] = useState<string | undefined>(() => params.id ?? useApp.getState().animals.find((a) => a.deviceId && a.deviceId === useApp.getState().devices.find(isStation)?.id)?.id);
  const [result, setResult] = useState<CvResult | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <VisionHost />
      <CameraBody tab={tab} setTab={setTab} animalId={animalId} setAnimalId={setAnimalId} result={result} setResult={setResult} />
    </View>
  );
}

function CameraBody({ tab, setTab, animalId, setAnimalId, result, setResult }: { tab: Tab; setTab: (t: Tab) => void; animalId?: string; setAnimalId: (x?: string) => void; result: CvResult | null; setResult: (r: CvResult | null) => void }) {
  const { t } = useI18n();
  const router = useRouter();
  if (result) return <ResultView result={result} onClose={() => setResult(null)} />;
  if (tab !== 'capture') {
    return (
      <Screen edges={['top', 'bottom']}>
        <Row style={{ paddingVertical: 10 }}>
          <IconBtn icon="close" onPress={() => router.back()} label={t('common.close')} />
          <T v="h3" style={{ flex: 1, textAlign: 'center' }}>{t('cam.title')}</T>
          <View style={{ width: 42 }} />
        </Row>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: 'capture', label: t('cam.capture') }, { key: 'history', label: t('cam.history') }, { key: 'compare', label: t('cam.compare') }]} />
        <View style={{ height: 14 }} />
        {tab === 'history' ? <History onOpen={setResult} /> : <Compare animalId={animalId} setAnimalId={setAnimalId} />}
      </Screen>
    );
  }
  return <Capture animalId={animalId} setAnimalId={setAnimalId} onResult={setResult} onTab={setTab} />;
}

function Capture({ animalId, setAnimalId, onResult, onTab }: { animalId?: string; setAnimalId: (x?: string) => void; onResult: (r: CvResult) => void; onTab: (t: Tab) => void }) {
  const router = useRouter();
  const p = useTheme();
  const { t } = useI18n();
  const [perm, requestPerm] = useCameraPermissions();
  const [mic, requestMic] = useMicrophonePermissions();
  const cam = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('back');
  const [torch, setTorch] = useState(false);
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const animal = useApp((s) => s.animals.find((a) => a.id === animalId));
  const addCv = useApp((s) => s.addCv);

  // the station's ESP32-CAM: the station of the chosen animal, otherwise the first one
  const station = useApp((s) => s.devices.find((d) => isStation(d) && d.id === animal?.deviceId) ?? s.devices.find(isStation));
  const live = useStations((s) => (station ? s.live[station.id] : undefined));
  const [source, setSource] = useState<'station' | 'phone'>(station ? 'station' : 'phone');
  const onStation = source === 'station';
  const camera = live?.json?.camera;
  const stationUri = live?.photo ?? (station?.ip && !station.cloud && live?.json && camera?.image_bytes ? photoUrl(station.ip, live.json) : undefined);
  const analyzeStation = async () => {
    if (!station || busy) return;
    setErr(undefined);
    try {
      const uri = await stationPhoto(station, live);
      if (!uri) return setErr(t('st.noPhoto'));
      const size = await new Promise<{ w: number; h: number }>((ok, no) => RNImage.getSize(uri, (w, h) => ok({ w, h }), no));
      await analyze(uri, size.w, size.h, 'photo', undefined, true);
    } catch { setErr(t('cam.stationUnreadable')); }
  };

  const [vision, setVision] = useState<VisionStatus>(getVisionStatus());
  React.useEffect(() => onVisionStatus(setVision), []);
  const analyze = async (uri: string, w: number, h: number, kind: 'photo' | 'video', base64?: string, justTaken = false) => {
    setBusy(true);
    setErr(undefined);
    try {
      // the two examinations are independent: one may work without the other
      const [seen, health] = await Promise.allSettled([analyzeImage(uri, w, h, kind, animal, base64), kind === 'photo' ? examineHealth(uri, animal, base64) : Promise.resolve(null)]);
      if (seen.status === 'rejected' && (health.status === 'rejected' || !health.value)) throw seen.reason;
      const r: CvResult = {
        ...(seen.status === 'fulfilled' ? seen.value : { id: uid('cv'), animalId: animal?.id, date: new Date().toISOString(), uri, kind, width: w, height: h, model: '', detections: [], keypoints: [], findings: [] }),
        health: health.status === 'fulfilled' ? health.value : null,
        healthError: health.status === 'rejected' ? (health.reason as Error).message : undefined,
      };
      const st = useApp.getState();
      const farm = st.farms.find((f) => f.id === animal?.farmId) ?? st.farms[0];
      // a photo from the gallery may be old: it never raises an alert
      const fire = justTaken && r.dangers?.find((d) => d.fireScore != null);
      if (fire && farm) declareFire(farm, farm.lat, farm.lng, 'camera', fire.fireScore ?? 0);
      addCv(r);
      useApp.getState().log(`cv:${animal?.name ?? '-'}`);
      haptic.success();
      onResult(r);
    } catch (e) { haptic.error(); setErr(t(visionErrorKey(e))); } finally { setBusy(false); }
  };

  const shoot = async () => {
    setErr(undefined);
    if (mode === 'picture') {
      haptic.impact();
      const pic = await cam.current?.takePictureAsync({ quality: 0.7, base64: true });
      if (pic) analyze(pic.uri, pic.width, pic.height, 'photo', pic.base64 ?? undefined, true);
      return;
    }
    if (recording) { cam.current?.stopRecording(); return; }
    if (!mic?.granted) { const r = await requestMic(); if (!r.granted) return setErr(t('cam.micDenied')); }
    setRecording(true);
    try {
      const v = await cam.current?.recordAsync({ maxDuration: 15 });
      if (v?.uri) analyze(v.uri, 1280, 720, 'video', undefined, true);
    } catch { setErr(t('cam.videoUnsupported')); } finally { setRecording(false); }
  };

  const importMedia = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8, base64: true });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    analyze(a.uri, a.width, a.height, a.type === 'video' ? 'video' : 'photo', a.type === 'video' ? undefined : a.base64 ?? undefined);
  };

  if (!perm && !onStation) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {onStation ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {stationUri
            ? <Image source={{ uri: stationUri }} style={{ width: '100%', aspectRatio: 4 / 3 }} contentFit="contain" cachePolicy="none" accessibilityLabel={t('st.camera')} />
            : <View style={{ alignItems: 'center', gap: 12, padding: 30 }}><Ionicons name="camera-outline" size={56} color="#fff" /><T v="small" color="#fff" center>{t(station ? 'st.noPhoto' : 'cam.noStation')}</T>{!station && <Button title={t('cam.addStation')} icon="add" full={false} onPress={() => router.push('/devices')} />}</View>}
          {!!stationUri && !!camera && (
            <T v="caption" color={live?.online && camera.status === 'ok' ? '#fff' : '#FBBF24'} center style={{ marginTop: 10 }}>
              {live?.online ? t(camera.status === 'ok' ? 'st.photoAge' : 'st.photoStale', { s: camera.image_age_s }) : t('cam.stationOffline')} · {(camera.image_bytes / 1024).toFixed(1)} Ko
            </T>
          )}
        </View>
      ) : perm?.granted ? (
        <CameraView ref={cam} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing={facing} enableTorch={torch} mode={mode} mute={false} />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 14 }}>
          <Ionicons name="camera-outline" size={56} color="#fff" />
          <T v="h3" color="#fff" center>{t('cam.permTitle')}</T>
          <T v="small" color="rgba(255,255,255,0.7)" center>{t('cam.permText')}</T>
          <Button title={t('cam.allow')} onPress={requestPerm} full={false} />
          <Button title={t('cam.import')} variant="outline" icon="images-outline" onPress={importMedia} full={false} style={{ borderColor: 'rgba(255,255,255,0.4)' }} />
        </View>
      )}
      {/* viewfinder guides */}
      {!onStation && perm?.granted && (
        <View pointerEvents="none" style={{ position: 'absolute', top: '24%', left: '8%', right: '8%', bottom: '30%', borderRadius: 24, borderWidth: 2, borderColor: 'rgba(16,185,129,0.8)', borderStyle: 'dashed' }} />
      )}
      <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <Row style={{ paddingHorizontal: 16, paddingTop: 6, justifyContent: 'space-between' }}>
          <IconBtn tone="glass" icon="close" onPress={() => router.back()} label={t('common.close')} />
          <View style={{ backgroundColor: 'rgba(15,23,42,0.6)', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center' }}>
            <T v="caption" color="#fff">{animal ? animal.name : t('cam.noAnimal')}</T>
            <Row gap={5}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: vision === 'ready' ? '#34D399' : vision === 'loading' ? '#FBBF24' : '#F87171' }} />
              <T v="caption" color="rgba(255,255,255,0.85)" style={{ fontSize: 10 }}>{t(`cam.model.${vision}`)}</T>
            </Row>
          </View>
          {onStation ? <View style={{ width: 42 }} /> : <Row gap={8}>
            <IconBtn tone="glass" icon={torch ? 'flash' : 'flash-off'} onPress={() => setTorch(!torch)} label="flash" />
            <IconBtn tone="glass" icon="camera-reverse-outline" onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} label="flip" />
          </Row>}
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, paddingHorizontal: 12, maxHeight: 84 }}>
          <View style={{ backgroundColor: 'rgba(15,23,42,0.5)', borderRadius: 18, padding: 8 }}>
            <AnimalPicker value={animalId} onChange={setAnimalId} allowNone />
          </View>
        </ScrollView>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>
        {!!err && <Notice tone="danger" text={err} style={{ marginHorizontal: 16, marginBottom: 10 }} />}
        {(
          <Row style={{ justifyContent: 'center', gap: 6, marginBottom: 10 }}>
            {(['station', 'phone'] as const).map((x) => (
              <Pressable key={x} onPress={() => !recording && !busy && setSource(x)} accessibilityRole="button" accessibilityState={{ selected: source === x }} style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 99, backgroundColor: source === x ? '#10B981' : 'rgba(15,23,42,0.6)' }}>
                <T v="caption" color="#fff">{t(x === 'station' ? 'cam.srcStation' : 'cam.srcPhone')}</T>
              </Pressable>
            ))}
          </Row>
        )}
        {!onStation && <Row style={{ justifyContent: 'center', gap: 6, marginBottom: 14 }}>
          {(['picture', 'video'] as const).map((m) => (
            <Pressable key={m} onPress={() => !recording && setMode(m)} style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 99, backgroundColor: mode === m ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.5)' }}>
              <T v="caption" color={mode === m ? '#0F172A' : '#fff'}>{t(m === 'picture' ? 'cam.photo' : 'cam.video')}</T>
            </Pressable>
          ))}
        </Row>}
        <Row style={{ justifyContent: 'space-around', paddingBottom: 18, alignItems: 'center' }}>
          <IconBtn tone="glass" icon="images-outline" size={52} onPress={importMedia} label={t('cam.import')} />
          <Pressable onPress={onStation ? analyzeStation : shoot} disabled={busy || (onStation ? !stationUri : !perm?.granted || vision === 'loading')} accessibilityLabel={t(onStation ? 'cam.analyzeStation' : 'cam.shoot')} style={{ width: 82, height: 82, borderRadius: 41, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            {busy ? <ActivityIndicator color="#fff" /> : onStation ? <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: stationUri ? '#10B981' : '#475569', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="scan-outline" size={28} color="#fff" /></View> : <View style={{ width: recording ? 30 : 64, height: recording ? 30 : 64, borderRadius: recording ? 8 : 32, backgroundColor: mode === 'video' ? '#EF4444' : '#fff' }} />}
          </Pressable>
          <IconBtn tone="glass" icon="time-outline" size={52} onPress={() => onTab('history')} label={t('cam.history')} />
        </Row>
        {onStation && !busy && !!stationUri && <T v="caption" color="#fff" center style={{ marginBottom: 10 }}>{t('cam.analyzeStation')}</T>}
        {busy && <T v="caption" color="#fff" center style={{ marginBottom: 10 }}>{t('cam.analyzing')}</T>}
      </SafeAreaView>
    </View>
  );
}

function ResultView({ result, onClose }: { result: CvResult; onClose: () => void }) {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const router = useRouter();
  const animal = useApp((s) => s.animals.find((a) => a.id === result.animalId));
  return (
    <Screen edges={['top', 'bottom']}>
      <Row style={{ paddingVertical: 10 }}>
        <IconBtn icon="arrow-back" onPress={onClose} label={t('common.back')} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T v="h3">{t('cam.result')}</T>
          <T v="caption">{animal?.name ?? t('cam.noAnimal')} · {fmt.dateTime(result.date)}</T>
        </View>
        <IconBtn icon="close" onPress={() => router.back()} label={t('common.close')} />
      </Row>
      {result.kind === 'photo' ? <CvOverlay result={result} height={300} /> : (
        <Card tone="night" style={{ alignItems: 'center', paddingVertical: 36 }}>
          <Ionicons name="videocam" size={40} color="#34D399" />
          <T v="small" color="#fff" style={{ marginTop: 8 }}>{t('cam.videoAnalyzed')}</T>
        </Card>
      )}
      {result.dangers && (
        <>
          <SectionTitle title={t('cam.dangers')} />
          {[...result.dangers, ...(result.health?.dangers ?? []).map((d) => ({ title: d.what, detail: '', level: d.level }))].map((d, i) => (
            <Card key={i} style={{ marginBottom: 8, borderLeftWidth: 5, borderLeftColor: d.level === 'critical' ? p.danger : p.warning }} pad={14}>
              <Row><T v="bodyStrong" style={{ flex: 1 }}>{d.title}</T><LevelPill level={d.level} small /></Row>
              {!!d.detail && <T v="small" style={{ marginTop: 4 }}>{d.detail}</T>}
            </Card>
          ))}
          {!result.dangers.length && !result.health?.dangers.length && <Card pad={14}><Row gap={10}><Ionicons name="shield-checkmark" size={22} color={p.success} /><T v="body" style={{ flex: 1 }}>{t('fire.none')}</T></Row></Card>}
        </>
      )}
      {result.kind === 'photo' && result.health !== undefined && <HealthView result={result} />}
      {result.findings.length > 0 && <SectionTitle title={t('cam.details')} />}
      {result.findings.map((f) => (
        <Card key={f.title} style={{ marginTop: 10 }} pad={14}>
          <Row style={{ marginBottom: 6 }}><T v="title" style={{ flex: 1 }}>{f.title}</T><LevelPill level={f.level} small /></Row>
          <T v="small">{f.detail}</T>
        </Card>
      ))}
      <Notice tone="warning" icon="shield-half-outline" text={t('ai.disclaimer')} style={{ marginTop: 14 }} />
      <SendButton variant="primary" content={() => ({ title: t('cam.result'), text: photoText(result, animal, t, fmt), image: result.kind === 'photo' ? result.uri : undefined, animalId: animal?.id })} style={{ marginTop: 14 }} />
      <Button title={t('cam.newCapture')} icon="camera" variant="secondary" onPress={onClose} style={{ marginTop: 8 }} />
      {animal && <Button title={t('cam.askAssistant')} variant="outline" icon="chatbubble-ellipses-outline" onPress={() => router.push({ pathname: '/assistant', params: { id: animal.id } })} style={{ marginTop: 8 }} />}
    </Screen>
  );
}

function HealthView({ result }: { result: CvResult }) {
  const p = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const h = result.health;
  if (!h) return <><SectionTitle title={t('cam.h.title')} /><Notice tone="warning" icon="cloud-offline-outline" text={t(result.healthError ?? 'cam.h.off')} /></>;
  if (!h.usable) return <><SectionTitle title={t('cam.h.title')} /><Notice tone="warning" icon="camera-outline" text={t(h.animal ? 'cam.h.closer' : 'cam.h.noAnimal')} /></>;
  const color = h.level === 'critical' ? p.danger : h.level === 'watch' ? p.warning : p.success;
  return (
    <>
      <SectionTitle title={t('cam.h.title')} />
      <Card style={{ borderLeftWidth: 5, borderLeftColor: color }}>
        <Row gap={10}>
          <Ionicons name={h.signs.length ? 'medkit' : 'checkmark-circle'} size={24} color={color} />
          <T v="bodyStrong" style={{ flex: 1 }}>{t(h.signs.length ? 'cam.h.signs' : 'cam.h.none')}</T>
          {h.signs.length > 0 && <LevelPill level={h.level} small />}
        </Row>
        {!!h.summary && <T v="small" style={{ marginTop: 8 }}>{h.summary}</T>}
        {h.signs.map((s, i) => <T key={i} v="small" style={{ marginTop: 8 }}><T v="bodyStrong" style={{ fontSize: 13 }}>{s.part ? `${s.part} : ` : ''}</T>{s.seen}</T>)}
      </Card>
      {h.possible.length > 0 && (
        <Card style={{ marginTop: 10 }}>
          <T v="bodyStrong">{t('cam.h.possible')}</T>
          {h.possible.map((d, i) => (
            <View key={i} style={{ marginTop: 10 }}>
              <Row gap={8}><T v="bodyStrong" style={{ flex: 1 }}>{d.name}</T>{d.contagious && <Pill text={t('cam.h.contagious')} color="#DC2626" bg="#DC262615" small />}</Row>
              <T v="small">{d.why}</T>
            </View>
          ))}
        </Card>
      )}
      {h.advice.length > 0 && (
        <Card style={{ marginTop: 10 }}>
          <T v="bodyStrong">{t('cam.h.todo')}</T>
          {h.advice.map((a, i) => <T key={i} v="small" style={{ marginTop: 6 }}>{`${i + 1}. ${a}`}</T>)}
        </Card>
      )}
      <T v="caption" style={{ marginTop: 10 }}>{t('cam.h.limits')}</T>
      {h.signs.length > 0 && <Button title={t('cam.h.vet')} icon="call-outline" onPress={() => router.push('/vets')} style={{ marginTop: 10 }} />}
    </>
  );
}

function History({ onOpen }: { onOpen: (r: CvResult) => void }) {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const list = useApp((s) => s.cvResults);
  const animals = useApp((s) => s.animals);
  if (!list.length) return <EmptyState icon="images-outline" title={t('cam.historyEmpty')} text={t('cam.historyEmptySub')} />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {list.map((r) => (
        <Pressable key={r.id} onPress={() => onOpen(r)} style={{ width: '48%', borderRadius: 16, overflow: 'hidden', backgroundColor: p.surface, borderWidth: 1, borderColor: p.border }}>
          {r.kind === 'photo' ? <Image source={{ uri: r.uri }} style={{ width: '100%', height: 110 }} contentFit="cover" /> : <View style={{ height: 110, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="videocam" size={28} color="#34D399" /></View>}
          <View style={{ padding: 8 }}>
            <T v="bodyStrong" style={{ fontSize: 13 }} numberOfLines={1}>{animals.find((a) => a.id === r.animalId)?.name ?? t('cam.noAnimal')}</T>
            <Row gap={6}><T v="caption" style={{ flex: 1 }}>{fmt.dateShort(r.date)}</T></Row>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Compare({ animalId, setAnimalId }: { animalId?: string; setAnimalId: (x?: string) => void }) {
  const p = useTheme();
  const { t, fmt } = useI18n();
  const all = useApp(useShallow((s) => s.cvResults.filter((r) => r.kind === 'photo')));
  const list = all.filter((r) => !animalId || r.animalId === animalId).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const [w, setW] = useState(320);
  const [pos, setPos] = useState(0.5);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (e) => setPos(Math.max(0.02, Math.min(0.98, e.nativeEvent.locationX / wRef.current))),
    onPanResponderGrant: (e) => setPos(Math.max(0.02, Math.min(0.98, e.nativeEvent.locationX / wRef.current))),
  })).current;
  const wRef = useRef(320);
  const before = list[0];
  const after = list[list.length - 1];
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}><AnimalPicker value={animalId} onChange={setAnimalId} allowNone /></ScrollView>
      {list.length < 2 || !before || !after ? <EmptyState icon="git-compare-outline" title={t('cam.compareEmpty')} text={t('cam.compareEmptySub')} /> : (
        <>
          <View onLayout={(e: LayoutChangeEvent) => { setW(e.nativeEvent.layout.width); wRef.current = e.nativeEvent.layout.width; }} style={{ height: 300, borderRadius: 18, overflow: 'hidden' }} {...pan.panHandlers}>
            <Image source={{ uri: after.uri }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: w * pos, overflow: 'hidden' }}>
              <Image source={{ uri: before.uri }} style={{ width: w, height: 300 }} contentFit="cover" />
            </View>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: w * pos - 1.5, width: 3, backgroundColor: '#fff' }} />
            <View style={{ position: 'absolute', top: 130, left: w * pos - 20, width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="code" size={20} color="#0F172A" /></View>
            <View style={{ position: 'absolute', top: 10, left: 10, backgroundColor: 'rgba(15,23,42,0.7)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}><T v="caption" color="#fff">{t('cam.before')} · {fmt.dateShort(before.date)}</T></View>
            <View style={{ position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(15,23,42,0.7)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}><T v="caption" color="#fff">{t('cam.after')} · {fmt.dateShort(after.date)}</T></View>
          </View>
          <T v="caption" center style={{ marginTop: 8 }}>{t('cam.dragCompare')}</T>
          <Card style={{ marginTop: 12 }}>
            {before.findings.map((f, i) => {
              const g = after.findings[i];
              return (
                <Row key={f.title} style={{ paddingVertical: 6 }}>
                  <T v="small" style={{ flex: 1 }}>{f.title}</T>
                  <LevelPill level={f.level} small />
                  <Ionicons name="arrow-forward" size={14} color={p.textFaint} />
                  {g && <LevelPill level={g.level} small />}
                </Row>
              );
            })}
          </Card>
        </>
      )}
    </View>
  );
}

