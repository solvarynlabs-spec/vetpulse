import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@/components/icons';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder } from 'expo-audio';
import { Chip, IconBtn, Pill, Notice, Row, Screen, T, fontFamily, haptic } from '@/components/ui';
import { PlanGate } from '@/components/PlanGate';
import { AnimalPicker } from '@/components/animal';
import { useTheme } from '@/theme';
import { useI18n } from '@/i18n';
import { thresholdsFor, useApp, useLive, uid } from '@/store';
import { askAssistant } from '@/services/assistant';
import { listenWeb, speak, stopSpeaking, transcribe, webSpeechAvailable } from '@/services/voice';
import type { ChatMsg } from '@/types';

const ARABIC = /[\u0600-\u06FF]/;
const WEB = Platform.OS === 'web';
/** long URLs / unbroken words wrap inside the bubble instead of overflowing it (native Text already breaks them) */
const WRAP = WEB ? ({ overflowWrap: 'anywhere', wordBreak: 'break-word' } as object) : null;
/** a group = consecutive messages of the same sender less than 3 minutes apart: only the last one gets the tail and the time */
const GROUP_MS = 3 * 60000;

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Text read by screen readers only (web): the live region announces it once, never the letter-by-letter animation. */
function SrOnly({ children }: { children: string }) {
  if (!WEB) return null;
  return <T v="caption" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, ...({ clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as object) }}>{children}</T>;
}

function RichText({ text, color, cursor }: { text: string; color: string; cursor?: boolean }) {
  // minimal **bold** support; Arabic / Darija replies are right-to-left whatever the app language
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  const rtl = ARABIC.test(text);
  return (
    <T v="body" color={color} style={[rtl ? { textAlign: 'right', writingDirection: 'rtl' } : null, WRAP] as never}>
      {parts.map((s, i) => (s.startsWith('**') ? <T key={i} v="bodyStrong" color={color}>{s.slice(2, -2)}</T> : s))}
      {cursor && <T v="body" color={color} style={{ opacity: 0.55 }}>▍</T>}
    </T>
  );
}

/** Reveals the reply letter by letter, like someone typing. Tap to show it all at once. */
function Typewriter({ text, color, onDone, onTick, instant }: { text: string; color: string; onDone: () => void; onTick: () => void; instant?: boolean }) {
  const [n, setN] = useState(instant ? text.length : 0);
  const finished = useRef(false);
  useEffect(() => {
    if (instant) { setN(text.length); return; }
    const step = Math.max(1, Math.ceil(text.length / 300)); // one letter at a time; long replies speed up a little
    let ticks = 0;
    const id = setInterval(() => {
      ticks++;
      if (ticks % 12 === 0) onTick();
      setN((x) => {
        const nx = Math.min(text.length, x + step);
        if (nx >= text.length) clearInterval(id);
        return nx;
      });
    }, 22);
    return () => clearInterval(id);
  }, [text, instant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (n >= text.length && !finished.current) { finished.current = true; onTick(); onDone(); }
  }, [n, text.length]); // eslint-disable-line react-hooks/exhaustive-deps
  let shown = text.slice(0, n);
  // keep **bold** well-formed while it is being typed
  if (shown.endsWith('*') && !shown.endsWith('**')) shown = shown.slice(0, -1);
  if ((shown.match(/\*\*/g)?.length ?? 0) % 2) shown = shown.endsWith('**') ? shown.slice(0, -2) : shown + '**';
  return (
    <Pressable onPress={() => setN(text.length)}>
      <RichText text={shown} color={color} cursor={n < text.length} />
    </Pressable>
  );
}

function TypingDots({ color, still }: { color: string; still?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => { if (still) return; const id = setInterval(() => setI((x) => (x + 1) % 3), 320); return () => clearInterval(id); }, [still]);
  return (
    <Row gap={5} style={{ paddingVertical: 4, paddingHorizontal: 2 }}>
      {[0, 1, 2].map((k) => <View key={k} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, opacity: still ? 0.6 : k === i ? 1 : 0.3, transform: [{ translateY: !still && k === i ? -2 : 0 }] }} />)}
    </Row>
  );
}

function VoiceBubble({ uri, sec, color }: { uri: string; sec?: number; color: string }) {
  const player = useAudioPlayer(uri);
  const st = useAudioPlayerStatus(player);
  return (
    <Pressable onPress={() => { if (st.playing) player.pause(); else { if (st.didJustFinish || st.currentTime >= (st.duration || 0)) player.seekTo(0); player.play(); } }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 150 }}>
      <Ionicons name={st.playing ? 'pause-circle' : 'play-circle'} size={30} color={color} />
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: color + '44' }}>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: color, width: `${st.duration ? (st.currentTime / st.duration) * 100 : 0}%` }} />
      </View>
      <T v="caption" color={color}>{Math.round(st.duration || sec || 0)}s</T>
    </Pressable>
  );
}

export default function Assistant() {
  return <PlanGate feat="ai"><AssistantBody /></PlanGate>;
}

function AssistantBody() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const p = useTheme();
  const { t, lang, isRTL, fmt } = useI18n();
  const [animalId, setAnimalId] = useState<string | undefined>(params.id || undefined);
  const chat = useApp((s) => s.chat);
  const addChat = useApp((s) => s.addChat);
  const clearChat = useApp((s) => s.clearChat);
  const animal = useApp((s) => s.animals.find((a) => a.id === animalId));
  const thMap = useApp((s) => s.thresholds);
  const latest = useLive((s) => (animalId ? s.latest[animalId] : undefined));
  const voiceOn = useApp((s) => s.settings.voice);
  const setSettings = useApp((s) => s.setSettings);
  const [text, setText] = useState('');
  const [image, setImage] = useState<string>();
  const [thinking, setThinking] = useState(false);
  const [typingId, setTypingId] = useState<string>();
  const [recState, setRecState] = useState<'idle' | 'rec'>('idle');
  const [recStart, setRecStart] = useState(0);
  const [err, setErr] = useState<string>();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const scroll = useRef<any>(null);

  const reduceMotion = useReducedMotion();
  // pinned = the reader is at (or near) the newest message; scrolling up through the history unpins
  const pinned = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const atBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 72;
    pinned.current = atBottom;
    if (atBottom && unseen) setUnseen(0);
  };
  const toEnd = (animated = false) => { if (pinned.current) scroll.current?.scrollToEnd({ animated }); };
  const jumpToEnd = () => { pinned.current = true; setUnseen(0); scroll.current?.scrollToEnd({ animated: !reduceMotion }); };
  const lastCount = useRef(chat.length);
  useEffect(() => {
    const added = chat.length - lastCount.current;
    lastCount.current = chat.length;
    if (added > 0 && !pinned.current) setUnseen((u) => u + added);
  }, [chat.length]);

  const send = async (msgText = text, extra: Partial<ChatMsg> = {}) => {
    if (!msgText.trim() && !image && !extra.audio) return;
    haptic.tap();
    const m: ChatMsg = { id: uid('c'), role: 'user', text: msgText.trim(), image, date: new Date().toISOString(), animalId, ...extra };
    pinned.current = true;
    addChat(m);
    setText(''); setImage(undefined); setThinking(true);
    try {
      const r = await askAssistant(m.text, { animal, latest, th: animal ? thresholdsFor(animal, thMap) : undefined, lang, hasImage: !!m.image, hasAudio: !!m.audio, image: m.image });
      const replyId = uid('c');
      setTypingId(replyId);
      addChat({ id: replyId, role: 'assistant', text: r.text, date: new Date().toISOString(), animalId, engine: r.engine });
      if (!WEB) AccessibilityInfo.announceForAccessibility(`${t('quick.assistant')} : ${r.text.replace(/\*\*/g, '')}`);
      if (useApp.getState().settings.voice && r.speech) speak(r.speech.text, r.speech.lang);
    } finally { setThinking(false); }
  };

  const pickImage = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return setErr(t('cam.permDenied'));
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled && r.assets[0]) setImage(r.assets[0].uri);
  };

  // ---- voice input: live dictation in the browser (Algerian Arabic by default), server transcription on phones
  const [listening, setListening] = useState(false);
  const [dictLang, setDictLang] = useState<'ar-DZ' | 'fr-FR'>(lang === 'fr' ? 'ar-DZ' : lang === 'ar' ? 'ar-DZ' : 'fr-FR');
  const stopRef = useRef<() => void>(() => {});
  const dictate = () => {
    setErr(undefined);
    if (listening) { stopRef.current(); return; }
    stopSpeaking();
    haptic.impact();
    setListening(true);
    let finalText = '';
    stopRef.current = listenWeb(dictLang, (txt, final) => { setText(txt); if (final) finalText = txt; }, (e) => {
      setListening(false);
      if (e && e !== 'no-speech' && e !== 'aborted') setErr(t('va.dictErr'));
      else if (finalText) send(finalText);
    });
  };

  const toggleRecord = async () => {
    setErr(undefined);
    if (webSpeechAvailable()) return dictate();
    try {
      if (recState === 'idle') {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) return setErr(t('va.micDenied'));
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecStart(Date.now());
        setRecState('rec');
        haptic.impact();
      } else {
        await recorder.stop();
        setRecState('idle');
        const sec = Math.round((Date.now() - recStart) / 1000);
        if (!recorder.uri) return;
        try {
          // real mode: the server turns the voice note into text (Darija / French / Arabic)
          const said = await transcribe(recorder.uri, dictLang.slice(0, 2));
          if (said.trim()) { send(said, { audio: recorder.uri, audioSec: sec }); return; }
        } catch { /* offline or no speech-to-text on the server: keep it as a voice message */ }
        send(text, { audio: recorder.uri, audioSec: sec });
      }
    } catch {
      setRecState('idle');
      setErr(t('va.recordError'));
    }
  };

  const suggestions = animal
    ? [t('va.s.data', { name: animal.name }), t('va.s.prep'), t('va.s.prevent')]
    : [t('va.s.fever'), t('va.s.lame'), t('va.s.prevent')];

  return (
    <Screen scroll={false} pad={false} edges={['top', 'bottom']}>
      <Row style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
        <IconBtn icon="chevron-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} label={t('common.back')} />
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: p.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="title">{t('quick.assistant')}</T>
          <T v="caption">{t('va.engineServer')}</T>
        </View>
        <IconBtn icon={voiceOn ? 'volume-high' : 'volume-mute-outline'} tone={voiceOn ? 'primary' : undefined} onPress={() => { haptic.tap(); if (voiceOn) stopSpeaking(); setSettings({ voice: !voiceOn }); }} label={t('va.voiceOut')} />
        <IconBtn icon="trash-outline" onPress={clearChat} label={t('va.clear')} />
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 82, paddingHorizontal: 16 }}>
        <AnimalPicker value={animalId} onChange={setAnimalId} allowNone />
      </ScrollView>

      <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled"
        onScroll={onScroll} scrollEventThrottle={64} onContentSizeChange={() => toEnd(!reduceMotion)}>
        <Notice tone="warning" icon="shield-half-outline" text={t('va.notice')} style={{ marginBottom: 10 }} />
        {chat.length === 0 && (
          <View style={{ alignItems: 'center', paddingVertical: 20, gap: 6 }}>
            <T v="h3" center>{t('va.hello')}</T>
            <T v="small" center>{animal ? t('va.helloAnimal', { name: animal.name }) : t('va.helloSub')}</T>
          </View>
        )}
        {/* one live region for the whole conversation (web); each message is announced once, never letter by letter */}
        <View {...(WEB ? ({ role: 'log', 'aria-live': 'polite', 'aria-label': t('va.conversation') } as object) : {})}>
        {chat.map((m, idx) => {
          const mine = m.role === 'user';
          const c = mine ? '#fff' : p.text;
          const next = chat[idx + 1];
          const prev = chat[idx - 1];
          const lastOfGroup = !next || next.role !== m.role || +new Date(next.date) - +new Date(m.date) > GROUP_MS;
          const firstOfGroup = !prev || prev.role !== m.role || +new Date(m.date) - +new Date(prev.date) > GROUP_MS;
          const who = mine ? t('va.you') : t('quick.assistant');
          const spoken = `${who} : ${(m.text || (m.audio ? t('va.voiceMsg') : m.image ? t('va.photoMsg') : '')).replace(/\*\*/g, '')}`;
          return (
            <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', marginTop: idx === 0 ? 0 : firstOfGroup ? 12 : 3 }}>
              <SrOnly>{spoken}</SrOnly>
              <View style={{ backgroundColor: mine ? p.primary : p.surface, borderRadius: 20, borderBottomRightRadius: mine && lastOfGroup ? 6 : 20, borderBottomLeftRadius: !mine && lastOfGroup ? 6 : 20, padding: 12, gap: 8, borderWidth: mine ? 0 : 1, borderColor: p.border }}>
                {m.image && <Image source={{ uri: m.image }} style={{ width: 200, height: 150, borderRadius: 12, maxWidth: '100%' }} contentFit="cover" accessibilityLabel={t('va.photoMsg')} />}
                {m.audio && <VoiceBubble uri={m.audio} sec={m.audioSec} color={c} />}
                {!!m.text && (
                  // the visible (possibly animated) text is hidden from screen readers: they get `spoken` instead
                  <View aria-hidden={WEB ? true : undefined} accessible={!WEB} accessibilityLabel={WEB ? undefined : spoken}>
                    {m.id === typingId
                      ? <Typewriter text={m.text} color={c} instant={reduceMotion} onTick={() => toEnd(false)} onDone={() => setTypingId(undefined)} />
                      : <RichText text={m.text} color={c} />}
                  </View>
                )}
              </View>
              {lastOfGroup && (
                <Row gap={6} style={{ marginTop: 3, alignSelf: mine ? 'flex-end' : 'flex-start' }}>
                  <View accessible accessibilityLabel={t('va.sentAt', { d: fmt.dateTime(m.date) })} {...(WEB ? ({ title: fmt.dateTime(m.date) } as object) : {})}>
                    <T v="caption" style={{ fontSize: 10.5 }}>{fmt.time(m.date)}</T>
                  </View>
                  {m.engine === 'offline' && <Pill small icon="cloud-offline-outline" text={t('va.offlineBadge')} />}
                </Row>
              )}
            </View>
          );
        })}
        {thinking && (
          <View style={{ alignSelf: 'flex-start', marginTop: 12, backgroundColor: p.surface, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 20, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: p.border }}>
            <SrOnly>{t('va.thinking')}</SrOnly>
            <View accessible={!WEB} accessibilityLabel={t('va.thinking')} aria-hidden={WEB ? true : undefined}>
              <TypingDots color={p.primary} still={reduceMotion} />
            </View>
          </View>
        )}
        </View>
      </ScrollView>
      {unseen > 0 && (
        <Pressable onPress={jumpToEnd} accessibilityRole="button" accessibilityLabel={t('va.newMessages', { n: unseen })}
          style={{ position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: p.primary }}>
          <Ionicons name="arrow-down" size={16} color="#fff" />
          <T v="caption" color="#fff">{t('va.newMessages', { n: unseen })}</T>
        </Pressable>
      )}
      </View>

      {chat.length < 2 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 46 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {suggestions.map((s) => <Chip key={s} label={s} onPress={() => send(s)} />)}
        </ScrollView>
      )}
      {!!err && <Notice tone="danger" text={err} style={{ marginHorizontal: 16, marginTop: 8 }} />}
      {(listening || webSpeechAvailable()) && (
        <Row gap={8} style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          {listening && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.danger }} />}
          <T v="caption" style={{ flex: 1 }}>{listening ? t('va.listening') : t('va.dictHint')}</T>
          <Chip label="دارجة" active={dictLang === 'ar-DZ'} onPress={() => setDictLang('ar-DZ')} />
          <Chip label="Français" active={dictLang === 'fr-FR'} onPress={() => setDictLang('fr-FR')} />
        </Row>
      )}
      {image && (
        <Row style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          <Image source={{ uri: image }} style={{ width: 56, height: 56, borderRadius: 10 }} />
          <IconBtn icon="close" size={30} onPress={() => setImage(undefined)} label="remove" />
        </Row>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, paddingBottom: Platform.OS === 'web' ? 16 : 12 }}>
        <IconBtn icon="camera-outline" onPress={() => pickImage(true)} label={t('va.photo')} />
        <IconBtn icon="image-outline" onPress={() => pickImage(false)} label={t('va.gallery')} />
        <View style={{ flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: p.surface, borderRadius: 22, borderWidth: 1, borderColor: p.border, paddingHorizontal: 14, justifyContent: 'center' }}>
          {recState === 'rec' ? (
            <Row gap={8}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.danger }} /><T v="small" color={p.danger}>{t('va.recording')}</T></Row>
          ) : (
            <TextInput value={text} onChangeText={setText} placeholder={t('va.placeholder')} placeholderTextColor={p.textFaint} multiline style={[{ color: p.text, fontSize: 15, fontFamily: fontFamily(lang, 400), paddingVertical: 10, textAlign: isRTL ? 'right' : 'left' }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]} />
          )}
        </View>
        {text.trim() || image ? (
          <IconBtn icon="send" tone="primary" onPress={() => send()} label={t('va.send')} />
        ) : (
          <IconBtn icon={recState === 'rec' || listening ? 'stop' : 'mic-outline'} tone={recState === 'rec' || listening ? 'primary' : undefined} onPress={toggleRecord} label={t('va.voice')} />
        )}
      </View>
    </Screen>
  );
}
