import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';

const native = Platform.OS !== 'web';
import { Image, type ImageContentPosition } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { PopIn, T, haptic } from '@/components/ui';
import { Ionicons } from '@/components/icons';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { PHOTOS } from '@/data/photos';

/** Large photographic shortcut (real photo, dark gradient, white text). */
function PhotoTile({ photo, icon, title, sub, onPress, delay, pos = 'center' }: { photo: keyof typeof PHOTOS; icon: string; title: string; sub: string; onPress: () => void; delay: number; pos?: ImageContentPosition }) {
  const p = useTheme();
  return (
    <PopIn delay={delay} style={{ flex: 1 }}>
      <Pressable onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => [{ height: 128, borderRadius: 20, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] }, shadow(p, 2)]}>
        <Image source={PHOTOS[photo]} contentFit="cover" contentPosition={pos} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(6,24,18,0)', 'rgba(6,24,18,0)', 'rgba(6,24,18,0.78)']} locations={[0, 0.38, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: 10, right: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-forward" size={15} color="#0F172A" />
        </View>
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: 11 }}>
          <Ionicons name={icon} size={18} color="#fff" />
          <T v="title" color="#fff" style={{ marginTop: 4 }}>{title}</T>
          <T v="caption" color="rgba(255,255,255,0.78)" numberOfLines={1}>{sub}</T>
        </View>
      </Pressable>
    </PopIn>
  );
}

/** Plain toolbar cell: neutral line icon, label, hairline dividers — no coloured bubbles. */
function Tool({ icon, label, onPress, right, bottom, index }: { icon: string; label: string; onPress: () => void; right: boolean; bottom: boolean; index: number }) {
  const p = useTheme();
  const enter = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // staggered rise-in, then a small wiggle of the icon
    Animated.sequence([
      Animated.delay(220 + index * 70),
      Animated.spring(enter, { toValue: 1, friction: 6, tension: 80, useNativeDriver: native }),
    ]).start();
  }, [enter, index]);
  const tap = () => {
    haptic.tap();
    press.setValue(0);
    Animated.timing(press, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
    setTimeout(onPress, 140);
  };
  const wiggle = enter.interpolate({ inputRange: [0, 0.6, 0.8, 1], outputRange: ['-14deg', '8deg', '-4deg', '0deg'] });
  const bounce = press.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: [1, 0.78, 1.12, 1] });
  return (
    <Pressable
      onPress={tap}
      style={({ pressed }) => ({ width: '33.333%', paddingVertical: 16, alignItems: 'center', backgroundColor: pressed ? p.surface2 : 'transparent', borderRightWidth: right ? StyleSheet.hairlineWidth : 0, borderBottomWidth: bottom ? StyleSheet.hairlineWidth : 0, borderColor: p.border })}
    >
      <Animated.View style={{ alignItems: 'center', gap: 8, opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
        <Animated.View style={{ transform: [{ rotate: wiggle }, { scale: bounce }] }}>
          <Ionicons name={icon} size={22} color={p.text} />
        </Animated.View>
        <T v="caption" color={p.textMuted} style={{ fontSize: 12 }} numberOfLines={1}>{label}</T>
      </Animated.View>
    </Pressable>
  );
}

export function QuickActions() {
  const p = useTheme();
  const router = useRouter();
  const { t } = useI18n();
  const tools = [
    { icon: 'map-outline', label: t('quick.gps'), to: '/map' },
    { icon: 'chatbubble-ellipses-outline', label: t('quick.assistant'), to: '/assistant' },
    { icon: 'hardware-chip-outline', label: t('quick.devices'), to: '/devices' },
    { icon: 'qr-code-outline', label: t('quick.scan'), to: '/scan' },
    { icon: 'barn', label: t('quick.farm'), to: '/farm' },
    { icon: 'document-text-outline', label: t('quick.reports'), to: '/reports' },
  ];
  return (
    <View style={{ marginTop: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <PhotoTile delay={0} photo="vet_auscultation" pos={{ top: "30%", left: "62%" }} icon="pulse" title={t('quick.monitoring')} sub={t('quick.monitoringSub')} onPress={() => router.push('/(tabs)/monitoring')} />
        <PhotoTile delay={80} photo="sheep" icon="camera-outline" title={t('quick.camera')} sub={t('quick.cameraSub')} onPress={() => router.push('/camera')} />
      </View>
      <PopIn delay={160}>
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: p.surface, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: p.border, overflow: 'hidden' }, shadow(p, 1)]}>
          {tools.map((x, i) => (
            <Tool key={x.to} index={i} icon={x.icon} label={x.label} right={i % 3 !== 2} bottom={i < 3} onPress={() => router.push(x.to as never)} />
          ))}
        </View>
      </PopIn>
    </View>
  );
}
