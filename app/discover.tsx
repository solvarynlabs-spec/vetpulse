import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useEvent } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@/components/icons';
import { T, haptic } from '@/components/ui';
import { useI18n } from '@/i18n';

const VIDEO = require('../assets/video/discover.mp4');
const POSTER = require('../assets/video/discover_poster.jpg');
const web = Platform.OS === 'web';

/** "Découvrir VetPulse": the presentation film (Algerian Darija, subtitled) with a designed player. */
export default function Discover() {
  const router = useRouter();
  const { t } = useI18n();
  const { width, height } = useWindowDimensions();
  // browsers only autoplay muted videos: on the web the film starts muted with a "turn sound on" button
  const player = useVideoPlayer(VIDEO, (p) => { p.loop = false; p.muted = web; p.timeUpdateEventInterval = 0.25; p.play(); });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const [muted, setMuted] = useState(web);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false);
  const endFade = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sub = player.addListener('playToEnd', () => { setEnded(true); haptic.success(); });
    // web: play() is ignored until the <video> element is mounted, which happens in the child's effect (before this one)
    if (web) player.play();
    return () => sub.remove();
  }, [player]);
  useEffect(() => { Animated.timing(endFade, { toValue: ended ? 1 : 0, duration: 450, useNativeDriver: !web }).start(); }, [ended, endFade]);
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: !web }),
      Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: !web }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const dur = player.duration || 54;
  const progress = Math.min(1, (time.currentTime ?? 0) / dur);
  const close = () => { player.pause(); router.canGoBack() ? router.back() : router.replace('/(auth)/login'); };
  const toggle = () => { haptic.tap(); if (ended) return; isPlaying ? player.pause() : player.play(); };
  const replay = () => { haptic.tap(); setEnded(false); player.currentTime = 0; player.play(); };
  const unmute = () => { haptic.tap(); player.muted = !muted; setMuted(!muted); };

  // keep the vertical film at 9:16, centred, on wide screens too
  const vw = Math.min(width, height * (9 / 16));
  const vh = vw * (16 / 9);

  return (
    <View style={{ flex: 1, backgroundColor: '#05080F', alignItems: 'center', justifyContent: 'center' }}>
      {web && vw < width && (
        <Image source={POSTER} style={{ position: 'absolute', inset: 0, opacity: 0.35 } as object} contentFit="cover" blurRadius={40} />
      )}
      <Pressable onPress={toggle} style={{ width: vw, height: Math.min(vh, height), overflow: 'hidden' }} accessibilityLabel={isPlaying ? 'Pause' : 'Play'}>
        {!ready && <Image source={POSTER} style={{ position: 'absolute', inset: 0 } as object} contentFit="cover" />}
        <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} onFirstFrameRender={() => setReady(true)} />
        {!isPlaying && !ended && ready && (
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' } as object}>
            <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="play" size={38} color="#0F172A" style={{ marginLeft: 5 }} />
            </View>
          </View>
        )}
      </Pressable>

      {/* top controls */}
      <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, width: vw }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 54 }} pointerEvents="box-none">
          <Pressable onPress={close} accessibilityLabel={t('disc.close')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(15,23,42,0.6)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
          {muted ? (
            <Animated.View style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }}>
              <Pressable onPress={unmute} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 42, borderRadius: 21, backgroundColor: '#10B981' }}>
                <Ionicons name="volume-high" size={18} color="#fff" />
                <T v="bodyStrong" color="#fff" style={{ fontSize: 13.5 }}>{t('disc.sound')}</T>
              </Pressable>
            </Animated.View>
          ) : (
            <Pressable onPress={unmute} accessibilityLabel={t('disc.mute')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(15,23,42,0.6)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
              <Ionicons name="volume-mute" size={20} color="#fff" />
            </Pressable>
          )}
        </View>
      </SafeAreaView>

      {/* bottom progress */}
      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', bottom: 0, width: vw }} pointerEvents="none">
        <View style={{ marginHorizontal: 18, marginBottom: 12, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
          <View style={{ height: 4, width: `${progress * 100}%`, backgroundColor: '#34D399' }} />
        </View>
      </SafeAreaView>

      {/* end card */}
      {ended && (
        <Animated.View style={{ position: 'absolute', width: vw, height: Math.min(vh, height), opacity: endFade, backgroundColor: 'rgba(5,8,15,0.82)', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <View style={{ flexDirection: 'row', marginBottom: 18 }}>
            {['#0A8F4E', '#F8FAFC', '#D21034'].map((c) => <View key={c} style={{ width: 34, height: 5, backgroundColor: c }} />)}
          </View>
          <T v="h1" color="#fff" center style={{ fontFamily: 'Cairo_700Bold', fontSize: 30, lineHeight: 46 }}>مع بعضانا نسوڤيو دزاير</T>
          <T v="bodyStrong" color="#34D399" center style={{ marginTop: 4, letterSpacing: 1 }}>M3a ba3dana nsoviw Dzair</T>
          <T v="small" color="rgba(255,255,255,0.7)" center style={{ marginTop: 18, marginBottom: 26 }}>{t('disc.endText')}</T>
          <Pressable onPress={() => { haptic.success(); router.replace('/(auth)/register'); }} style={{ alignSelf: 'stretch', height: 54, borderRadius: 18, backgroundColor: '#10B981', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }}>
            <Ionicons name="arrow-forward-circle" size={22} color="#fff" />
            <T v="bodyStrong" color="#fff" style={{ fontSize: 16 }}>{t('disc.start')}</T>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 12 }}>
            <Pressable onPress={replay} style={{ flex: 1, height: 50, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
              <Ionicons name="refresh" size={18} color="#fff" />
              <T v="bodyStrong" color="#fff" style={{ fontSize: 14 }}>{t('disc.replay')}</T>
            </Pressable>
            <Pressable onPress={() => router.replace('/onboarding')} style={{ flex: 1, height: 50, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
              <Ionicons name="apps-outline" size={18} color="#fff" />
              <T v="bodyStrong" color="#fff" style={{ fontSize: 14 }}>{t('disc.features')}</T>
            </Pressable>
          </View>
          <T v="caption" color="rgba(255,255,255,0.45)" center style={{ marginTop: 18, fontSize: 10.5 }}>
            {t('disc.photoCredits')} : alyaoum24 (CC BY 3.0) · Tilo (CC BY-SA 3.0) · SpeakingArch, NicolásPalacios.ph (CC BY-SA 4.0) — Wikimedia Commons
          </T>
        </Animated.View>
      )}
    </View>
  );
}
