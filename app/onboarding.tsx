import React, { useRef, useState } from 'react';
import { Animated, FlatList, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@/components/icons';
import { PHOTOS } from '@/data/photos';
import { Button, T, haptic, type IonName } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useTheme } from '@/theme';
import { LANGS, useI18n } from '@/i18n';
import { useApp } from '@/store';

// Each slide: a round photo in the brand's emerald panel, with two "live reading" chips like the app shows.
const SLIDES: { img: number; side?: [number, number]; k: number; chips: [{ icon: IonName; text: string; color: string }, { icon: IonName; text: string; color: string }] }[] = [
  { img: PHOTOS.vet_auscultation, k: 1, chips: [{ icon: 'heart', text: '72 bpm', color: '#E11D48' }, { icon: 'thermometer', text: '38.6 °C', color: '#EA580C' }] },
  { img: PHOTOS.station_ecg, side: [PHOTOS.station_montage, PHOTOS.station_ecran], k: 2, chips: [{ icon: 'wifi', text: 'Wi-Fi', color: '#0284C7' }, { icon: 'pulse', text: 'ECG', color: '#E11D48' }] },
  { img: PHOTOS.vet_field, k: 3, chips: [{ icon: 'sparkles', text: '@onb.chip.ai', color: '#7C3AED' }, { icon: 'medkit', text: '@onb.chip.vet', color: '#059669' }] },
];

function Chip({ icon, text, color, style }: { icon: IonName; text: string; color: string; style: object }) {
  return (
    <View style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: '#fff',
      shadowColor: '#022C22', shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }, style]}>
      <Ionicons name={icon} size={15} color={color} />
      <T v="bodyStrong" color="#0F172A" style={{ fontSize: 13.5 }}>{text}</T>
    </View>
  );
}

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const router = useRouter();
  const p = useTheme();
  const { t, lang } = useI18n();
  const setSettings = useApp((s) => s.setSettings);
  const [i, setI] = useState(0);
  const list = useRef<FlatList>(null);
  const x = useRef(new Animated.Value(0)).current;

  const panelH = Math.round(Math.min(height * 0.56, 520));
  const photo = Math.round(Math.min(width * 0.6, panelH * 0.58, 300));
  const tr = (s: string) => (s.startsWith('@') ? t(s.slice(1)) : s);

  const finish = () => { useApp.setState({ onboarded: true }); haptic.success(); router.replace('/(auth)/login'); };
  const next = () => {
    if (i >= SLIDES.length - 1) return finish();
    list.current?.scrollToIndex({ index: i + 1, animated: true });
    setI(i + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {/* emerald panel behind the slides (stays still while the pages move) */}
      <LinearGradient colors={['#10B981', '#047857']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: panelH, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, overflow: 'hidden' }}>
        {/* the heartbeat of the logo, as a faint watermark */}
        <Svg width="100%" height={120} viewBox="0 0 400 120" preserveAspectRatio="none" style={{ position: 'absolute', top: panelH * 0.5 - 40 }}>
          <Path d="M0 70 H30 L42 82 L60 20 L78 108 L90 70 H310 L322 82 L340 20 L358 108 L370 70 H400" stroke="rgba(255,255,255,0.16)" strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </LinearGradient>

      <Animated.FlatList
        ref={list as never}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => String(s.k)}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        renderItem={({ item, index }) => {
          const range = [(index - 1) * width, index * width, (index + 1) * width];
          return (
            <View style={{ width }}>
              <View style={{ height: panelH, alignItems: 'center', justifyContent: 'center', paddingTop: 40 }}>
                <Animated.View style={{ width: photo, height: photo, transform: [{ scale: x.interpolate({ inputRange: range, outputRange: [0.82, 1, 0.82], extrapolate: 'clamp' }) }] }}>
                  <View style={{ width: photo, height: photo, borderRadius: photo / 2, borderWidth: 6, borderColor: 'rgba(255,255,255,0.92)', overflow: 'hidden', backgroundColor: '#065F46' }}>
                    <Image source={item.img} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  </View>
                  {item.side?.map((src, n) => (
                    <View key={n} style={{ position: 'absolute', bottom: -photo * 0.1, [n ? 'right' : 'left']: -photo * 0.22, width: photo * 0.46, height: photo * 0.46, borderRadius: photo * 0.23, borderWidth: 5, borderColor: '#fff', overflow: 'hidden', backgroundColor: '#065F46' }}>
                      <Image source={src} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    </View>
                  ))}
                  <Chip {...item.chips[0]} text={tr(item.chips[0].text)} style={{ top: photo * 0.06, right: -photo * 0.2 }} />
                  <Chip {...item.chips[1]} text={tr(item.chips[1].text)} style={item.side ? { top: photo * 0.06, left: -photo * 0.2 } : { bottom: photo * 0.04, left: -photo * 0.2 }} />
                </Animated.View>
              </View>
              <Animated.View style={{ paddingHorizontal: 26, paddingTop: 28, width: '100%', maxWidth: 560, alignSelf: 'center',
                opacity: x.interpolate({ inputRange: range, outputRange: [0, 1, 0], extrapolate: 'clamp' }) }}>
                <T v="h1" style={{ fontSize: 27, lineHeight: 34 }}>{t(`onb.${item.k}.title`)}</T>
                <T v="body" color={p.textMuted} style={{ marginTop: 10 }}>{t(`onb.${item.k}.text`)}</T>
              </Animated.View>
            </View>
          );
        }}
      />

      <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0 }} edges={['top']} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10 }}>
          <Logo width={116} white />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {LANGS.map((l) => (
              <Pressable key={l.code} onPress={() => setSettings({ lang: l.code })} accessibilityRole="button" accessibilityState={{ selected: lang === l.code }}
                style={{ minWidth: 36, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 99, alignItems: 'center', backgroundColor: lang === l.code ? '#fff' : 'rgba(255,255,255,0.2)' }}>
                <T v="caption" color={lang === l.code ? '#047857' : '#fff'} style={{ fontWeight: '700' }}>{l.code.toUpperCase()}</T>
              </Pressable>
            ))}
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
        <View style={{ paddingHorizontal: 24, paddingBottom: Platform.OS === 'web' ? 28 : 12, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
            {SLIDES.map((s, k) => (
              <Animated.View key={s.k} style={{ height: 6, borderRadius: 3, backgroundColor: k === i ? p.primary : p.border,
                width: x.interpolate({ inputRange: [(k - 1) * width, k * width, (k + 1) * width], outputRange: [6, 26, 6], extrapolate: 'clamp' }) }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            {i < SLIDES.length - 1 ? (
              <>
                <Pressable onPress={finish} style={{ paddingHorizontal: 14, height: 52, justifyContent: 'center' }}>
                  <T v="bodyStrong" color={p.textMuted}>{t('onb.skip')}</T>
                </Pressable>
                <Button title={t('onb.next')} icon="arrow-forward" onPress={next} style={{ flex: 1 }} />
              </>
            ) : (
              <Button title={t('onb.start')} icon="checkmark-circle" onPress={finish} style={{ flex: 1 }} />
            )}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
