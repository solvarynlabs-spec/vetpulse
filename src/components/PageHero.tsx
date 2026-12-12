import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '@/components/ui';
import { useTheme } from '@/theme';
import type { PhotoSource } from '@/data/photos';

const native = Platform.OS !== 'web';

/** Photographic page header (real photo, slow zoom, title) with an optional card overlapping its bottom edge. */
export function PageHero({ source, title, subtitle, right, children, height = 250, eyebrow }: {
  source: PhotoSource; title: string; subtitle?: string; right?: React.ReactNode; children?: React.ReactNode; height?: number; eyebrow?: string;
}) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const zoom = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(zoom, { toValue: 1, duration: 9000, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
    Animated.timing(enter, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [zoom, enter, source]);
  return (
    <View style={{ marginHorizontal: -18, marginTop: -insets.top }}>
      <View style={{ height: height + insets.top, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden', backgroundColor: '#0B3B2C' }}>
        <Animated.Image source={source} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%', transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }] }} />
        <LinearGradient colors={['rgba(4,47,36,0.72)', 'rgba(4,47,36,0.2)', p.dark ? 'rgba(11,17,32,0.92)' : 'rgba(4,47,36,0.82)']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, flex: 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>{right}</View>
          <Animated.View style={{ marginTop: 'auto', marginBottom: children ? 56 : 22, opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
            {!!eyebrow && <T v="label" upper color="#A7F3D0">{eyebrow}</T>}
            <T v="display" color="#fff" style={{ fontSize: 30 }}>{title}</T>
            {!!subtitle && <T v="small" color="rgba(255,255,255,0.88)" style={{ marginTop: 2 }}>{subtitle}</T>}
          </Animated.View>
        </View>
      </View>
      {!!children && <View style={{ marginTop: -44, paddingHorizontal: 18 }}>{children}</View>}
    </View>
  );
}

export function GlassIcon({ children }: { children: React.ReactNode }) {
  return <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}
