import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@/components/icons';
import { T, haptic } from '@/components/ui';
import { useTheme, shadow } from '@/theme';
import { useI18n } from '@/i18n';
import { useApp, useCurrentUser } from '@/store';

const ICONS: Record<string, string> = { index: 'home', animals: 'paw', monitoring: 'pulse', ai: 'sparkles', profile: 'person' };
const native = Platform.OS !== 'web';
const PAD = 6;

function TabItem({ name, label, focused, badge, onPress }: { name: string; label: string; focused: boolean; badge?: boolean; onPress: () => void }) {
  const p = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(lift, { toValue: focused ? 1 : 0, useNativeDriver: native, friction: 6, tension: 120 }).start();
  }, [focused, lift]);
  const press = () => {
    haptic.tap();
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.78, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.spring(scale, { toValue: 1, friction: 3, tension: 160, useNativeDriver: native }),
    ]).start();
    onPress();
  };
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} onPress={press} style={{ flex: 1, height: 58, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ alignItems: 'center', transform: [{ scale }, { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }] }}>
        <Animated.View style={{ transform: [{ rotate: lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', name === 'ai' ? '12deg' : '0deg'] }) }] }}>
          <Ionicons name={focused ? ICONS[name] : `${ICONS[name]}-outline`} size={22} color={focused ? '#fff' : p.textFaint} />
        </Animated.View>
        {badge && <View style={{ position: 'absolute', top: -2, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: '#EF4444', borderWidth: 2, borderColor: focused ? p.primary : p.surface }} />}
        <Animated.View style={{ opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) }}>
          <T v="caption" color={focused ? '#fff' : p.textFaint} style={{ fontSize: 10.5, marginTop: 3, fontFamily: focused ? 'Inter_700Bold' : undefined }} numberOfLines={1}>{label}</T>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const p = useTheme();
  const { t, isRTL } = useI18n();
  const insets = useSafeAreaInsets();
  const role = useCurrentUser()?.role;
  const critical = useApp((s) => s.alerts.filter((a) => !a.read && a.level === 'critical').length);
  const [w, setW] = useState(0);
  const n = state.routes.length;
  const tabW = w ? (w - PAD * 2) / n : 0;
  const pos = useRef(new Animated.Value(state.index)).current;
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(pos, { toValue: state.index, useNativeDriver: native, friction: 8, tension: 90 }).start();
  }, [state.index, pos]);
  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 520, delay: 150, easing: Easing.out(Easing.back(1.4)), useNativeDriver: native }).start();
  }, [enter]);

  const slot = (i: number) => (isRTL ? n - 1 - i : i);
  return (
    <Animated.View
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      style={[
        { position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom, 12), borderRadius: 30, backgroundColor: p.dark ? 'rgba(19,28,46,0.98)' : 'rgba(255,255,255,0.98)', flexDirection: 'row', padding: PAD, borderWidth: 1, borderColor: p.border, maxWidth: 620, alignSelf: 'center', width: Platform.OS === 'web' ? '93%' : undefined },
        shadow(p, 4),
        { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] },
      ]}
    >
      {tabW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', top: PAD, left: PAD, width: tabW, height: 58, borderRadius: 24, overflow: 'hidden',
            transform: [{ translateX: pos.interpolate({ inputRange: state.routes.map((_: unknown, i: number) => i), outputRange: state.routes.map((_: unknown, i: number) => slot(i) * tabW) }) }],
          }}
        >
          <LinearGradient colors={['#10B981', '#047857']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: 24 }} />
        </Animated.View>
      )}
      {state.routes.map((r: { key: string; name: string }, i: number) => {
        const focused = state.index === i;
        const label = r.name === 'animals' && role === 'vet' ? t('tab.patients') : t(`tab.${r.name}`);
        return (
          <TabItem
            key={r.key}
            name={r.name}
            label={label}
            focused={focused}
            badge={r.name === 'index' && critical > 0}
            onPress={() => {
              const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true } as never) as { defaultPrevented?: boolean } | undefined;
              if (!focused && !e?.defaultPrevented) navigateToTab(r.key);
            }}
          />
        );
      })}
    </Animated.View>
  );
}

export default function TabsLayout() {
  const user = useCurrentUser();
  if (!user) return <Redirect href="/(auth)/login" />;
  return (
    <Tabs tabBar={(props: BottomTabBarProps) => <TabBar {...props} />} screenOptions={{ headerShown: false, animation: 'shift' }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="animals" />
      <Tabs.Screen name="monitoring" />
      <Tabs.Screen name="ai" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
