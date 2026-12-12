import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PHOTOS } from '@/data/photos';
import { Logo } from '@/components/Logo';
import { T } from '@/components/ui';
import { useTheme } from '@/theme';

const native = Platform.OS !== 'web';

export function AuthHero({ title, subtitle, photo = 'field', height = 250, children }: { title: string; subtitle?: string; photo?: keyof typeof PHOTOS; height?: number; children?: React.ReactNode }) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const zoom = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(zoom, { toValue: 1, duration: 14000, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(zoom, { toValue: 0, duration: 14000, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    loop.start();
    Animated.timing(enter, { toValue: 1, duration: 700, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
    return () => loop.stop();
  }, [zoom, enter]);
  return (
    <View style={{ height: height + insets.top, overflow: 'hidden' }}>
      <Animated.Image source={PHOTOS[photo]} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%', transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1.02, 1.14] }) }, { translateX: zoom.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }] }} />
      <LinearGradient colors={['rgba(4,47,36,0.6)', 'rgba(4,47,36,0.15)', p.bg]} locations={[0, 0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 22, flex: 1, justifyContent: 'space-between', paddingBottom: 18, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Logo width={116} white />
          {children}
        </View>
        <Animated.View style={{ opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }}>
          <T v="h1" color={p.dark ? '#fff' : p.text}>{title}</T>
          {!!subtitle && <T v="body" color={p.textMuted} style={{ marginTop: 4 }}>{subtitle}</T>}
        </Animated.View>
      </View>
    </View>
  );
}
